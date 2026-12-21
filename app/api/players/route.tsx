// app/api/players/route.ts
import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabaseServer'
import { getSupabaseAdmin } from '@/lib/supabaseAdmin'
import { matchesPlayerSearch } from '../../../lib/playerSearch'

export const dynamic='force-dynamic'

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url)
  // supporta sia ?search= che ?q=
  const q = (searchParams.get('search') || searchParams.get('q') || '').trim()

  const sb = getSupabaseAdmin(true)
  const query=sb.from('players').select('id, first_name, last_name, email')
    .order('last_name',{ascending:true}).order('first_name',{ascending:true}).order('id',{ascending:true})
  const matches:any[]=[]
  for(let offset=0;;offset+=500){
    const {data,error}=await query.range(offset,offset+(q?499:199))
    if(error)return NextResponse.json({error:error.message},{status:500})
    for(const p of data||[]){
      if(!q||matchesPlayerSearch(p.last_name+' '+p.first_name,q)||matchesPlayerSearch(p.email||'',q))matches.push(p)
      if(matches.length>=200)break
    }
    if(!q||matches.length>=200||!data||data.length<500)break
  }
  return NextResponse.json({items:matches.map(p=>({id:p.id,display_name:[p.last_name,p.first_name].filter(Boolean).join(' ').trim()}))},{headers:{'Cache-Control':'private, no-store'}})
}


export async function POST(req: Request) {
  const body = await req.json()
  const sb = supabaseAdmin()
  const payload = {
    first_name: String(body.first_name || '').trim(),
    last_name:  String(body.last_name  || '').trim(),
    gender:     body.gender === 'F' ? 'F' : 'M',
    phone:      body.phone ? String(body.phone).trim() : null,
    email:      body.email ? String(body.email).trim() : null,
  }
  const { data, error } = await sb.from('players').insert(payload).select().single()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ item: data })
}

export async function PATCH(req: Request) {
  const body = await req.json()
  const id = String(body.id || '')
  if (!id) return NextResponse.json({ error: 'id mancante' }, { status: 400 })

  const sb = supabaseAdmin()
  const updates: Record<string, any> = {}
  ;(['first_name','last_name','gender','phone','email'] as const).forEach(k => {
    if (body[k] !== undefined) updates[k] = body[k]
  })

  const { data, error } = await sb.from('players').update(updates).eq('id', id).select().single()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ item: data })
}

export async function DELETE(req: Request) {
  const { searchParams } = new URL(req.url)
  const id = String(searchParams.get('id') || '')
  if (!id) return NextResponse.json({ error: 'id mancante' }, { status: 400 })

  const sb = supabaseAdmin()
  const { error } = await sb.from('players').delete().eq('id', id)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}
