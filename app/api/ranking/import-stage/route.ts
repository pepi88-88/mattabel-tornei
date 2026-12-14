import { NextRequest, NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/auth'
import { getSupabaseAdmin } from '@/lib/supabaseAdmin'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createHash } from 'node:crypto'
import { assignedIds, proposedPositions, matchPlayer, score, type ImportStage, type ImportRow, type SourceTeam, type SourcePlayer, type ProposedPlacement } from '../../../../lib/stageImport'
import { normalizeName, seasonYears } from '../../../../lib/athleteProfileHistory'

export const dynamic='force-dynamic'
export const runtime='nodejs'
class InputError extends Error {}
const uuid=(s:unknown):s is string=>typeof s==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)
const ensure=(ok:unknown,message:string)=>{if(!ok)throw new InputError(message)}
type Query=SupabaseClient
async function read<T>(query:PromiseLike<{data:T|null;error:any}>):Promise<T>{
  const {data,error}=await query
  if(error)throw new Error(error.message||'Lettura Supabase non riuscita')
  return data as T
}
async function context(c:Query,stageId:string){
  ensure(uuid(stageId),'Tappa non valida')
  const stageRow=await read<Omit<ImportStage,'gender'|'edition_name'>|null>(c.from('rank_stage').select('*').eq('id',stageId).maybeSingle())
  ensure(stageRow,'Tappa non trovata')
  const edition=await read<{id:string;gender:string;name:string;tour_id:string;is_archived:boolean}|null>(c.from('rank_edition').select('id,gender,name,tour_id,is_archived').eq('id',stageRow!.edition_id).maybeSingle())
  ensure(edition&&!edition.is_archived,'Edizione non trovata')
  const stage={...stageRow!,gender:edition!.gender,edition_name:edition!.name,tour_id:edition!.tour_id}
  const tours=await read(c.from('tours').select('id,name,season_start,season_end'))
  const years=seasonYears(stage.edition_name)
  let selected=tours.filter(t=>t.id===stage.tour_id||normalizeName(t.name)===normalizeName(stage.edition_name))
  if(!selected.length&&years)selected=tours.filter(t=>Number(t.season_start)===years[0]&&Number(t.season_end)===years[1])
  ensure(selected.length===1,'Non è stato possibile associare il tour della classifica ai tornei.')
  const tournamentRows=await read(c.from('tournaments').select('id,name,event_date,start_date,status').eq('tour_id',selected[0].id).eq('status','open').eq('is_private',false))
  const groupRows=tournamentRows.length?await read(c.from('group_states').select('tournament_id,assign:state->assign').in('tournament_id',tournamentRows.map(t=>t.id))):[]
  const hasGroups=new Set(groupRows.filter(g=>g.assign&&Object.values(g.assign).some(uuid)).map(g=>g.tournament_id))
  const tournaments=tournamentRows.map(t=>({id:t.id,name:t.name,date:t.event_date||t.start_date,status:t.status,has_groups:hasGroups.has(t.id)}))
    .sort((a,b)=>(b.date||'').localeCompare(a.date||'')||a.name.localeCompare(b.name))
  const otherEditions=await read(c.from('rank_edition').select('id,gender,name').eq('is_archived',false).eq('tour_id',stage.tour_id).neq('gender',stage.gender).eq('name',stage.edition_name))
  const otherRows=otherEditions.length?await read(c.from('rank_stage').select('*').in('edition_id',otherEditions.map(e=>e.id)).eq('day',stage.day).eq('month',stage.month).eq('total_teams',stage.total_teams).order('name')):[]
  const other=otherRows.map(s=>({...s,gender:otherEditions.find(e=>e.id===s.edition_id)!.gender,edition_name:stage.edition_name}))
  return {stage:stage as ImportStage,tournaments,other:other as ImportStage[]}
}

