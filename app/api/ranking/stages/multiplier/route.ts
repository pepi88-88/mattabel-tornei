import { NextRequest, NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/auth'
import { getSupabaseAdmin } from '@/lib/supabaseAdmin'

export const dynamic='force-dynamic'
export async function PATCH(req:NextRequest){
  try{
    requireAdmin(req)
    const b=await req.json().catch(()=>null)
    const id=String(b?.stage_id||'')
    const multiplier=b?.multiplier
    const expected=b?.expected_multiplier
    if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
      ||typeof multiplier!=='number'||!Number.isFinite(multiplier)||multiplier<=0||multiplier>9999.99
      ||Math.abs(multiplier*100-Math.round(multiplier*100))>1e-7
      ||typeof expected!=='number'||!Number.isFinite(expected)){
      return NextResponse.json({error:'Inserisci un coefficiente positivo con massimo due decimali.'},{status:400})
    }
    const {data,error}=await getSupabaseAdmin().rpc('mattabel_update_stage_multiplier',{
      p_stage_id:id,p_multiplier:multiplier,p_expected_multiplier:expected
    })
    if(error){
      if(error.code==='40001')return NextResponse.json({error:'La tappa è cambiata. Aggiorna la classifica e riprova.'},{status:409})
      console.error('Modifica coefficiente',error.code,error.message)
      return NextResponse.json({error:'Impossibile modificare il coefficiente. Nessun risultato è stato modificato.'},{status:500})
    }
    return NextResponse.json({ok:true,...data})
  }catch(e){
    if(e instanceof Response)return e
    return NextResponse.json({error:'Impossibile modificare il coefficiente.'},{status:500})
  }
}
