import type { Bracket } from '../components/BracketCanvas'
import { computeRankingGroups, type Overrides } from './bracketRanking'
import { makeSlotResolver, makeExternalResolver, type PublicPersist } from './importGroupResolver'
import { resolveItaPosition, parseItaPositionToken, isItaStandingsComplete, rankedItaTeams } from './itaSources'
import { normalizeName } from './athleteProfileHistory'

export type SourcePlayer = { id:string; name:string; gender:string; placeholder:boolean }
export type SourceTeam = { id:string; label:string; members:SourcePlayer[] }
export type ImportStage = { id:string; edition_id:string; name:string; day:number; month:number; total_teams:number; multiplier:number; gender:string; edition_name:string }
export type ImportMember = SourcePlayer & { stageId:string|null; rankId:string|null; existingPosition:number|null; issue?:string }
export type ImportRow = { id:string; tournamentId:string; label:string; members:ImportMember[]; position:number|null; localPosition:number|null; provisional:boolean; issue?:string }
export type ScoreCurve = {base:number;min_last:number;curve_percent:number}

export function score(position:number, total:number, multiplier:number, config?:ScoreCurve) {
  const {base,min_last,curve_percent} = config || {base:100,min_last:10,curve_percent:100}
  return Math.round((total<=1 ? base : min_last+(base-min_last)*Math.pow((total-position)/(total-1),Math.max(.01,curve_percent/100)))*multiplier)
}

export function assignedIds(state:PublicPersist):string[] {
  const ids=new Set<string>()
  const count=Math.min(26,Number(state.groupsCount)||0)
  for(let i=0;i<count;i++){
    const letter=String.fromCharCode(65+i)
    for(let j=1;j<=Math.min(100,Number(state.meta?.[letter]?.capacity)||0);j++){
      const id=state.assign?.[letter+'-'+j]
      if(id)ids.add(id)
    }
  }
  return [...ids]
}
const teamKey=(s:string)=>normalizeName(s.replace(/—/g,'/'))
function resolveName(label:string, teams:SourceTeam[]):SourceTeam|undefined {
  const normalized=teamKey(label)
  const matches=teams.filter(team=>teamKey(team.label)===normalized)
  return matches.length===1?matches[0]:undefined
}

/** Match the service ranking. Group slots are provisional qualifiers until
 * their completed standings are available; unknown teams remain unassigned. */
export type ProposedPlacement = {position:number;provisional:boolean}
export function proposedPositions(group:PublicPersist, bracketState:any, teams:SourceTeam[]) {
  const result=new Map<string,ProposedPlacement>()
  const brackets:Bracket[]=Array.isArray(bracketState)?bracketState:bracketState?.items||[]
  const winners=bracketState?.winnersById||{}
  const overrides:Overrides=bracketState?.rankingOverrides||{}
  const frozen=Object.values(overrides).some(cat=>Object.values(cat).some(row=>row.frozen))
  const labels=new Map(teams.map(team=>[team.id,team.label]))
  const state={...group,labels:{...group.labels,...Object.fromEntries(labels)}}
  const external=makeExternalResolver(brackets,winners)
  const completed=makeSlotResolver(undefined,undefined,external,state)
  const provisionalTeams=new Set<string>()
  const base=(token:string)=>{
    const label=completed(token)
    if(label!=='—')return label
    // The service ranking shows assigned group slots even before matches.
    const raw=(external(token)||token).trim().toUpperCase().replace(/\s+/g,'')
    const match=raw.match(/^([A-Z])(\d{1,2})$/)||raw.match(/^(\d{1,2})([A-Z])$/)
    if(!match)return '—'
    const letterFirst=/^[A-Z]/.test(match[1])
    const letter=letterFirst?match[1]:match[2],pos=Number(letterFirst?match[2]:match[1])
    const id=state.assign?.[letter+'-'+pos]
    const team=id?teams.find(t=>t.id===id):undefined
    if(!team)return '—'
    provisionalTeams.add(team.id)
    return team.label
  }
  const resolve=(token:string)=>{
    const label=parseItaPositionToken(token)?resolveItaPosition(token,brackets,bracketState?.itaScoresById||{},base)||'—':base(token)
    return resolveName(label,teams)?.label||'—'
  }
  // Completed Italian-round-robin brackets have reliable standings too.
  const edits:Overrides=structuredClone(overrides)
  if(!frozen)for(const b of brackets){
    const scores=bracketState?.itaScoresById?.[b.id]
    if(b.type==='ITA'&&isItaStandingsComplete(b,scores)){
      const ranks=rankedItaTeams(b,scores,resolve)
      if(ranks.every(name=>name!=='—')&&new Set(ranks).size===ranks.length){
        edits[b.id]??={}
        ranks.forEach((name,i)=>{const key=name.trim().replace(/\s+/g,' ').toLocaleUpperCase('it-IT');edits[b.id][key]={local:i+1,...edits[b.id][key]}})
      }
    }
  }
  const groups=computeRankingGroups(brackets,winners,resolve,edits)
  const mapped=groups.flatMap(g=>g.rows.map(r=>resolveName(r.team,teams)?.id))
  const complete=mapped.length===teams.length&&!mapped.some(id=>!id)&&new Set(mapped).size===teams.length
  for(const g of groups){
    // Unfinished rows in a category can change the positions of its other teams.
    const uncertain=!complete||g.rows.some(row=>row.provisional||(!frozen&&provisionalTeams.has(resolveName(row.team,teams)?.id||'')))
    for(const row of g.rows){
      const team=resolveName(row.team,teams)
      const explicit=edits[row.sourceId]?.[row.team]?.total
      const rank=explicit??row.total
      if(team&&mapped.filter(id=>id===team.id).length===1&&Number.isInteger(rank)&&rank>=1&&rank<=teams.length)
        result.set(team.id,{position:rank,provisional:uncertain})
    }
  }
  return result
}

export function matchPlayer(player:SourcePlayer, ranked:{player_id:string; player_ref:string|null;display_name:string;position:number|null}[]) {
  const exact=ranked.filter(p=>p.player_ref===player.id)
  if(exact.length===1)return {rankId:exact[0].player_id,existingPosition:exact[0].position}
  if(exact.length>1)return {rankId:null,existingPosition:null,issue:'Più profili collegati allo stesso atleta'}
  const byName=ranked.filter(p=>normalizeName(p.display_name)===normalizeName(player.name))
  if(byName.length===1&&!byName[0].player_ref)return {rankId:byName[0].player_id,existingPosition:byName[0].position}
  if(byName.length)return {rankId:null,existingPosition:null,issue:'Nome già presente ma collegamento ambiguo'}
  return {rankId:null,existingPosition:null}
}
