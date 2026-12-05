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

    const [groups, brackets] = await Promise.all([
      db.from('group_states').select('tournament_id, is_public, times:state->times').in('tournament_id', ids),
      db.from('bracket_states').select('tournament_id, is_public').in('tournament_id', ids),
    ])
    if (groups.error) throw groups.error
    if (brackets.error) throw brackets.error
    const groupById = new Map((groups.data ?? []).map(g => [g.tournament_id, g]))
    const bracketById = new Map((brackets.data ?? []).map(b => [b.tournament_id, b.is_public]))

    const items = await Promise.all(active.map(async t => {
      const group = groupById.get(t.id)
      const groupsPublic = group?.is_public === true
      const bracketsPublic = bracketById.get(t.id) === true
      const online = groupsPublic || bracketsPublic
      const phase = tournamentHasStarted(t.event_date, group?.times)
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
