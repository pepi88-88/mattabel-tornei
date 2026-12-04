import type { Bracket } from '../components/BracketCanvas'
type Side = 'A' | 'B' | undefined
export type Winners = Record<string, Record<string, Side>>
type Placement = { local?: number; total?: number; category?: string; frozen?: boolean }
export type Overrides = Record<string, Record<string, Placement>>
const validTeam = (name: string) => {
  const text = name.trim()
  return !!text && !/^(?:[-—?]|BYE|Slot\s+\d+|(?:Winner|Loser|Vincente|Perdente)\b.*|[A-Z]\d{1,2}|\d+)$/i.test(text)
}
const normal = (s: string) => s.trim().replace(/\s+/g, ' ').toLocaleUpperCase('it-IT')
const LETTERS = ['R','Z','Y','X','W','V','U']
const pow2 = (n: number) => { let p = 1; while (p < n) p *= 2; return p }

function categoryProposal(
  bracket: Bracket,
  winners: Record<string, Side>,
  resolve: (t: string) => string
) {
  const nameFor = (token: string) => {
    const name = resolve(String(token || '')) || String(token || '')
    return validTeam(name) ? normal(name) : ''
  }
  const participants = new Set<string>()
  const inputMatches = [...(bracket.prelims || []), ...(bracket.r1 || [])]
  for (const match of inputMatches) {
    for (const token of [match.A, match.B]) {
      const name = nameFor(token)
      if (name) participants.add(name)
    }
  }
  for (const token of bracket.slots || []) {
    const name = nameFor(token)
    if (name) participants.add(name)
  }
  const assigned = new Map<string,number>()
  // Solo la singola eliminazione classica ha una proposta deterministica
  // indipendente da ripescaggi e schemi particolari.
  if (bracket.type === 'SE') {
    const rounds = Math.log2(pow2(Math.max(bracket.nTeams || 2, 2)))
    let previous: Array<{ winner: string; loser: string }> = []
    let semiLosers: string[] = []
    for (let round = 1; round <= rounds; round++) {
      const count = pow2(bracket.nTeams || 2) / Math.pow(2,round)
      const result: Array<{winner:string;loser:string}> = []
      for (let i=0;i<count;i++) {
        const code = (LETTERS[round-1] || 'R') + (i+1)
        const a = round === 1 ? nameFor(bracket.r1?.[i]?.A || '') : (previous[i*2]?.winner || '')
        const b = round === 1 ? nameFor(bracket.r1?.[i]?.B || '') : (previous[i*2+1]?.winner || '')
        const side = winners[code]
        const winner = a && b && side ? (side === 'A' ? a : b) : ''
        const loser = a && b && side ? (side === 'A' ? b : a) : ''
        if (loser) assigned.set(loser, Math.pow(2, rounds-round) + 1)
        result.push({winner,loser})
      }
      if (round === rounds-1) semiLosers = result.map(item=>item.loser).filter(Boolean)
      previous = result
    }
    if (previous[0]?.winner) assigned.set(previous[0].winner,1)
    if (rounds >= 2 && semiLosers.length === 2 && winners.THIRD) {
      const third = winners.THIRD === 'A' ? semiLosers[0] : semiLosers[1]
      const fourth = winners.THIRD === 'A' ? semiLosers[1] : semiLosers[0]
      if (third) assigned.set(third,3)
      if (fourth) assigned.set(fourth,4)
    }
  }
  return {
    teams: Array.from(participants),
    places: assigned,
  }
}


export function computeRankingGroups(brackets: Bracket[], winnersById: Winners, resolveToken:(s:string)=>string, overrides:Overrides) {
    const categoryInputs = brackets.map((bracket, index) => ({
      bracket, index, ...categoryProposal(bracket,winnersById[bracket.id] || {},resolveToken)
    }))
    // Exactly one team per EVENT: the lowest bracket it actually entered wins.
    const unique = new Map<string,{team:string;sourceId:string;inputOrder:number}>()
    // An explicitly saved snapshot is frozen until the operator presses
    // Rigenera. New results must not silently change the list or its ranks.
    const frozen=Object.values(overrides).some(category =>
      Object.values(category).some(value=>value.frozen===true))
    if(frozen){
      for(const cat of categoryInputs){
        for(const [team,value] of Object.entries(overrides[cat.bracket.id]||{})){
          if(value.frozen!==true)continue
          unique.set(team,{team,sourceId:cat.bracket.id,inputOrder:unique.size})
        }
      }
    }else{
      for (const cat of categoryInputs) cat.teams.forEach((team,index) =>
        unique.set(team,{team,sourceId:cat.bracket.id,inputOrder:index}))
      // Old hand-edited standings can contain teams whose bracket slots were
      // later modified. Keep those teams visible until an explicit regenerate.
      for(const cat of categoryInputs)for(const team of Object.keys(overrides[cat.bracket.id]||{})){
        if(!unique.has(team))unique.set(team,{team,sourceId:cat.bracket.id,inputOrder:unique.size})
      }
    }
    const buckets = new Map(brackets.map(bracket=>[bracket.id,[] as Array<{
      team:string;sourceId:string;inputOrder:number;auto:number|null;edit:Placement
    }>]))
    for (const entry of unique.values()) {
      const edit = overrides[entry.sourceId]?.[entry.team] || {}
      const target = brackets.some(b=>b.id===edit.category) ? edit.category! : entry.sourceId
      const source = categoryInputs.find(cat=>cat.bracket.id===entry.sourceId)
      buckets.get(target)?.push({
        ...entry,edit,
        auto:target===entry.sourceId?(source?.places.get(entry.team)||null):null,
      })
    }
    let offset = 0
    return categoryInputs.map(cat=>{
      const entries=buckets.get(cat.bracket.id)||[]
      // Stable provisional rank is determined BEFORE manual edits.
      // Editing one team's position must NEVER renumber another team.
      const base=entries.slice().sort((a,b)=>(a.auto??999)-(b.auto??999)
        ||a.inputOrder-b.inputOrder||a.team.localeCompare(b.team))
      const rows=base.map((entry,index)=>({
        ...entry,categoryId:cat.bracket.id,
        local:entry.edit.local??entry.auto??index+1,
        provisional:entry.edit.local==null&&entry.auto==null,
        total:0
      }))
      // Reorder rows only after the edit is committed (onBlur).
      rows.sort((a,b)=>a.local-b.local||a.inputOrder-b.inputOrder||a.team.localeCompare(b.team))
      // Competition ranks: if two teams are 3rd, both have total rank 3;
      // next bracket starts after all entrants (e.g. 5th for four teams).
      for(const row of rows){
        row.total=offset+rows.filter(other=>other.local<row.local).length+1
      }
      offset+=rows.length
      return {...cat,rows}
    })
}

