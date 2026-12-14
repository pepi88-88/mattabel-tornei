import { demoToken,demoId,demoGroups,demoBracket,previewDemoEnabled } from '../../../../../lib/privateTournamentDemo'
// app/api/groups/public/state/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabaseAdmin'

export const dynamic = 'force-dynamic'
// opzionale: hard no-cache
export const revalidate = 0
export const fetchCache = 'force-no-store'
const headers = {'Cache-Control':'private, no-store, no-cache, max-age=0, must-revalidate','CDN-Cache-Control':'no-store','Vercel-CDN-Cache-Control':'no-store'}

export async function GET(req: NextRequest) {
  const sb = getSupabaseAdmin(true)
  const tid = new URL(req.url).searchParams.get('tournament_id')?.trim()
  if (!tid) {
    return NextResponse.json({ is_public: false, state: null, error: 'Missing tournament_id' }, { status: 400, headers })
  }

  if(previewDemoEnabled()&&tid===demoId&&req.nextUrl.searchParams.get('access')===demoToken)return NextResponse.json({is_public:true,state:demoGroups},{headers})
  const {data,error} = await sb.rpc('mattabel_authorized_group_snapshot',{p_tournament_id:tid,p_token:req.nextUrl.searchParams.get('access') || null,p_request_id:crypto.randomUUID()})

  if (error) {
    return NextResponse.json({ is_public: false, state: null, error: error.message }, { status: 500, headers })
  }
  if (!data) {
    return NextResponse.json({ is_public: false, state: null }, { status: 404, headers })
  }

  // Se non è pubblico, NON 403: restituisci il contratto che la UI atleta si aspetta
  // Il flag salvato in Supabase è la fonte di verità: se lo Staff
  // disattiva la pubblicazione, la vecchia proprietà JSON non deve riaprirla.
  const flagPublic = data.is_public === true
  if (!flagPublic) {
    return NextResponse.json({ is_public: false, state: null }, {headers})
  }

  // Per sicurezza restituisci solo i campi necessari alla UI atleta
  const st = (data.state || {}) as any
  const safeState = {
    groupsCount: st.groupsCount ?? 0,
    meta: st.meta ?? {},
    assign: st.assign ?? {},
    times: st.times ?? {},
    gField: st.gField ?? {},
    matchFields: st.matchFields ?? {},
    matchOrder: st.matchOrder ?? {},
    scores: st.scores ?? {},
    labels: st.labels ?? {},
  }

  return NextResponse.json({ is_public: true, state: safeState }, {headers})
}
