import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabaseAdmin'
import { privateHeaders,notFound,tokenValid } from '../../../../lib/privateTournament'
import { demoEvent,demoToken,previewDemoEnabled } from '../../../../lib/privateTournamentDemo'
export const dynamic='force-dynamic'
export const fetchCache='force-no-store'
export async function GET(req:NextRequest){
  const token=req.nextUrl.searchParams.get('token')
  if(!tokenValid(token))return notFound()
  if(previewDemoEnabled()&&token===demoToken)return NextResponse.json({...demoEvent,demo:true},{headers:privateHeaders})
  const {data,error}=await getSupabaseAdmin(true).rpc('mattabel_private_event_snapshot',{p_token:token,p_request_id:crypto.randomUUID()})
  if(error)return NextResponse.json({error:'Caricamento non riuscito'},{status:503,headers:privateHeaders})
  return data?NextResponse.json(data,{headers:privateHeaders}):notFound()
}
