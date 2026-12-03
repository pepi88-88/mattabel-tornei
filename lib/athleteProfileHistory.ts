export const MONTHS = ['gennaio','febbraio','marzo','aprile','maggio','giugno','luglio','agosto','settembre','ottobre','novembre','dicembre']
export const normalizeName = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[’']/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim()
export function seasonYears(name:string): [number,number] | null {
  const m=name.match(/\b(20\d{2}|\d{2})\s*[/\-]\s*(20\d{2}|\d{2})\b/)
  if(!m) return null
  const year=(v:string)=>Number(v)+(v.length===2?2000:0)
  return [year(m[1]),year(m[2])]
}
export type HistoryStage = {id:string;name:string;day:number;month:number}
export type HistoryTournament = {id:string;name:string;event_date:string|null;start_date:string|null}
export function sameStageDate(stage:HistoryStage,t:HistoryTournament):boolean {
  const date=t.event_date || t.start_date
  if(date) return Number(date.slice(5,7))===Number(stage.month) && Number(date.slice(8,10))===Number(stage.day)
  const month=MONTHS[Number(stage.month)-1]
  return Boolean(month && new RegExp(`\\b0?${Number(stage.day)}\\s+${month}\\b`).test(normalizeName(t.name)))
}
export function tournamentMatchesGender(name:string,gender:string):boolean {
 const n=normalizeName(name)
 if(/\b(misto|misti|mista|miste|mixed)\b/.test(n)) return true
 if(/\b(femminile|femminili|donne|intermedie|amatoriali f|f)\b/.test(n)) return gender==='F'
 if(/\b(maschile|maschili|uomini|m)\b/.test(n)) return gender==='M'
 return true
}
export function selectTournament(stage:HistoryStage,candidates:HistoryTournament[],gender:string):HistoryTournament|undefined {
  const matches=candidates.filter(t=>sameStageDate(stage,t)&&tournamentMatchesGender(t.name,gender))
  if(matches.length===1) return matches[0]
  const exact=matches.filter(t=>normalizeName(t.name)===normalizeName(stage.name))
  return exact.length===1?exact[0]:undefined
}
