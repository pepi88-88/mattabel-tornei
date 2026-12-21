export type RegistryReason='late'|'absent'|'other'|'note'
export type RegistryMember={id:string;name:string}
export type RegistryPlayer={id:string;name:string;gender:string|null;active:number;total:number;history:number;archived:boolean}
export type RegistryEntry={id:string;player_id:string;player_name:string;reason:RegistryReason;note:string|null;tournament_name:string|null;event_date:string|null;source:'manual'|'removal';created_at:string;updated_at:string;reset_at:string|null;voided_at:string|null}
export const REGISTRY_REASONS:Record<RegistryReason,string>={late:"Ritiro all'ultimo momento",absent:'Assenza senza preavviso',other:'Altro',note:'Nota interna (senza segnalazione)'}
export const REGISTRY_REASON_IDS=['late','absent','other','note'] as const
export const registryCounterClass=(n:number)=>'mt-registry-count '+(n>=3?'mt-registry-red':n===2?'mt-registry-orange':'mt-registry-yellow')
export function registrationMembers(reg:any):RegistryMember[]{
 const fmt=Number(reg?.team_format||2)
 const slots=[reg?.players?.a,reg?.partner_status==='paired'?reg?.players?.b:null,fmt>=3&&(!reg?.c_status||reg.c_status==='paired')?reg?.players?.c:null,fmt>=4&&(!reg?.d_status||reg.d_status==='paired')?reg?.players?.d:null]
 const seen=new Set<string>()
 return slots.filter(p=>p?.id&&!p.is_placeholder&&!seen.has(p.id)&&seen.add(p.id)).map(p=>({id:p.id,name:[p.last_name,p.first_name].filter(Boolean).join(' ').trim()}))
}
export function registrationSegments(reg:any,counts:Record<string,number>){
 const label=String(reg?.label||'')
 const members=registrationMembers(reg)
 if(!members.some(p=>Number(counts[p.id]||0)>0))return undefined
 const segments:Array<{text:string;count?:number}>=[]
 let cursor=0
 const start=reg.team_name?label.indexOf(' — ')+3:0
 for(const m of members){
  if(!m.name)continue
  const idx=label.indexOf(m.name,Math.max(start,cursor))
  if(idx<0)continue
  if(idx>cursor)segments.push({text:label.slice(cursor,idx)})
  segments.push({text:m.name,count:Number(counts[m.id]||0)})
  cursor=idx+m.name.length
 }
 if(cursor<label.length)segments.push({text:label.slice(cursor)})
 return segments.length?segments:undefined
}
