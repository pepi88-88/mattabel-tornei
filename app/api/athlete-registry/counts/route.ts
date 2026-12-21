import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabaseAdmin'
import { authenticatedStaff } from '../../../../lib/staffSession'
export const dynamic='force-dynamic'
export const revalidate=0
export const fetchCache='force-no-store'
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store','CDN-Cache-Control':'no-store'}})
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export async function GET(req:NextRequest){
 if(!await authenticatedStaff(req))return reply({error:'Non autorizzato'},401)
 const id=req.nextUrl.searchParams.get('tournament_id')||''
 if(!uuid.test(id))return reply({error:'Tappa non valida'},400)
 try{
  const {data,error}=await getSupabaseAdmin(true).rpc('mattabel_registry_counts',{p_tournament_id:id})
  if(error)throw error
  return reply({ok:true,counts:data||{}})
 }catch{return reply({error:'Contatori temporaneamente non disponibili'},503)}
}
