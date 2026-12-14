// app/api/tournaments/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabaseServer'
import { authenticatedStaff } from '../../../lib/staffSession'
import { privateCreationEnabled, privateHeaders } from '../../../lib/privateTournament'
import { randomBytes } from 'node:crypto'
export const dynamic='force-dynamic'
export const fetchCache='force-no-store'

export async function GET(req: NextRequest) {
  const sp = new URL(req.url).searchParams
  const tour_id = sp.get('tour_id') || sp.get('tourId') || ''
  const include_closed = sp.get('include_closed') === '1'

  const s = supabaseAdmin()

  let q = s
    .from('tournaments')
    .select('*')
    .order('event_date', { ascending: true })
    .order('created_at', { ascending: true })

  if (!(await authenticatedStaff(req))) q=q.eq('is_private',false)
  const id=sp.get('id'); if(id)q=q.eq('id',id)
  if (tour_id) q = q.eq('tour_id', tour_id)

  if (!include_closed) q = q.neq('status', 'closed')

  const { data, error } = await q
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  return NextResponse.json({ items: data ?? [] },{headers:privateHeaders})
}

export async function POST(req: NextRequest) {
  const b = await req.json()
  const s = supabaseAdmin()
  const payload = {
    tour_id: b.tour_id,
    name: String(b.name || '').trim(),
    event_date: b.event_date ?? null,
    multiplier: Number(b.multiplier ?? 1) || 1,
    max_teams: b.max_teams ?? null,
  }
  if (!payload.tour_id || !payload.name) {
    return NextResponse.json({ error: 'tour_id e name obbligatori' }, { status: 400 })
  }
  if(b.is_private===true){
    if(!privateCreationEnabled())return NextResponse.json({preview_demo:true,error:'La creazione reale sarà disponibile dopo la pubblicazione. La preview usa dati dimostrativi.'},{status:409})
    if(!(await authenticatedStaff(req)))return NextResponse.json({error:'Accedi di nuovo come Staff'},{status:401})
    const token=randomBytes(32).toString('hex')
    const {data,error}=await s.rpc('mattabel_create_private_tournament',{p_tour:payload.tour_id,p_name:payload.name,p_date:payload.event_date,p_max:payload.max_teams,p_token:token})
    if(error)return NextResponse.json({error:error.message},{status:500})
    return NextResponse.json({item:data,token},{headers:privateHeaders})
  }
  const { data, error } = await s.from('tournaments').insert(payload).select().single()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ item: data })
}

export async function PATCH(req: NextRequest) {
  const b = await req.json()
  const id = String(b.id || '')
  if (!id) return NextResponse.json({ error: 'id mancante' }, { status: 400 })
  const upd: any = {}
  ;['name','event_date','multiplier','max_teams','status','archived','closed_at','tour_id'].forEach(k=>{
    if (b[k] !== undefined) upd[k] = b[k]
  })
  const s = supabaseAdmin()
  const { data, error } = await s.from('tournaments').update(upd).eq('id', id).select().single()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ item: data })
}

export async function DELETE(req: NextRequest) {
  const sp = new URL(req.url).searchParams
  const id = sp.get('id')
  if (!id) return NextResponse.json({ error: 'id mancante' }, { status: 400 })
  const s = supabaseAdmin()
  const {data:target,error:targetError}=await s.from('tournaments').select('id,is_private').eq('id',id).maybeSingle()
  if(targetError)return NextResponse.json({error:targetError.message},{status:500})
  if(target?.is_private){
    if(!(await authenticatedStaff(req)))return NextResponse.json({error:'Non autorizzato'},{status:401})
    const expected=process.env.ADMIN_DELETE_KEY
    if(!expected||req.headers.get('x-admin-delete-key')!==expected||sp.get('confirm_private')!=='1')return NextResponse.json({error:'Conferma e password cancellazione richieste'},{status:403})
  }
  const { error } = await s.from('tournaments').delete().eq('id', id)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}
