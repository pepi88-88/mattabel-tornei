import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabaseAdmin'
import { isSuperAdmin } from '../../../lib/superadmin-session'
export const dynamic='force-dynamic'
export const revalidate=0
export const fetchCache='force-no-store'
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store','CDN-Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow'}})
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)
const reasons=['late','absent','other','note']
const dateOk=(v:string)=>!v||(/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v)
async function allRows(query:(from:number,to:number)=>PromiseLike<{data:any[]|null;error:unknown}>){
 const rows:any[]=[]
 for(let from=0;;from+=500){
  const {data,error}=await query(from,from+499)
  if(error)throw error
  rows.push(...(data||[]))
  if(!data||data.length<500)return rows
 }
}
export async function GET(req:NextRequest){
 if(!isSuperAdmin())return reply({error:'Accesso riservato al Super Admin'},403)
 const id=req.nextUrl.searchParams.get('player_id')
 const db=getSupabaseAdmin(true)
 try{
  if(id){
   if(!uuid(id))return reply({error:'Atleta non valido'},400)
   const entries=await allRows((a,b)=>db.from('athlete_registry_entries').select('*').eq('player_id',id).order('created_at',{ascending:false}).order('id').range(a,b))
   return reply({ok:true,entries})
  }
  const [players,entries]=await Promise.all([
   allRows((a,b)=>db.from('players').select('id,first_name,last_name,gender').eq('is_placeholder',false).order('id').range(a,b)),
   allRows((a,b)=>db.from('athlete_registry_entries').select('id,player_id,player_name,reason,reset_at,voided_at').order('created_at',{ascending:false}).order('id').range(a,b))
  ])
  const map=new Map<string,{id:string;name:string;gender:string|null;active:number;total:number;history:number;archived:boolean}>()
  for(const p of players)map.set(p.id,{id:p.id,name:[p.last_name,p.first_name].filter(Boolean).join(' '),gender:p.gender,active:0,total:0,history:0,archived:false})
  for(const e of entries){
   if(!map.has(e.player_id))map.set(e.player_id,{id:e.player_id,name:e.player_name,gender:null,active:0,total:0,history:0,archived:true})
   const p=map.get(e.player_id)!
   p.history++
   if(e.voided_at||e.reason==='note')continue
   p.total++
   if(!e.reset_at)p.active++
  }
  return reply({ok:true,players:[...map.values()]})
 }catch{return reply({error:'Registro temporaneamente non disponibile'},503)}
}
export async function POST(req:NextRequest){
 if(!isSuperAdmin())return reply({error:'Accesso riservato al Super Admin'},403)
 if(req.headers.get('origin')!==req.nextUrl.origin)return reply({error:'Origine non valida'},403)
 if(process.env.VERCEL_ENV==='preview')return reply({error:'Preview: modifiche reali disabilitate'},409)
 const b=await req.json().catch(()=>null)
 if(!b||!uuid(b.player_id))return reply({error:'Atleta non valido'},400)
 const db=getSupabaseAdmin(true)
 const now=new Date().toISOString()
 try{
  if(b.action==='reset'){
   const {data,error}=await db.from('athlete_registry_entries').update({reset_at:now,updated_at:now}).eq('player_id',b.player_id).is('reset_at',null).is('voided_at',null).neq('reason','note').select('id')
   if(error)throw error
   return reply({ok:true,count:data?.length||0})
  }
  if(!['add','edit','void','delete'].includes(b.action)||!uuid(b.id))return reply({error:'Operazione non valida'},400)
  // Correct erroneous entries without changing registrations or other records.
  if(b.action==='delete'){
   if(b.confirm_delete!==true||typeof b.updated_at!=='string'||!Number.isFinite(Date.parse(b.updated_at)))return reply({error:'Conferma di eliminazione o versione della voce non valida'},400)
   const {data,error}=await db.from('athlete_registry_entries').delete().eq('id',b.id).eq('player_id',b.player_id).eq('updated_at',b.updated_at).select('id')
   if(error)throw error
   if(data?.length!==1)return reply({error:'Voce non disponibile o modificata. Ricarica lo storico.'},409)
   return reply({ok:true})
  }
  const note=typeof b.note==='string'?b.note.trim():''
  const name=typeof b.tournament_name==='string'?b.tournament_name.trim():''
  const date=typeof b.event_date==='string'?b.event_date:''
  if(b.action!=='void'&&(!reasons.includes(b.reason)||note.length>1000||(['other','note'].includes(b.reason)&&!note)||name.length>180||!dateOk(date)))return reply({error:'Motivazione, nota o data non valida'},400)
  const cleanedNote=['other','note'].includes(b.reason)?note:null
  if(b.action==='add'){
   const {data:p,error:pe}=await db.from('players').select('id,first_name,last_name').eq('id',b.player_id).eq('is_placeholder',false).maybeSingle()
   if(pe)throw pe
   if(!p)return reply({error:'Atleta non presente in rubrica'},404)
   const payload={id:b.id,player_id:p.id,player_name:[p.last_name,p.first_name].filter(Boolean).join(' '),reason:b.reason,note:cleanedNote,tournament_name:name||null,event_date:date||null,source:'manual'}
   const {error}=await db.from('athlete_registry_entries').insert(payload)
   if(error){
    if(error.code==='23505'){
     const {data:existing,error:readError}=await db.from('athlete_registry_entries').select('id,player_id,reason,note,tournament_name,event_date,source').eq('id',b.id).maybeSingle()
     if(readError)throw readError
     if(existing&&existing.player_id===p.id&&existing.source==='manual'&&existing.reason===b.reason&&existing.note===cleanedNote&&existing.tournament_name===(name||null)&&existing.event_date===(date||null))return reply({ok:true})
     return reply({error:'Richiesta già utilizzata. Ricarica il registro.'},409)
    }
    throw error
   }
   return reply({ok:true})
  }
  const {data:entry,error:readError}=await db.from('athlete_registry_entries').select('id,player_id,source,updated_at,voided_at').eq('id',b.id).eq('player_id',b.player_id).maybeSingle()
  if(readError)throw readError
  if(!entry||entry.voided_at)return reply({error:'Segnalazione non disponibile'},404)
  if(typeof b.updated_at!=='string'||entry.updated_at!==b.updated_at)return reply({error:'Segnalazione modificata. Ricarica lo storico.'},409)
  const changes=b.action==='void'?{voided_at:now,updated_at:now}:{reason:b.reason,note:cleanedNote,updated_at:now,...(entry.source==='manual'?{tournament_name:name||null,event_date:date||null}:{})}
  const {data,error}=await db.from('athlete_registry_entries').update(changes).eq('id',entry.id).eq('player_id',b.player_id).eq('updated_at',entry.updated_at).is('voided_at',null).select('id')
  if(error)throw error
  if(!data?.length)return reply({error:'Segnalazione modificata. Ricarica lo storico.'},409)
  return reply({ok:true})
 }catch{return reply({error:'Operazione non verificata. Ricarica il registro o riprova.'},503)}
}
