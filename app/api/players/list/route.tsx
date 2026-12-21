import { NextRequest, NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/auth'
import { getSupabaseAdmin } from '@/lib/supabaseAdmin'
import { matchesPlayerSearch } from '../../../../lib/playerSearch'

export const dynamic='force-dynamic'

export async function GET(req: NextRequest) {
  if (!requireAdmin(req)) return new NextResponse('Unauthorized', { status: 401 })
  const s = getSupabaseAdmin(true)

  const sp = new URL(req.url).searchParams
  const q = (sp.get('q') || '').trim()
  const gender = (sp.get('gender') || 'all').toUpperCase()
  const limit = Math.max(1,Math.min(Math.floor(Number(sp.get('limit')||200))||200,500))
  const page = Math.max(1,Math.floor(Number(sp.get('page')||1))||1)
  const from = (page - 1) * limit
  const to = from + limit - 1

  let query = s.from('players')
    .select('id, first_name, last_name, gender, is_placeholder', { count: 'exact' })
    .eq('is_placeholder', false)
    .order('last_name', { ascending: true })
    .order('first_name', { ascending: true })
    .order('id', { ascending: true })

  if (gender === 'M' || gender === 'F') query = query.eq('gender', gender)
  // Search before pagination, including compound names and accented characters.
  if(q){
    const matches=[]
    for(let offset=0;;offset+=500){
      const {data,error}=await query.range(offset,offset+499)
      if(error)return NextResponse.json({error:error.message},{status:500})
      matches.push(...(data||[]).filter(p=>matchesPlayerSearch(p.last_name+' '+p.first_name,q)))
      if(!data||data.length<500)break
    }
    return NextResponse.json({items:matches.slice(from,to+1),total:matches.length,page,limit},{headers:{'Cache-Control':'private, no-store'}})
  }

  const { data, error, count } = await query.range(from, to)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ items: data ?? [], total: count ?? 0, page, limit },{headers:{'Cache-Control':'private, no-store'}})
}
