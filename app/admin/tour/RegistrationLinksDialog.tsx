'use client'
import {useEffect,useRef,useState} from 'react'
import {normalizeRegistrationUrl} from '../../../lib/registrationLinks'

type Stage={id:string;name:string;event_date?:string|null;registration_url?:string|null}
type Row=Stage&{value:string;original:string|null}
export default function RegistrationLinksDialog({tourId,tourName,stages,onClose,onSaved}:{tourId:string;tourName:string;stages:Stage[];onClose:()=>void;onSaved:()=>void|Promise<unknown>}){
 const ref=useRef<HTMLDialogElement>(null)
 const [rows,setRows]=useState<Row[]>(()=>stages.map(s=>({...s,original:s.registration_url??null,value:s.registration_url??''})))
 const [saving,setSaving]=useState(false)
 const [message,setMessage]=useState('')
 const [errors,setErrors]=useState<Record<string,string>>({})
 const busyRef=useRef(false)
 useEffect(()=>{const dialog=ref.current;if(dialog&&!dialog.open)dialog.showModal();return()=>{if(dialog?.open)dialog.close()}},[])
 const dirty=rows.some(r=>r.value.trim()!==(r.original??''))
 function close(){
  if(busyRef.current)return
  if(dirty&&!window.confirm('Chiudere senza salvare le modifiche ai link?'))return
  onClose()
 }
 function change(id:string,value:string){
  setRows(old=>old.map(r=>r.id===id?{...r,value}:r))
  setErrors(old=>{const next={...old};delete next[id];return next})
  setMessage('')
 }
 async function save(){
  if(busyRef.current||!dirty)return
  const invalid:Record<string,string>={}
  const changes:{id:string;value:string|null;original:string|null}[]=[]
  for(const row of rows){
   try{const value=normalizeRegistrationUrl(row.value);if(value!==row.original)changes.push({id:row.id,value,original:row.original})}
   catch(e){invalid[row.id]=e instanceof Error?e.message:'Link non valido.'}
  }
  setErrors(invalid)
  if(Object.keys(invalid).length){setMessage('Correggi i link evidenziati prima di salvare.');return}
  if(!changes.length){onClose();return}
  busyRef.current=true;setSaving(true);setMessage('')
  const saved:Record<string,string|null>={}
  const failed:Record<string,string>={}
  try{
   for(const row of changes){
    try{
     const res=await fetch('/api/tournaments/registration-links',{method:'PATCH',headers:{'Content-Type':'application/json','x-role':'admin'},body:JSON.stringify({id:row.id,tour_id:tourId,registration_url:row.value,expected:row.original}),signal:AbortSignal.timeout(15000)})
     const data=await res.json().catch(()=>null)
     if(!res.ok)throw new Error(data?.error||'Salvataggio non riuscito.')
     saved[row.id]=data.item.registration_url??null
    }catch(e){failed[row.id]=e instanceof Error?e.message:'Connessione non disponibile.'}
   }
   setRows(old=>old.map(r=>Object.prototype.hasOwnProperty.call(saved,r.id)?{...r,original:saved[r.id],value:saved[r.id]??''}:r))
   setErrors(failed)
   if(Object.keys(saved).length){try{await onSaved()}catch{}}
   if(Object.keys(failed).length)setMessage('Alcuni link non sono stati salvati. Verifica gli avvisi e riprova.')
   else onClose()
  }finally{busyRef.current=false;setSaving(false)}
 }
 return <dialog ref={ref} className="mt-registration-links-dialog" onCancel={e=>{e.preventDefault();close()}} aria-labelledby="registration-links-title">
  <form className="mt-registration-links-form" onSubmit={e=>{e.preventDefault();void save()}}>
   <header className="mt-registration-links-header">
    <div className="min-w-0"><h2 id="registration-links-title" className="text-lg font-semibold">Gestione link iscrizioni</h2><p className="text-xs opacity-70 break-words">{tourName} · Tappe aperte</p></div>
    <button className="btn" type="button" onClick={close} disabled={saving} aria-label="Chiudi gestione link">×</button>
   </header>
   <div className="mt-registration-links-body">
    <p className="text-sm opacity-80">Incolla il link di compilazione Google Forms. Lascia vuoto per non mostrare il pulsante Iscriviti.</p>
    {!rows.length&&<p className="text-sm opacity-70">Nessuna tappa aperta per questo tour.</p>}
    {rows.map(r=><div key={r.id} className="mt-registration-links-row">
     <label htmlFor={'registration-url-'+r.id} className="font-medium text-sm break-words">{r.name}</label>
     <span className="text-xs opacity-70">{r.event_date??'Data da definire'} · {r.original?'Link presente':'Nessun link'}</span>
     <div className="mt-registration-links-input">
      <input id={'registration-url-'+r.id} className="input" type="text" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={2048} placeholder="https://forms.gle/…" value={r.value} disabled={saving} onChange={e=>change(r.id,e.target.value)} aria-invalid={!!errors[r.id]} aria-describedby={errors[r.id]?'registration-error-'+r.id:undefined}/>
      <button className="btn" type="button" disabled={saving||!r.value} onClick={()=>change(r.id,'')} aria-label={'Rimuovi link '+r.name}>Rimuovi</button>
     </div>
     {errors[r.id]&&<p id={'registration-error-'+r.id} className="text-xs text-red-400" role="alert">{errors[r.id]}</p>}
    </div>)}
   </div>
   <footer className="mt-registration-links-footer">
    {message&&<p className="text-sm text-red-400" role="alert">{message}</p>}
    <div className="flex flex-wrap justify-end gap-2"><button className="btn" type="button" disabled={saving} onClick={close}>Annulla</button><button type="submit" className="mt-registration-primary" disabled={saving||!dirty}>{saving?'Salvataggio…':'Salva collegamenti'}</button></div>
   </footer>
  </form>
 </dialog>
}