async function preview(c:Query,body:any){
  const ctx=await context(c,body.stageId)
  const ids=body.tournamentIds
  ensure(Array.isArray(ids)&&ids.length>=1&&ids.length<=2&&new Set(ids).size===ids.length&&ids.every((id:any)=>ctx.tournaments.some(t=>t.id===id&&t.has_groups)),'Seleziona uno o due tornei ancora aperti con gironi disponibili')
  ensure(body.mode==='names'||body.mode==='results','Modalità non valida')
  const target=[ctx.stage]
  if(body.otherStageId){const other=ctx.other.find(s=>s.id===body.otherStageId);ensure(other,'Tappa dell’altra classifica non valida');target.push(other!)}
  const curves=await read(c.from('rank_legend_curve').select('bucket,base,min_last,curve_percent').order('bucket'))
  const ranked:any[]=[]
  const existingColumns:{id:string;name:string;gender:string;count:number}[]=[]
  const existingSnapshot:{stageId:string;results:{player_id:string;position:number}[]}[]=[]
  for(const stage of target){
    const [players,results]=await Promise.all([
      read(c.from('rank_player').select('player_id,player_ref,display_name').eq('edition_id',stage.edition_id).order('player_id')),
      read(c.from('rank_stage_result').select('player_id,position').eq('stage_id',stage.id).order('player_id'))
    ])
    const placed=results.filter(r=>r.position!==null&&Number(r.position)>0)
    existingSnapshot.push({stageId:stage.id,results:placed})
    if(placed.length)existingColumns.push({id:stage.id,name:stage.name,gender:stage.gender,count:placed.length})
    const pos=new Map(results.map(r=>[r.player_id,r.position]))
    for(const p of players)ranked.push({...p,stage_id:stage.id,position:pos.get(p.player_id)??null})
  }
  const rows:ImportRow[]=[]
  const events=[]
  let offset=0
  for(const id of ids){
    const g=await read<{state:any}|null>(c.from('group_states').select('state').eq('tournament_id',id).maybeSingle())
    const state=g?.state||{}
    const assigned=assignedIds(state).filter(uuid)
    ensure(assigned.length,'Nessuna coppia assegnata ai gironi del torneo selezionato')
    const regs=await read(c.from('registrations').select('id,team_id,team_name,c_player_id,d_player_id,partner_status,c_status,d_status').eq('tournament_id',id))
    const relevant=regs.filter(r=>assigned.includes(r.id)||assigned.includes(r.team_id))
    const teamIds=[...new Set(relevant.map(r=>r.team_id).filter(uuid))]
    const teamRows=teamIds.length?await read(c.from('teams').select('id,player_a,player_b').in('id',teamIds)):[]
    const teamLookup=new Map(teamRows.map(t=>[t.id,t]))
    const records=relevant.map(r=>{
      const t=teamLookup.get(r.team_id)
      return {...r,player_a:t?.player_a,player_b:['looking','cdc'].includes(r.partner_status)?null:t?.player_b,c_player_id:['looking','cdc'].includes(r.c_status)?null:r.c_player_id,d_player_id:['looking','cdc'].includes(r.d_status)?null:r.d_player_id}
    })
    const playerIds=[...new Set(records.flatMap(r=>[r.player_a,r.player_b,r.c_player_id,r.d_player_id]).filter(uuid))]
    const people=playerIds.length?await read(c.from('players').select('id,first_name,last_name,gender,is_placeholder').in('id',playerIds)):[]
    const byId=new Map<string,SourcePlayer>(people.map(p=>[p.id,{id:p.id,name:[p.last_name,p.first_name].filter(Boolean).join(' ').trim().toUpperCase(),gender:String(p.gender||'').trim().toUpperCase(),placeholder:!!p.is_placeholder}]))
    const teams:SourceTeam[]=assigned.map(a=>{
      const matches=records.filter(r=>r.id===a||r.team_id===a)
      const r=matches.length===1?matches[0]:null
      return {id:a,label:state.labels?.[a]||r?.team_name||'Coppia senza nome',members:r?[r.player_a,r.player_b,r.c_player_id,r.d_player_id].filter(uuid).map(p=>byId.get(p)).filter((p):p is SourcePlayer=>!!p):[]}
    })
    const b=await read<{state:any}|null>(c.from('bracket_states').select('state').eq('tournament_id',id).maybeSingle())
    const positions=body.mode==='results'?proposedPositions(state,b?.state,teams):new Map<string,ProposedPlacement>()
    for(const team of teams){
      const proposal=positions.get(team.id)
      const local=proposal?.position??null
      rows.push({id:id+':'+team.id,tournamentId:id,label:team.label,localPosition:local,position:local===null?null:offset+local,provisional:proposal?.provisional??false,
        ...(team.members.length<2?{issue:'Iscrizione della coppia non riconosciuta'}:{}),
        members:team.members.map(p=>{
          const stage=target.find(t=>t.gender===p.gender)
          const match=stage?matchPlayer(p,ranked.filter(r=>r.stage_id===stage.id)):{rankId:null,existingPosition:null}
          return {...p,stageId:stage?.id||null,...match,...(p.placeholder||!p.name||!['M','F'].includes(p.gender)?{issue:'Atleta senza identità o genere confermato'}:{})}
        })})
    }
    events.push({id,name:ctx.tournaments.find(t=>t.id===id)!.name,count:teams.length,offset,proposed:positions.size,provisional:[...positions.values()].filter(p=>p.provisional).length})
    offset+=teams.length
  }
  // Prevent one person being automatically assigned twice. Operator can exclude either duplicate.
  const counts=new Map<string,number>()
  for(const r of rows)for(const p of r.members)if(p.stageId)counts.set(p.id,(counts.get(p.id)||0)+1)
  const duplicateIds=[...counts].filter(([,count])=>count>1).map(([id])=>id)
  const view={stage:ctx.stage,targets:target,events,rows,curves,duplicateIds,totalTeams:offset,existingColumns}
  const fingerprint=createHash('sha256').update(JSON.stringify({view,existingSnapshot})).digest('hex')
  return {...view,fingerprint}
}

