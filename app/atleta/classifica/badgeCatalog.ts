// All badges are derived from the selected seasonal ranking, not stored awards.
export type BadgeFamily = 'attendance' | 'wins' | 'podiums' | 'top5' | 'points' | 'rank' | 'gas'
export type BadgeTier = 'bronze' | 'silver' | 'gold' | 'emerald' | 'diamond'
export type BadgeDefinition = {
  id: string; family: BadgeFamily; tier: BadgeTier; name: string; description: string; target: number
}
export type BadgeStats = {
  history: readonly { position: number }[]; total: number; rank: number; gas: number | null
}
export type AthleteBadge = BadgeDefinition & {
  earned: boolean; progress: number; progressText: string; current: boolean
}

export const badgeGroups: { family: BadgeFamily; title: string; current?: boolean }[] = [
  { family: 'attendance', title: 'Partecipazione' },
  { family: 'wins', title: 'Vittorie' },
  { family: 'podiums', title: 'Podi' },
  { family: 'top5', title: 'Costanza' },
  { family: 'points', title: 'Punti stagionali' },
  { family: 'rank', title: 'Classifica attuale', current: true },
  { family: 'gas', title: 'Gasometro attuale', current: true },
]

export const badgeDefinitions: readonly BadgeDefinition[] = [
  { id:'first', family:'attendance', tier:'bronze', name:'Esordio', description:'Disputa la prima tappa', target:1 },
  { id:'three', family:'attendance', tier:'silver', name:'Sempre presente', description:'Disputa 3 tappe', target:3 },
  { id:'six', family:'attendance', tier:'gold', name:'Pilastro Mattabel', description:'Disputa 6 tappe', target:6 },
  { id:'ten', family:'attendance', tier:'emerald', name:'Veterano', description:'Disputa 10 tappe', target:10 },
  { id:'fifteen', family:'attendance', tier:'diamond', name:'Inarrestabile', description:'Disputa 15 tappe', target:15 },
  { id:'win1', family:'wins', tier:'bronze', name:'Primo oro', description:'Vinci 1 torneo', target:1 },
  { id:'win3', family:'wins', tier:'gold', name:'Tripletta', description:'Vinci 3 tornei', target:3 },
  { id:'win5', family:'wins', tier:'diamond', name:'Collezionista di ori', description:'Vinci 5 tornei', target:5 },
  { id:'podium1', family:'podiums', tier:'bronze', name:'Sul podio', description:'Conquista 1 podio', target:1 },
  { id:'podium3', family:'podiums', tier:'silver', name:'Zona podio', description:'Conquista 3 podi', target:3 },
  { id:'podium5', family:'podiums', tier:'gold', name:'Specialista del podio', description:'Conquista 5 podi', target:5 },
  { id:'top53', family:'top5', tier:'silver', name:'Sempre sul pezzo', description:'Arriva nella Top 5 in 3 tappe', target:3 },
  { id:'top56', family:'top5', tier:'emerald', name:'Alta quota', description:'Arriva nella Top 5 in 6 tappe', target:6 },
  { id:'points100', family:'points', tier:'bronze', name:'A quota cento', description:'Raggiungi 100 punti stagionali', target:100 },
  { id:'points250', family:'points', tier:'silver', name:'A tutta sabbia', description:'Raggiungi 250 punti stagionali', target:250 },
  { id:'points500', family:'points', tier:'gold', name:'Mezzo migliaio', description:'Raggiungi 500 punti stagionali', target:500 },
  { id:'points1000', family:'points', tier:'diamond', name:'Club dei mille', description:'Raggiungi 1.000 punti stagionali', target:1000 },
  { id:'rank10', family:'rank', tier:'silver', name:'Top 10', description:'Nei primi 10 in classifica con almeno 2 tappe', target:10 },
  { id:'rank3', family:'rank', tier:'gold', name:'Élite', description:'Nei primi 3 in classifica con almeno 2 tappe', target:3 },
  { id:'rank1', family:'rank', tier:'diamond', name:'Numero 1', description:'Primo in classifica con almeno 2 tappe', target:1 },
  { id:'gas75', family:'gas', tier:'silver', name:'In forma', description:'Gasometro al 75% con almeno 3 tappe', target:75 },
  { id:'gas90', family:'gas', tier:'gold', name:'On Fire', description:'Gasometro al 90% con almeno 3 tappe', target:90 },
  { id:'gas100', family:'gas', tier:'diamond', name:'A tutto gas', description:'Gasometro al 100% con almeno 3 tappe', target:100 },
]

const format = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 2 })
const nonnegative = (n: number) => Number.isFinite(n) ? Math.max(0,n) : 0

export function calculateAthleteBadges(stats: BadgeStats): AthleteBadge[] {
  const history = stats.history.filter(item => Number.isInteger(item.position) && item.position > 0)
  const played = history.length
  const values = {
    attendance: played,
    wins: history.filter(item => item.position === 1).length,
    podiums: history.filter(item => item.position <= 3).length,
    top5: history.filter(item => item.position <= 5).length,
    points: nonnegative(stats.total),
  }
  return badgeDefinitions.map(badge => {
    if (badge.family === 'rank') {
      const valid = played >= 2 && Number.isInteger(stats.rank) && stats.rank > 0
      const earned = valid && stats.rank <= badge.target
      return { ...badge, current: true, earned, progress: earned ? 1 : 0,
        progressText: played < 2 ? `${played}/2 tappe` : valid ? `${stats.rank}° attuale · Top ${badge.target}` : 'Posizione non disponibile' }
    }
    if (badge.family === 'gas') {
      const valid = played >= 3 && stats.gas !== null && Number.isFinite(stats.gas)
      const gas = Math.min(100, nonnegative(stats.gas ?? 0))
      return { ...badge, current: true, earned: valid && gas >= badge.target,
        progress: valid ? Math.min(1, gas / badge.target) : 0,
        progressText: played < 3 ? `${played}/3 tappe` : valid ? `${format.format(gas)}% / ${badge.target}%` : 'Gasometro non disponibile' }
    }
    const value=values[badge.family]
    return { ...badge, current: false, earned: value >= badge.target,
      progress: Math.min(1,value/badge.target),
      progressText: `${format.format(value)}/${format.format(badge.target)}${badge.family==='points'?' pt':''}` }
  })
}

export function featuredBadges(badges: AthleteBadge[], limit=3): AthleteBadge[] {
  // Only one badge per family in the compact preview; favour sporting results.
  const familyPriority: BadgeFamily[]=['rank','wins','gas','podiums','top5','points','attendance']
  return familyPriority.flatMap(family=>{
    const earned=badges.filter(b=>b.family===family && b.earned)
    return earned.length ? [earned[earned.length-1]] : []
  }).slice(0,limit)
}
