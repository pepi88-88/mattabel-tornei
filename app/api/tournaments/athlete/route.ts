import { NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabaseAdmin'
import { publicRegistrationUrl } from '../../../../lib/registrationLinks'
import { tournamentHasStarted } from '../../../../lib/athleteTournamentPhase'

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const tourId = new URL(req.url).searchParams.get('tour_id')?.trim()
  if (!tourId) return NextResponse.json({ error: 'Tour mancante' }, { status: 400 })

  try {
    const db = getSupabaseAdmin()
    // One POST RPC reads the live database, avoiding independent cached GET/HEAD
    // queries and ensuring counts and publication flags share the same snapshot.
    const result = await db.rpc('mattabel_athlete_tournaments_live', { p_tour_id: tourId })
    if (result.error) throw result.error
    type LiveTournament = {
      id: string; name: string; event_date: string | null; status: string;
      registration_url: string | null; groups_public: boolean; brackets_public: boolean;
      times: unknown; registrations_count: number | null;
    }
    const active = (result.data ?? []) as LiveTournament[]
    const items = active.map(t => {
      const groupsPublic = t.groups_public === true
      const bracketsPublic = t.brackets_public === true
      const online = groupsPublic || bracketsPublic
      const phase = tournamentHasStarted(t.event_date, t.times)
        ? 'live' : online ? 'groups' : 'registration'
      const registrationsCount = online ? null : t.registrations_count
      // Never return private group data, payment data, or the capacity.
      return {
        id: t.id, name: t.name, event_date: t.event_date ?? null,
        phase, groupsPublic, bracketsPublic, registrationsCount,
        registration_url: !online && t.status === 'open' ? publicRegistrationUrl(t.registration_url) : null,
      }
    })
    return NextResponse.json({ items }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    console.error('Athlete tournaments:', err)
    return NextResponse.json({ error: 'Impossibile caricare i tornei' }, { status: 500 })
  }
}
