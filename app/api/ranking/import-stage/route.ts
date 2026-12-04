import { NextRequest, NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/auth'
import { db } from '@/lib/db'
import { createHash } from 'node:crypto'
import { assignedIds, proposedPositions, matchPlayer, score, type ImportStage, type ImportRow, type SourceTeam, type SourcePlayer } from '../../../../lib/stageImport'
import { normalizeName, seasonYears } from '../../../../lib/athleteProfileHistory'

export const dynamic='force-dynamic'
export const runtime='nodejs'
class InputError extends Error {}
const uuid=(s:unknown):s is string=>typeof s==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)
const ensure=(ok:unknown,message:string)=>{if(!ok)throw new InputError(message)}
type Query={query:(sql:string,params?:any[])=>Promise<{rows:any[]}>}
async function context(c:Query,stageId:string){
  ensure(uuid(stageId),'Tappa non valida')
  const {rows:[stage]}=await c.query(`select s.*, e.gender,e.name edition_name,e.tour_id from rank_stage s join rank_edition e on e.id=s.edition_id where s.id=$1 and not e.is_archived`,[stageId])
  ensure(stage,'Tappa non trovata')
  const {rows:tours}=await c.query('select id,name,season_start,season_end from tours')
  const years=seasonYears(stage.edition_name)
  let selected=tours.filter(t=>t.id===stage.tour_id||normalizeName(t.name)===normalizeName(stage.edition_name))
  if(!selected.length&&years)selected=tours.filter(t=>Number(t.season_start)===years[0]&&Number(t.season_end)===years[1])
  ensure(selected.length===1,'Non è stato possibile associare il tour della classifica ai tornei.')
  const {rows:tournaments}=await c.query(`select t.id,t.name,coalesce(t.event_date,t.start_date)::text date,t.status,
    g.state is not null as has_groups from tournaments t left join group_states g on g.tournament_id=t.id where t.tour_id=$1 order by coalesce(t.event_date,t.start_date) desc nulls last,t.name`,[selected[0].id])
  const {rows:other}=await c.query(`select s.*, e.gender,e.name edition_name from rank_stage s join rank_edition e on e.id=s.edition_id
    where not e.is_archived and e.tour_id=$1 and e.gender<>$2 and e.name=$3 and s.day=$4 and s.month=$5 and s.total_teams=$6 order by s.name`,
    [stage.tour_id,stage.gender,stage.edition_name,stage.day,stage.month,stage.total_teams])
  return {stage:stage as ImportStage,tournaments,other:other as ImportStage[]}
}

async function preview(c:Query,body:any){
  const ctx=await context(c,body.stageId)
  const ids=body.tournamentIds
  ensure(Array.isArray(ids)&&ids.length>=1&&ids.length<=2&&new Set(ids).size===ids.length&&ids.every((id:any)=>ctx.tournaments.some(t=>t.id===id&&t.has_groups)),'Seleziona uno o due tornei con gironi disponibili')
  ensure(body.mode==='names'||body.mode==='results','Modalità non valida')
  const target=[ctx.stage]
  if(body.otherStageId){const other=ctx.other.find(s=>s.id===body.otherStageId);ensure(other,'Tappa dell’altra classifica non valida');target.push(other!)}
  const {rows:curves}=await c.query('select bucket,base,min_last,curve_percent from rank_legend_curve order by bucket')
  const {rows:ranked}=await c.query(`select p.player_id,p.player_ref,p.display_name,s.id stage_id,r.position from rank_stage s
    join rank_player p on p.edition_id=s.edition_id left join rank_stage_result r on r.stage_id=s.id and r.player_id=p.player_id
    where s.id=any($1::uuid[])`,[target.map(t=>t.id)])
  const rows:ImportRow[]=[]
  const events=[]
  let offset=0
  for(const id of ids){
    const {rows:[g]}=await c.query('select state from group_states where tournament_id=$1',[id])
    const state=g?.state||{}
    const assigned=assignedIds(state)
    ensure(assigned.length,'Nessuna coppia assegnata ai gironi del torneo selezionato')
    const {rows:records}=await c.query(`select r.id,r.team_id,r.team_name,t.player_a,t.player_b,r.c_player_id,r.d_player_id
      from registrations r join teams t on t.id=r.team_id where r.tournament_id=$1 and (r.id=any($2::uuid[]) or r.team_id=any($2::uuid[]))`,[id,assigned.filter(uuid)])
    const playerIds=[...new Set(records.flatMap(r=>[r.player_a,r.player_b,r.c_player_id,r.d_player_id]).filter(uuid))]
    const {rows:people}=await c.query('select id,first_name,last_name,gender,is_placeholder from players where id=any($1::uuid[])',[playerIds])
    const byId=new Map<string,SourcePlayer>(people.map(p=>[p.id,{id:p.id,name:[p.last_name,p.first_name].filter(Boolean).join(' ').trim().toUpperCase(),gender:String(p.gender||'').trim().toUpperCase(),placeholder:!!p.is_placeholder}]))
    const teams:SourceTeam[]=assigned.map(a=>{
      const matches=records.filter(r=>r.id===a||r.team_id===a)
      const r=matches.length===1?matches[0]:null
      return {id:a,label:state.labels?.[a]||r?.team_name||'Coppia senza nome',members:r?[r.player_a,r.player_b,r.c_player_id,r.d_player_id].filter(uuid).map(p=>byId.get(p)).filter((p):p is SourcePlayer=>!!p):[]}
    })
    const {rows:[b]}=await c.query('select state from bracket_states where tournament_id=$1',[id])
    const positions=body.mode==='results'?proposedPositions(state,b?.state,teams):new Map<string,number>()
    for(const team of teams){
      const local=positions.get(team.id)??null
      rows.push({id:id+':'+team.id,tournamentId:id,label:team.label,localPosition:local,position:local===null?null:offset+local,
        ...(team.members.length<2?{issue:'Iscrizione della coppia non riconosciuta'}:{}),
        members:team.members.map(p=>{
          const stage=target.find(t=>t.gender===p.gender)
          const match=stage?matchPlayer(p,ranked.filter(r=>r.stage_id===stage.id)):{rankId:null,existingPosition:null}
          return {...p,stageId:stage?.id||null,...match,...(p.placeholder||!p.name||!['M','F'].includes(p.gender)?{issue:'Atleta senza identità o genere confermato'}:{})}
        })})
    }
    events.push({id,name:ctx.tournaments.find(t=>t.id===id).name,count:teams.length,offset,proposed:positions.size})
    offset+=teams.length
  }
  // Prevent one person being automatically assigned twice. Operator can exclude either duplicate.
  const counts=new Map<string,number>()
  for(const r of rows)for(const p of r.members)if(p.stageId)counts.set(p.id,(counts.get(p.id)||0)+1)
  const duplicateIds=[...counts].filter(([,count])=>count>1).map(([id])=>id)
  const view={stage:ctx.stage,targets:target,events,rows,curves,duplicateIds,totalTeams:offset}
  const fingerprint=createHash('sha256').update(JSON.stringify(view)).digest('hex')
  return {...view,fingerprint}
}

