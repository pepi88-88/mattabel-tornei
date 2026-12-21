'use client'
import * as React from 'react'
import { REGISTRY_REASONS,type RegistryMember } from '../lib/athleteRegistry'
export type RemovalTarget={id:string;tournamentId:string;tournamentName:string;label:string;members:RegistryMember[]}
type Reason='normal'|'late'|'absent'|'other'
type Payload={registration_id:string;tournament_id:string;request_id:string;expected_players:string[];responsible:string[];reason:Exclude<Reason,'normal'>|null;note:string}
const choices:{id:Reason;title:string;description:string;mark:string}[]=[
 {id:'normal',title:'Ritiro con preavviso',description:'Nessuna segnalazione',mark:'✓'},
 {id:'late',title:REGISTRY_REASONS.late,description:'Segnalazione agli atleti selezionati',mark:'◷'},
 {id:'absent',title:REGISTRY_REASONS.absent,description:'Segnalazione agli atleti selezionati',mark:'!'},
 {id:'other',title:'Altro',description:'Specifica la motivazione',mark:'✎'}
]
export default function RegistrationRemovalDialog({target,onClose,onRemoved}:{target:RemovalTarget;onClose:()=>void;onRemoved:()=>Promise<void>}){
 const ref=React.useRef<HTMLDialogElement>(null)
 const [reason,setReason]=React.useState<Reason>('normal')
 const [ids,setIds]=React.useState<string[]>([])
 const [note,setNote]=React.useState('')
 const [busy,setBusy]=React.useState(false)
 const [error,setError]=React.useState('')
 const [attempt,setAttempt]=React.useState<Payload|null>(null)
 const [retryable,setRetryable]=React.useState(false)
 const lock=React.useRef(false)
 React.useEffect(()=>{const el=ref.current;if(el&&!el.open)el.showModal();return()=>{if(el?.open)el.close()}},[])
 const toggle=(id:string)=>setIds(prev=>prev.includes(id)?prev.filter(x=>x!==id):[...prev,id])
 const canRecord=reason!=='normal'&&ids.length>0&&(reason!=='other'||!!note.trim())
 async function submit(record:boolean,retry?:Payload){
  if(lock.current||(!retry&&record&&!canRecord))return
  const payload:Payload=retry||{registration_id:target.id,tournament_id:target.tournamentId,request_id:crypto.randomUUID(),expected_players:target.members.map(m=>m.id),responsible:record?ids:[],reason:record?reason as Exclude<Reason,'normal'>:null,note:record&&reason==='other'?note.trim():''}
  lock.current=true;setBusy(true);setError('');setAttempt(payload);setRetryable(false)
  try{
   const res=await fetch('/api/athlete-registry/remove',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)})
   const j=await res.json().catch(()=>null)
   if(!res.ok||j?.ok!==true){
    setRetryable(res.status>=500||!j)
    setError(j?.error||'Rimozione non verificata. Riprova con la stessa richiesta.')
    return
   }
   await onRemoved()
  }catch{setRetryable(true);setError('Connessione interrotta. Riprova con la stessa richiesta.')}
  finally{lock.current=false;setBusy(false)}
 }
 return <dialog ref={ref} className="mt-registry-dialog" aria-labelledby="mt-removal-title" onCancel={e=>{e.preventDefault();if(!busy)onClose()}}>
  <div className="mt-registry-dialog-shell">
   <header className="mt-registry-dialog-header">
    <span className="mt-registry-remove-symbol" aria-hidden="true">−</span>
    <div><h2 id="mt-removal-title">Rimuovi {target.members.length>2?'squadra':'coppia'}</h2><p>{target.tournamentName}</p></div>
    <button type="button" className="mt-registry-close" aria-label="Chiudi" disabled={busy} onClick={onClose}>×</button>
   </header>
   <div className="mt-registry-dialog-body">
    <div className="mt-registry-team-name">{target.label}</div>
    <h3 className="mt-registry-eyebrow">Motivo della rimozione</h3>
    <div className="mt-registry-reasons">
     {choices.map(c=><React.Fragment key={c.id}>
      <button type="button" disabled={busy||!!attempt} aria-pressed={reason===c.id} data-reason={c.id} className="mt-registry-reason" onClick={()=>setReason(c.id)}>
       <span className="mt-registry-reason-icon" aria-hidden="true">{c.mark}</span><span className="mt-registry-reason-label"><strong>{c.title}</strong><small>{c.description}</small></span><span className="mt-registry-radio" aria-hidden="true">{reason===c.id?'●':'○'}</span>
      </button>
      {c.id==='other'&&reason==='other'&&<label className="mt-registry-note-label">Motivazione / nota<textarea rows={3} maxLength={1000} value={note} disabled={busy||!!attempt} placeholder="Scrivi la motivazione..." onChange={e=>setNote(e.target.value)}/><small>{note.length}/1000</small></label>}
     </React.Fragment>)}
    </div>
    {reason!=='normal'&&<section className="mt-registry-responsible">
     <h3 className="mt-registry-eyebrow">Atleti responsabili</h3>
     <div className="mt-registry-member-grid">{target.members.map(m=><button type="button" key={m.id} disabled={busy||!!attempt} aria-pressed={ids.includes(m.id)} className="mt-registry-member" onClick={()=>toggle(m.id)}>
      <span className="mt-registry-initials">{m.name.split(/\s+/).slice(0,2).map(s=>s[0]).join('').toUpperCase()}</span><strong>{m.name}</strong><span aria-hidden="true">{ids.includes(m.id)?'✓':'○'}</span>
     </button>)}</div>
     {target.members.length>1&&<button type="button" className="mt-registry-secondary" disabled={busy||!!attempt} onClick={()=>setIds(target.members.map(m=>m.id))}>Seleziona {target.members.length===2?'entrambi':'tutti'}</button>}
     <small>{ids.length} {ids.length===1?'atleta selezionato':'atleti selezionati'}. Nessuna selezione automatica.</small>
    </section>}
    {error&&<p role="alert" className="mt-registry-error">{error}</p>}
   </div>
   <footer className="mt-registry-dialog-footer">
    {attempt?<><button type="button" className="mt-registry-secondary" disabled={busy} onClick={onClose}>Chiudi</button>{retryable&&<button type="button" className="mt-registry-primary" disabled={busy} onClick={()=>void submit(false,attempt)}>Riprova</button>}{busy&&<span role="status">Salvataggio…</span>}</>:<>
     <button type="button" className="mt-registry-secondary" disabled={busy} onClick={()=>void submit(false)}>Rimuovi soltanto</button>
     <button type="button" className="mt-registry-primary" disabled={busy||!canRecord} onClick={()=>void submit(true)}>Rimuovi e registra</button>
    </>}
   </footer>
  </div>
 </dialog>
}