export async function POST(req:NextRequest){
  try{
    requireAdmin(req)
    const body=await req.json()
    const db=getSupabaseAdmin()
    if(body.action==='list'){
      const ctx=await context(db,body.stageId)
      const {count,error}=await db.from('rank_stage_result').select('player_id',{count:'exact',head:true}).eq('stage_id',ctx.stage.id).gt('position',0)
      if(error)throw new Error(error.message)
      return NextResponse.json({...ctx,existingCount:count??0})
    }
    if(body.action==='preview')return NextResponse.json(await preview(db,body))
    ensure(body.action==='confirm','Operazione non valida')
    const data=await preview(db,body)
      ensure(data.fingerprint===body.fingerprint,'I dati sono cambiati. Ricarica l’anteprima prima di confermare.')
      ensure(!data.existingColumns.length||body.acknowledgeExisting===true,'La colonna contiene già piazzamenti: conferma esplicitamente prima di importare.')
      ensure(data.stage.total_teams===data.totalTeams||body.acceptDifferentTotal===true,'Verifica e conferma il totale squadre della colonna.')
      ensure(Array.isArray(body.items)&&body.items.length<=data.rows.length,'Selezione non valida')
      ensure(!body.items.some((item:any)=>item?.position!=null&&data.rows.some(row=>row.id===item?.id&&row.provisional))||body.acknowledgeProvisional===true,'Conferma che vuoi salvare anche i piazzamenti provvisori.')
      const seen=new Set<string>(),seenRows=new Set<string>(),seenRank=new Set<string>()
      const writes:{stage:ImportStage;member:ImportRow['members'][number];position:number|null}[]=[]
      for(const item of body.items){
        const row=data.rows.find(r=>r.id===item?.id)
        ensure(row&&!row.issue&&!seenRows.has(item.id),'Coppia non valida o duplicata')
        seenRows.add(item.id)
        const position=item.position
        ensure(position===null||(Number.isInteger(position)&&position>=1&&position<=data.stage.total_teams),'Piazzamento non valido')
        for(const member of row!.members){
          if(!member.stageId)continue
          ensure(!member.issue&&!seen.has(member.id),'Atleta duplicato o non riconosciuto: escludi la coppia e correggi manualmente')
          seen.add(member.id)
          const key=member.stageId+':'+(member.rankId||normalizeName(member.name))
          ensure(!seenRank.has(key),'Due atleti corrispondono allo stesso profilo in classifica. Verifica i nomi.')
          seenRank.add(key)
          writes.push({stage:data.targets.find(s=>s.id===member.stageId)!,member,position})
        }
      }
      ensure(writes.length,'Nessun atleta selezionato per la classifica')
      const batch=writes.map(({stage,member,position})=>{
        const bucket=stage.total_teams<=8?'S':stage.total_teams<=16?'M':stage.total_teams<=32?'L':'XL'
        const config=data.curves.find(r=>r.bucket===bucket)
        const cfg=config?{base:Number(config.base),min_last:Number(config.min_last),curve_percent:Number(config.curve_percent)}:undefined
        return {stage_id:stage.id,edition_id:stage.edition_id,gender:stage.gender,total_teams:stage.total_teams,multiplier:stage.multiplier,
          player_ref:member.id,rank_id:member.rankId,display_name:member.name,previous_position:member.existingPosition,position,
          base_points:position===null?null:score(position,stage.total_teams,1,cfg),points_awarded:position===null?null:score(position,stage.total_teams,Number(stage.multiplier),cfg)}
      })
      const {data:result,error}=await db.rpc('mattabel_confirm_stage_import',{p_rows:batch})
      if(error){
        if(error.code==='40001')throw new InputError('I dati sono cambiati. Ricarica l’anteprima prima di confermare.')
        throw new Error(error.message)
      }
      return NextResponse.json({ok:true,...result})
  }catch(e){
    if(e instanceof Response)return e
    if(e instanceof InputError)return NextResponse.json({error:e.message},{status:400})
    console.error('Importazione classifica',e)
    return NextResponse.json({error:'Impossibile completare l’operazione. Nessuna modifica confermata; riprova.'},{status:500})
  }
}
