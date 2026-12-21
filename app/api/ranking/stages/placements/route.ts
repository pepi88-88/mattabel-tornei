import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabaseAdmin'
import { authenticatedStaff } from '../../../../../lib/staffSession'

export const dynamic='force-dynamic'
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const position=(v:unknown)=>v===null||(typeof v==='number'&&Number.isInteger(v)&&v>0)
export async function PUT(req:NextRequest){
 try{
  if(!await authenticatedStaff(req))return NextResponse.json({ok:false,error:'Sessione staff non valida.'},{status:401})
  const b=await req.json().catch(()=>null)
  if(!Array.isArray(b?.changes))return NextResponse.json({ok:false,error:'Aggiorna la pagina: il vecchio salvataggio non è più supportato. Nessun risultato modificato.'},{status:409})
  const changes=b.changes
  if(!uuid.test(String(b.stage_id||''))||changes.length<1||changes.length>1000||
    changes.some((c:any)=>!c||!uuid.test(String(c.player_id||''))||!position(c.position)||!position(c.previous_position))||
    new Set(changes.map((c:any)=>c.player_id)).size!==changes.length)
   return NextResponse.json({ok:false,error:'Piazzamenti non validi.'},{status:400})
  const {data,error}=await getSupabaseAdmin(true).rpc('mattabel_save_rank_placements',{p_stage_id:b.stage_id,p_changes:changes})
  if(error){
    if(error.code==='40001')return NextResponse.json({ok:false,error:'Un piazzamento è cambiato sul server. Nessun dato sovrascritto; rileggi dal server.'},{status:409})
    console.error('Ranking placement save',error.code,error.message)
    return NextResponse.json({ok:false,error:'Salvataggio non riuscito. Nessun piazzamento della richiesta è stato modificato.'},{status:error.code==='22023'?400:500})
  }
  return NextResponse.json({ok:true,...data})
 }catch(e){return NextResponse.json({ok:false,error:'Salvataggio non verificato. Riprova.'},{status:500})}
}
