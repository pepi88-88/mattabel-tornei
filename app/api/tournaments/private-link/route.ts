import { NextRequest, NextResponse } from 'next/server'
import { randomBytes } from 'node:crypto'
import { getSupabaseAdmin } from '@/lib/supabaseAdmin'
import { authenticatedStaff } from '../../../../lib/staffSession'
import { privateHeaders, notFound,privateCreationEnabled } from '../../../../lib/privateTournament'
export const dynamic='force-dynamic'
export const fetchCache='force-no-store'
export async function GET(req:NextRequest){
  if(!(await authenticatedStaff(req)))return NextResponse.json({error:'Accedi come Staff'},{status:401,headers:privateHeaders})
  const id=req.nextUrl.searchParams.get('id')
  if(!id)return notFound()
  const {data,error}=await getSupabaseAdmin(true).from('tournament_private_links').select('token,enabled').eq('tournament_id',id).maybeSingle()
  if(error)return NextResponse.json({error:'Lettura link non riuscita'},{status:500,headers:privateHeaders})
  return data?NextResponse.json(data,{headers:privateHeaders}):notFound()
}
export async function PATCH(req:NextRequest){
  if(!(await authenticatedStaff(req)))return NextResponse.json({error:'Accedi come Staff'},{status:401,headers:privateHeaders})
  if(!privateCreationEnabled())return NextResponse.json({error:'Disponibile dopo la pubblicazione'},{status:409,headers:privateHeaders})
  const b=await req.json().catch(()=>null)
  if(!b?.id||!['rotate','disable','enable'].includes(b.action))return NextResponse.json({error:'Operazione non valida'},{status:400,headers:privateHeaders})
  const update=b.action==='rotate'?{token:randomBytes(32).toString('hex'),enabled:true}:{enabled:b.action==='enable'}
  const {data,error}=await getSupabaseAdmin(true).from('tournament_private_links').update(update).eq('tournament_id',b.id).select('token,enabled').maybeSingle()
  if(error)return NextResponse.json({error:'Aggiornamento non riuscito'},{status:500,headers:privateHeaders})
  return data?NextResponse.json(data,{headers:privateHeaders}):notFound()
}