export async function POST(req:NextRequest){
  try{
    requireAdmin(req)
    const body=await req.json()
    if(body.action==='list')return NextResponse.json(await context(db,body.stageId))
    if(body.action==='preview')return NextResponse.json(await preview(db,body))
    ensure(body.action==='confirm','Operazione non valida')
    const result=await db.tx(async c=>{
      // Serialize these imports per stage; all validation and writes are transactional.
      await c.query('select pg_advisory_xact_lock(hashtext($1))',['mattabel-rank-stage-import'])
      const data=await preview(c,body)
      ensure(data.fingerprint===body.fingerprint,'I dati sono cambiati. Ricarica l’anteprima prima di confermare.')
      ensure(data.stage.total_teams===data.totalTeams||body.acceptDifferentTotal===true,'Verifica e conferma il totale squadre della colonna.')
      ensure(Array.isArray(body.items)&&body.items.length<=data.rows.length,'Selezione non valida')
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
      let added=0,results=0
      for(const {stage,member,position} of writes){
        let rankId=member.rankId
        if(!rankId){
          const {rows:[p]}=await c.query('insert into rank_player(edition_id,display_name,player_ref) values($1,$2,$3) returning player_id',[stage.edition_id,member.name,member.id])
          rankId=p.player_id;added++
        }
        if(position===null)continue
        const bucket=stage.total_teams<=8?'S':stage.total_teams<=16?'M':stage.total_teams<=32?'L':'XL'
        const config=data.curves.find(r=>r.bucket===bucket)
        const cfg=config?{base:Number(config.base),min_last:Number(config.min_last),curve_percent:Number(config.curve_percent)}:undefined
        const pts=score(position,stage.total_teams,Number(stage.multiplier),cfg)
        const base=score(position,stage.total_teams,1,cfg)
        await c.query(`insert into rank_stage_result(stage_id,player_id,position,base_points,multiplier,points_awarded)
          values($1,$2,$3,$4,$5,$6) on conflict(stage_id,player_id) do update set position=excluded.position,base_points=excluded.base_points,multiplier=excluded.multiplier,points_awarded=excluded.points_awarded`,[stage.id,rankId,position,base,stage.multiplier,pts])
        results++
      }
      return {added,results}
    })
    return NextResponse.json({ok:true,...result})
  }catch(e){
    if(e instanceof Response)return e
    if(e instanceof InputError)return NextResponse.json({error:e.message},{status:400})
    console.error('Importazione classifica',e)
    return NextResponse.json({error:'Importazione non riuscita. Nessuna modifica confermata; riprova.'},{status:500})
  }
}
