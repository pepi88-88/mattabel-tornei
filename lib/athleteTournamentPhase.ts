// Tournament dates and schedule times are local to the venue (Europe/Rome).
// A missing or invalid schedule falls back to 08:00.
const romeClock = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})

export function firstMatchMinute(times: unknown): number {
  if (!times || typeof times !== 'object') return 8 * 60
  let first: number | undefined
  for (const rows of Object.values(times)) {
    if (!Array.isArray(rows)) continue
    for (const value of rows) {
      if (typeof value !== 'string') continue
      const match = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(value.trim())
      if (!match) continue
      const hours = Number(match[1]), minutes = Number(match[2])
      if (hours > 23 || minutes > 59) continue
      const time = hours * 60 + minutes
      first = first === undefined ? time : Math.min(first, time)
    }
  }
  return first ?? 8 * 60
}

export function tournamentHasStarted(date: unknown, times: unknown, now = new Date()): boolean {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false
  const parts = romeClock.formatToParts(now)
  const get = (key: string) => parts.find(part => part.type === key)?.value ?? ''
  const today = get('year') + '-' + get('month') + '-' + get('day')
  // Keep an active tournament in progress after midnight until staff closes it.
  return today > date || (today === date && Number(get('hour')) * 60 + Number(get('minute')) >= firstMatchMinute(times))
}
