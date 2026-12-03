import { NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabaseAdmin'
import { publicRegistrationUrl } from '../../../../lib/registrationLinks'

export const dynamic = 'force-dynamic'

function hasPlayedSet(scores: unknown): boolean {
  if (!scores || typeof scores !== 'object') return false
  return Object.values(scores).some(rows => Array.isArray(rows) && rows.some(row => {
    const a = row?.a, b = row?.b
    return a != null && b != null && String(a).trim() !== '' && String(b).trim() !== ''
      && Number.isFinite(Number(a)) && Number.isFinite(Number(b))
      && Number(a) >= 0 && Number(b) >= 0 && Number(a) !== Number(b)
  }))
}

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
    if (!active.length) return NextResponse.json({ items: [] })
    const ids = active.map(t => t.id)

    const [groups, brackets] = await Promise.all([
      db.from('group_states').select('tournament_id, scores:state->scores').in('tournament_id', ids).eq('is_public', true),
      db.from('bracket_states').select('tournament_id').in('tournament_id', ids).eq('is_public', true),
    ])
    if (groups.error) throw groups.error
    if (brackets.error) throw brackets.error
    const groupById = new Map((groups.data ?? []).map(g => [g.tournament_id, g]))
    const bracketIds = new Set((brackets.data ?? []).map(b => b.tournament_id))

    const items = await Promise.all(active.map(async t => {
      const group = groupById.get(t.id)
      const groupsPublic = !!group
      const bracketsPublic = bracketIds.has(t.id)
      const online = groupsPublic || bracketsPublic
      const phase = bracketsPublic || hasPlayedSet(group?.scores)
        ? 'live' : groupsPublic ? 'groups' : 'registration'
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
