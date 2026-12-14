import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabaseAdmin'
import { normalizeName, seasonYears, selectTournament, sameStageDate, tournamentMatchesGender, countAssignedTeams } from '../../../../lib/athleteProfileHistory'

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
type Person={id:string;first_name:string;last_name:string;gender:string;is_placeholder:boolean|null}
const publicName=(p:Person)=>[p.last_name,p.first_name?.trim()?.[0]?p.first_name.trim()[0].toUpperCase()+'.':''].filter(Boolean).join(' ')

export async function GET(req:NextRequest){
 const editionId=req.nextUrl.searchParams.get('edition_id')||''
 const playerId=req.nextUrl.searchParams.get('player_id')||''
 if(!uuid.test(editionId)||!uuid.test(playerId)) return NextResponse.json({error:'Profilo non valido'},{status:400})
 try {
  const db=getSupabaseAdmin()
  const [edition,rankPlayer]=await Promise.all([
   db.from('rank_edition').select('id,name,gender').eq('id',editionId).eq('is_archived',false).maybeSingle(),
   db.from('rank_player').select('player_ref,display_name').eq('edition_id',editionId).eq('player_id',playerId).maybeSingle()
  ])
  if(edition.error||rankPlayer.error) throw Error('Lettura profilo non riuscita')
  if(!edition.data||!rankPlayer.data) return NextResponse.json({error:'Atleta non trovato'},{status:404})
  const empty=()=>NextResponse.json({partners:{},teamCounts:{}},{headers:{'Cache-Control':'private, max-age=60'}})
  const years=seasonYears(edition.data.name)
  if(!years) return empty()
  const display=normalizeName(rankPlayer.data.display_name)
  const first=rankPlayer.data.display_name.trim().split(/\s+/)[0]?.replace(/[%_\\]/g,'') || ''
  if(!rankPlayer.data.player_ref&&!first)return empty()
  let persons=db.from('players').select('id,first_name,last_name,gender,is_placeholder').eq('gender',edition.data.gender)
  persons=rankPlayer.data.player_ref?persons.eq('id',rankPlayer.data.player_ref):persons.ilike('last_name',first+'%')
  const [people,tours,stages]=await Promise.all([
   persons,
   db.from('tours').select('id').eq('season_start',years[0]).eq('season_end',years[1]),
   db.from('rank_stage').select('id,name,day,month').eq('edition_id',editionId)
  ])
  if(people.error||tours.error||stages.error)throw Error('Lettura storico non riuscita')
  const matches=(people.data||[]).filter(p=>!p.is_placeholder&&(rankPlayer.data!.player_ref || normalizeName(p.last_name+' '+p.first_name)===display))
  if(matches.length!==1||!tours.data?.length||!stages.data?.length)return empty()
  const athlete=matches[0].id
  const [results,tournaments,teams]=await Promise.all([
   db.from('rank_stage_result').select('stage_id').eq('player_id',playerId).in('stage_id',stages.data.map(s=>s.id)).gt('position',0),
   db.from('tournaments').select('id,name,event_date,start_date').in('tour_id',tours.data.map(t=>t.id)).in('status',['open','closed']).eq('is_private',false),
   db.from('teams').select('id,player_a,player_b').or(`player_a.eq.${athlete},player_b.eq.${athlete}`)
  ])
  if(results.error||tournaments.error||teams.error)throw Error('Lettura partecipazioni non riuscita')
  const played=new Set((results.data||[]).map(r=>r.stage_id))
  const relevant=stages.data.filter(s=>played.has(s.id))
  const events=(tournaments.data||[]).filter(t=>relevant.some(s=>sameStageDate(s,t))&&tournamentMatchesGender(t.name,edition.data!.gender))
  if(!events.length)return empty()
  const teamIds=(teams.data||[]).map(t=>t.id)
  const or=[`c_player_id.eq.${athlete}`,`d_player_id.eq.${athlete}`,...(teamIds.length?[`team_id.in.(${teamIds.join(',')})`]:[])].join(',')
  const regs=await db.from('registrations').select('tournament_id,team_id,partner_status,c_player_id,d_player_id,c_status,d_status').in('tournament_id',events.map(t=>t.id)).or(or)
  if(regs.error)throw Error('Lettura iscrizioni non riuscita')
  const registrations=regs.data||[]
  const teamMap=new Map((teams.data||[]).map(t=>[t.id,t]))
  const missing=[...new Set(registrations.map(r=>r.team_id).filter(id=>id&&!teamMap.has(id)))]
  if(missing.length){
   const extra=await db.from('teams').select('id,player_a,player_b').in('id',missing)
   if(extra.error)throw Error('Lettura squadre non riuscita')
   for(const t of extra.data||[])teamMap.set(t.id,t)
  }
  const chosen=new Map<string,string[]>()
  const stageTournament=new Map<string,string>()
  for(const stage of relevant){
   const t=selectTournament(stage,events.filter(e=>registrations.some(r=>r.tournament_id===e.id)),edition.data.gender)
   if(!t)continue
   const rows=registrations.filter(r=>r.tournament_id===t.id)
   if(rows.length!==1)continue
   const r=rows[0],team=teamMap.get(r.team_id)
   const ids=[team?.player_a,r.partner_status==='looking'||r.partner_status==='cdc'?null:team?.player_b,r.c_status==='looking'||r.c_status==='cdc'?null:r.c_player_id,r.d_status==='looking'||r.d_status==='cdc'?null:r.d_player_id]
   if(!ids.includes(athlete))continue
   stageTournament.set(stage.id,t.id)
   chosen.set(stage.id,[...new Set(ids.filter((id):id is string=>Boolean(id&&id!==athlete)))])
  }
  const ids=[...new Set([...chosen.values()].flat())]
  const tournamentIds=[...new Set(stageTournament.values())]
  if(!tournamentIds.length)return empty()
  const [partners,groups]=await Promise.all([
    ids.length ? db.from('players').select('id,first_name,last_name,gender,is_placeholder').in('id',ids) : Promise.resolve({data:[],error:null}),
    db.from('group_states').select('tournament_id,assign:state->assign,meta:state->meta,groupCount:state->groupsCount').in('tournament_id',tournamentIds)
  ])
  if(partners.error)throw Error('Lettura compagni non riuscita')
  const teamCounts:Record<string,number>={}
  if(!groups.error){
   const counts=new Map((groups.data||[]).map(g=>[g.tournament_id,countAssignedTeams(g.assign,g.meta,g.groupCount)]))
   for(const [stage,tournamentId] of stageTournament){
    const count=counts.get(tournamentId)
    if(count && count>0)teamCounts[stage]=count
   }
  }
  const names=new Map((partners.data||[]).filter(p=>!p.is_placeholder).map(p=>[p.id,publicName(p)]))
  const output:Record<string,string[]>={}
  for(const [stage,people] of chosen){
   const list=people.map(id=>names.get(id)).filter((name):name is string=>Boolean(name))
   if(list.length)output[stage]=list
  }
  return NextResponse.json({partners:output,teamCounts},{headers:{'Cache-Control':'private, max-age=60'}})
 } catch {
  return NextResponse.json({error:'Compagni temporaneamente non disponibili'},{status:500})
 }
}
