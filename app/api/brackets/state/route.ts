// app/api/brackets/state/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabaseServer'
import { requireAdmin } from '@/lib/auth'
import { canPublishBrackets } from '../../../../lib/bracketAutoPublication'

export async function GET(req: NextRequest) {
  const isAdmin = requireAdmin(req)            // <-- può essere false ora
  const s = supabaseAdmin()
  const sp = new URL(req.url).searchParams
  const tournament_id = sp.get('tournament_id') || ''
  if (!tournament_id) {
    return NextResponse.json({ error: 'Missing tournament_id' }, { status: 400 })
  }

  if (sp.get('visibility') === '1') {
    const { data, error } = await s.from('bracket_states').select('is_public')
      .eq('tournament_id', tournament_id).maybeSingle()
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ is_public: data?.is_public === true }, { headers: { 'Cache-Control': 'no-store' } })
  }

  const { data, error } = await s
    .from('bracket_states')
    .select('state, is_public, updated_at')
    .eq('tournament_id', tournament_id)
    .maybeSingle()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  // Se non admin: mostra solo se is_public === true
  if (!isAdmin) {
    if (data?.is_public) {
      return NextResponse.json({ state: data.state ?? {}, is_public: true, updated_at: data.updated_at })
    }
    // non pubblici -> ritorna vuoto
    return NextResponse.json({ state: {}, is_public: false })
  }

  // Admin: ritorna sempre
  return NextResponse.json({ state: data?.state || {}, is_public: data?.is_public ?? false, updated_at: data?.updated_at || 'new' })
}

export async function PUT(req: NextRequest) {
  if (!requireAdmin(req)) return new NextResponse('Unauthorized', { status: 401 })
  const s = supabaseAdmin()
  const body = await req.json().catch(()=>null) as { tournament_id?: string; state?: any; is_public?: boolean; base_updated_at?: string }
  const tournament_id = String(body?.tournament_id || '').trim()
  const state = body?.state ?? {}
  const is_public = typeof body?.is_public === 'boolean' ? body.is_public : undefined

  if (!tournament_id) {
    return NextResponse.json({ error: 'Missing tournament_id' }, { status: 400 })
  }

  // The staff bracket editor sends the whole bracket state. Preserve any
  // independently saved event standings, which must not be overwritten by
  // a later bracket edit or auto-save from another page.
  const { data: previous, error: readError } = await s.from('bracket_states')
    .select('state, updated_at').eq('tournament_id', tournament_id).maybeSingle()
  if (readError) return NextResponse.json({ error: readError.message }, { status: 500 })
  // I salvataggi offline usano la versione esatta letta in precedenza.
  // Un altro Staff potrebbe aver cambiato lo stesso tabellone durante l'assenza di rete.
  if (body?.base_updated_at && (previous?.updated_at||'new') !== body.base_updated_at) {
    return NextResponse.json({ error: 'Il tabellone è cambiato su un altro dispositivo', updated_at: previous?.updated_at }, { status: 409 })
  }
  const previousRankings = !Array.isArray(previous?.state)
    ? previous?.state?.rankingOverrides : undefined
  const nextState = !Array.isArray(state) && state && typeof state === 'object' && previousRankings
    ? { ...state, rankingOverrides: previousRankings } : state
  const payload: any = { tournament_id, state: nextState, updated_at: new Date().toISOString() }
  if (is_public !== undefined) payload.is_public = is_public   // opzionale

  if (body?.base_updated_at && previous) {
    // Confronto anche nella UPDATE: lettura e scrittura non devono sovrascrivere una modifica intermedia.
    const { data: updated, error } = await s.from('bracket_states')
      .update(payload).eq('tournament_id', tournament_id)
      .eq('updated_at', body.base_updated_at)
      .select('updated_at').maybeSingle()
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    if (!updated) return NextResponse.json({ error: 'Conflitto di salvataggio' }, { status: 409 })
    return NextResponse.json({ ok: true, updated_at: updated.updated_at })
  }
  if(body?.base_updated_at==='new'&&!previous){
    const {data,error}=await s.from('bracket_states').insert(payload).select('updated_at').single()
    if(error)return NextResponse.json({error:'Creazione tabellone non riuscita'},{status:error.code==='23505'?409:500})
    return NextResponse.json({ok:true,updated_at:data.updated_at})
  }
  const { error } = await s.from('bracket_states').upsert(payload)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}


// Cambia SOLO la visibilità pubblica, senza sovrascrivere incontri o risultati.
// Lo staff può attivare/disattivare il tabellone in qualsiasi momento.
export async function PATCH(req: NextRequest) {
  if (!requireAdmin(req)) return new NextResponse('Unauthorized', { status: 401 })
  const body = await req.json().catch(() => null) as { tournament_id?: string; is_public?: boolean } | null
  const tournament_id = String(body?.tournament_id || '').trim()
  if (!tournament_id || typeof body?.is_public !== 'boolean') {
    return NextResponse.json({ error: 'Dati pubblicazione non validi' }, { status: 400 })
  }
  const s = supabaseAdmin()
  const { data, error } = await s.from('bracket_states')
    .select('tournament_id, state, is_public')
    .eq('tournament_id', tournament_id).maybeSingle()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  if (!data) return NextResponse.json({ error: 'Non ci sono tabelloni da pubblicare' }, { status: 404 })
  const items = Array.isArray(data.state) ? data.state : (data.state?.items || [])
  if (body.is_public && (!Array.isArray(items) || items.length === 0)) {
    return NextResponse.json({ error: 'Crea prima almeno un tabellone' }, { status: 400 })
  }
  // A manual choice after completed groups consumes the one-time automatic action.
  const { data: groups, error: groupError } = await s.from('group_states')
    .select('state,is_public').eq('tournament_id', tournament_id).maybeSingle()
  if (groupError) return NextResponse.json({ error: groupError.message }, { status: 500 })
  const done = canPublishBrackets(groups?.state, groups?.is_public)
  const { data: updated, error: updateError } = await s.from('bracket_states')
    .update({ is_public: body.is_public, updated_at: new Date().toISOString(), ...(done ? { groups_auto_publish_done: true } : {}) })
    .eq('tournament_id', tournament_id)
    .select('is_public').maybeSingle()
  if (updateError) return NextResponse.json({ error: updateError.message }, { status: 500 })
  if (!updated) return NextResponse.json({ error: 'Pubblicazione non riuscita' }, { status: 409 })
  return NextResponse.json({ ok: true, is_public: !!updated.is_public })
}
