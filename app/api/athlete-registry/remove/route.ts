import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabaseAdmin'
import { authenticatedStaff } from '../../../../lib/staffSession'
export const dynamic='force-dynamic'
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}})
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)
const validIds=(v:unknown):v is string[]=>Array.isArray(v)&&v.length<=4&&v.every(uuid)&&new Set(v).size===v.length
export async function POST(req:NextRequest){
 if(!await authenticatedStaff(req))return reply({error:'Non autorizzato'},401)
 if(req.headers.get('origin')!==req.nextUrl.origin)return reply({error:'Origine non valida'},403)
 if(process.env.VERCEL_ENV==='preview')return reply({error:'Preview: nessuna iscrizione reale viene modificata.'},409)
 const b=await req.json().catch(()=>null)
 if(!b||!uuid(b.registration_id)||!uuid(b.tournament_id)||!uuid(b.request_id)||!validIds(b.expected_players)||!validIds(b.responsible))return reply({error:'Dati della squadra non validi'},400)
 const note=typeof b.note==='string'?b.note.trim():''
 if(b.reason!==null&&!['late','absent','other'].includes(b.reason))return reply({error:'Motivazione non valida'},400)
 if(b.reason===null?(b.responsible.length!==0||!!note):(!b.responsible.length||b.responsible.some((id:string)=>!b.expected_players.includes(id))||note.length>1000||(b.reason==='other'?!note:!!note)))return reply({error:'Seleziona gli atleti e una motivazione valida'},400)
 try{
  const {data,error}=await getSupabaseAdmin(true).rpc('mattabel_remove_registration_with_registry',{p_registration_id:b.registration_id,p_tournament_id:b.tournament_id,p_request_id:b.request_id,p_expected_players:b.expected_players,p_responsible:b.responsible,p_reason:b.reason,p_note:note||null})
  if(error){
   if(error.code==='40001')return reply({error:error.message.includes('match records')?'La squadra ha partite registrate. Gestisci il ritiro dai risultati: nessun dato è stato cancellato.':'La squadra o la tappa è cambiata. Ricarica le iscrizioni prima di riprovare.'},409)
   if(error.code==='22023')return reply({error:'Dati non validi. Nessuna iscrizione rimossa.'},400)
   return reply({error:'Rimozione non verificata. Riprova con la stessa richiesta.'},503)
  }
  return reply(data)
 }catch{return reply({error:'Connessione interrotta. Riprova con la stessa richiesta.'},503)}
}
