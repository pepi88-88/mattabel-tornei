/** Only completed group standings can feed knockout brackets. */
type GroupMeta = { capacity: number; format?: string; bestOf?: number }
type Score = { a: string; b: string }

export function isGroupMatchComplete(rows: Score[], matchIndex: number, bestOf: number): boolean {
  const sets = bestOf === 3 ? 3 : 1
  const target = sets === 3 ? 2 : 1
  let aWins = 0, bWins = 0
  for (let i = 0; i < sets; i++) {
    const row = rows[matchIndex * sets + i]
    const aText = String(row?.a ?? '').trim()
    const bText = String(row?.b ?? '').trim()
    if (!aText || !bText) return false
    const a = Number(aText), b = Number(bText)
    if (!Number.isFinite(a) || !Number.isFinite(b) || a < 0 || b < 0 || a === b) return false
    if (a > b) aWins++
    else bWins++
    if (aWins >= target || bWins >= target) return true
  }
  return false
}

export function isGroupComplete(meta: GroupMeta | undefined, rows: Score[] = [], hasTeam: (slot: number) => boolean): boolean {
  const cap = Number(meta?.capacity ?? 0)
  if (!Number.isInteger(cap) || cap < 2) return false
  for (let slot = 1; slot <= cap; slot++) if (!hasTeam(slot)) return false
  const matchCount = cap === 4 && (meta?.format ?? 'pool').toLowerCase() === 'pool' ? 4 : cap * (cap - 1) / 2
  for (let i = 0; i < matchCount; i++) if (!isGroupMatchComplete(rows, i, Number(meta?.bestOf ?? 1))) return false
  return true
}
