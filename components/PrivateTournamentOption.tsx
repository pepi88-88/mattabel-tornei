import type { ReactNode } from 'react'

type TournamentOption = { id: string; is_private?: boolean }

/** Preserve the native select on mobile; the red dot and label remain visible
 * even on platforms that do not honor colors inside the system picker. */
export default function PrivateTournamentOption({ tournament, children }: {
  tournament: TournamentOption
  children: ReactNode
}) {
  const isPrivate = tournament.is_private === true
  return (
    <option value={tournament.id} className={isPrivate ? 'mt-private-tournament-option' : undefined}>
      {isPrivate ? '🔴 PRIVATA · ' : ''}{children}
    </option>
  )
}
