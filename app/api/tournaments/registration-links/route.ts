import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabaseServer'
import { requireAdmin } from '@/lib/auth'
import { normalizeRegistrationUrl } from '../../../../lib/registrationLinks'

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// Middleware protects mutations; also apply the existing admin role check.
export async function PATCH(req:NextRequest){
 try{requireAdmin(req)}catch(e){if(e instanceof Response)return e;return NextResponse.json({error:'Accesso non autorizzato'},{status:401})}
 const body=await req.json().catch(()=>null)
 if(!body||typeof body.id!=='string'||!uuid.test(body.id)||typeof body.tour_id!=='string'||!uuid.test(body.tour_id)||!Object.prototype.hasOwnProperty.call(body,'registration_url')||!Object.prototype.hasOwnProperty.call(body,'expected')||(body.expected!==null&&typeof body.expected!=='string')){
  return NextResponse.json({error:'Dati della tappa non validi.'},{status:400})
 }
 let link:string|null
 try{link=normalizeRegistrationUrl(body.registration_url)}catch(e){return NextResponse.json({error:e instanceof Error?e.message:'Link non valido.'},{status:400})}
 const s=supabaseAdmin()
 // Write only this column, and only on the selected open tournament.
 let q=s.from('tournaments').update({registration_url:link}).eq('id',body.id).eq('tour_id',body.tour_id).eq('status','open').eq('is_private',false)
 q=body.expected===null?q.is('registration_url',null):q.eq('registration_url',body.expected)
 const {data,error}=await q.select('id,registration_url').maybeSingle()
 if(error){console.error('[registration-links]',error.code);return NextResponse.json({error:'Impossibile salvare il link su Supabase.'},{status:500})}
 if(!data){
  const current=await s.from('tournaments').select('id,status,registration_url').eq('id',body.id).eq('tour_id',body.tour_id).eq('is_private',false).maybeSingle()
  if(!current.error&&current.data?.status==='open'&&current.data.registration_url===link)return NextResponse.json({item:{id:body.id,registration_url:link}})
  return NextResponse.json({error:'La tappa o il link è cambiato. Chiudi la finestra, aggiorna e riprova.'},{status:409})
 }
 return NextResponse.json({item:data})
}
