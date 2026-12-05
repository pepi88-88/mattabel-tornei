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
    // Read only; keep the same active-tournament selection as the athlete page.
    const tournaments = await db.from('tournaments').select('*')
      .eq('tour_id', tourId).neq('status', 'closed')
      .order('event_date', { ascending: true, nullsFirst: false })
      .order('created_at', { ascending: true })
    if (tournaments.error) throw tournaments.error
    const active = (tournaments.data ?? []).filter(t => !t.archived)
    if (!active.length) return NextResponse.json({ items: [] }, { headers: { 'Cache-Control': 'no-store' } })
    const ids = active.map(t => t.id)

    const publication = await db.rpc('mattabel_athlete_publication', { p_tournament_ids: ids })
    if (publication.error) throw publication.error
    type Publication = { tournament_id: string; groups_public: boolean; brackets_public: boolean; times: unknown }
    const publicationById = new Map<string, Publication>(((publication.data ?? []) as Publication[]).map(p => [p.tournament_id, p]))

    const items = await Promise.all(active.map(async t => {
      const visibility = publicationById.get(t.id)
      const groupsPublic = visibility?.groups_public === true
      const bracketsPublic = visibility?.brackets_public === true
      const online = groupsPublic || bracketsPublic
      const phase = tournamentHasStarted(t.event_date, visibility?.times)
        ? 'live' : online ? 'groups' : 'registration'
      let registrationsCount: number | null = null
      if (!online) {
        const result = await db.from('registrations')
          .select('id', { count: 'exact', head: true }).eq('tournament_id', t.id)
        if (result.error) throw result.error
        registrationsCount = result.count
      }
      // Never return private group data, payment data, or the capacity.
      return {
        id: t.id, name: t.name, event_date: t.event_date ?? null,
        phase, groupsPublic, bracketsPublic, registrationsCount,
        registration_url: !online && t.status === 'open' ? publicRegistrationUrl(t.registration_url) : null,
      }
    }))
    return NextResponse.json({ items }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    console.error('Athlete tournaments:', err)
    return NextResponse.json({ error: 'Impossibile caricare i tornei' }, { status: 500 })
  }
}
