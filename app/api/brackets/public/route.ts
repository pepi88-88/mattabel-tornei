import { demoToken,demoId,demoGroups,demoBracket,previewDemoEnabled } from '../../../../lib/privateTournamentDemo'
import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabaseAdmin'
import { bracketQualifications } from '../../../../lib/athleteBracketQualifications'

export const dynamic = 'force-dynamic'
export const revalidate = 0
export const fetchCache = 'force-no-store'
const headers = {'Cache-Control':'private, no-store, no-cache, max-age=0, must-revalidate','CDN-Cache-Control':'no-store','Vercel-CDN-Cache-Control':'no-store'}

export async function GET(req: NextRequest) {
  const id = new URL(req.url).searchParams.get('tournament_id')?.trim()
  if (!id) return NextResponse.json({error:'Missing tournament_id'},{status:400,headers})
  if(previewDemoEnabled()&&id===demoId&&req.nextUrl.searchParams.get('access')===demoToken)return NextResponse.json({is_public:true,state:demoBracket,qualifications:bracketQualifications(demoBracket,demoGroups as any)},{headers})
  const {data,error} = await getSupabaseAdmin(true).rpc('mattabel_authorized_bracket_snapshot',{p_tournament_id:id,p_token:req.nextUrl.searchParams.get('access') || null,p_request_id:crypto.randomUUID()})
  if(error) return NextResponse.json({error:error.message},{status:500,headers})
  if(!data) return NextResponse.json({is_public:false},{status:404,headers})
  if(data?.is_public !== true) return NextResponse.json({is_public:false},{headers})
  const st = data.state || {}
  const state = Array.isArray(st) ? st : {
    items:st.items ?? [], winnersById:st.winnersById ?? {},
    courtsByBracket:st.courtsByBracket ?? {}, bracketScoresById:st.bracketScoresById ?? {},
    itaScoresById:st.itaScoresById ?? {}
  }
  return NextResponse.json({is_public:true,state,qualifications:bracketQualifications(st,data.group_state ?? null)},{headers})
}
