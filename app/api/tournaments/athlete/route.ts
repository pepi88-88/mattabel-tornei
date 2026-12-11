import { NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabaseAdmin'
import { publicRegistrationUrl } from '../../../../lib/registrationLinks'
import { tournamentHasStarted } from '../../../../lib/athleteTournamentPhase'

export const dynamic = 'force-dynamic'
export const revalidate = 0
export const fetchCache = 'force-no-store'

const liveHeaders = {
  'Cache-Control': 'private, no-store, no-cache, max-age=0, must-revalidate',
  'CDN-Cache-Control': 'no-store',
  'Vercel-CDN-Cache-Control': 'no-store',
  'Pragma': 'no-cache',
  'Expires': '0',
}

export async function GET(req: Request) {
  const tourId = new URL(req.url).searchParams.get('tour_id')?.trim()
  if (!tourId) return NextResponse.json({ error: 'Tour mancante' }, { status: 400, headers: liveHeaders })

  try {
    const db = getSupabaseAdmin(true)
    // One POST RPC reads the live database, avoiding independent cached GET/HEAD
    // queries and ensuring counts and publication flags share the same snapshot.
    const result = await db.rpc('mattabel_athlete_tournaments_live_v2', { p_tour_id: tourId, p_request_id: crypto.randomUUID() })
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
    return NextResponse.json({ items }, { headers: liveHeaders })
  } catch (err) {
    console.error('Athlete tournaments:', err)
    return NextResponse.json({ error: 'Impossibile caricare i tornei' }, { status: 500, headers: liveHeaders })
  }
}
