'use client'
import * as React from 'react'
import useSWR from 'swr'
import { matchesPlayerSearch } from '../../../lib/playerSearch'
import { REGISTRY_REASONS,REGISTRY_REASON_IDS,registryCounterClass,type RegistryEntry,type RegistryPlayer,type RegistryReason } from '../../../lib/athleteRegistry'
const endpoint='/api/athlete-registry'
const get=async(url:string)=>{
 const r=await fetch(url,{cache:'no-store'})
 const j=await r.json().catch(()=>null)
 if(!r.ok||j?.ok!==true)throw Error(j?.error||'Lettura del registro non riuscita')
 return j
}

const date=(v:string|null|undefined)=>v?new Date(v.length===10?v+'T12:00:00':v).toLocaleDateString('it-IT',{timeZone:'Europe/Rome'}):'—'
type Form={id:string;reason:RegistryReason;note:string;tournament_name:string;event_date:string;entry?:RegistryEntry}
export default function AthleteRegistry(){
 const {data,error,mutate}=useSWR(endpoint,get,{revalidateOnFocus:true})
 const players:RegistryPlayer[]=data?.players||[]
 const [query,setQuery]=React.useState('')
 const [filter,setFilter]=React.useState('all')
 const [sort,setSort]=React.useState('active')
 const [selected,setSelected]=React.useState<string|null>(null)
 const [form,setForm]=React.useState<Form|null>(null)
 const [busy,setBusy]=React.useState(false)
 const [message,setMessage]=React.useState('')
 const [failure,setFailure]=React.useState('')
 const lock=React.useRef(false)
 const {data:detail,error:detailError,mutate:refreshDetail}=useSWR(selected?endpoint+'?player_id='+encodeURIComponent(selected):null,get,{revalidateOnFocus:true})
 const athlete=players.find(p=>p.id===selected)
 const entries:RegistryEntry[]=detail?.entries||[]
 const shown=React.useMemo(()=>players.filter(p=>matchesPlayerSearch(p.name,query)&&(filter==='all'||filter==='active'&&p.active>0||filter==='history'&&p.history>0||filter==='archived'&&p.archived)).sort((a,b)=>(sort==='active'?b.active-a.active:0)||a.name.localeCompare(b.name,'it')),[players,query,filter,sort])
 const activeCount=players.reduce((sum,p)=>sum+p.active,0)
 const open=(p:RegistryPlayer)=>{setSelected(p.id);setForm(null);setFailure('');setMessage('')}
 const newEntry=()=>setForm({id:crypto.randomUUID(),reason:'late',note:'',tournament_name:'',event_date:''})
 const edit=(e:RegistryEntry)=>setForm({id:e.id,reason:e.reason,note:e.note||'',tournament_name:e.tournament_name||'',event_date:e.event_date||'',entry:e})
 async function act(payload:Record<string,unknown>,success:string){
  if(!selected||lock.current)return
  lock.current=true;setBusy(true);setFailure('');setMessage('')
  try{
   const res=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...payload,player_id:selected})})
   const j=await res.json().catch(()=>null)
   if(!res.ok||j?.ok!==true)throw Error(j?.error||'Salvataggio non verificato')
   setForm(null)
   await Promise.all([mutate(),refreshDetail()])
   setMessage(success)
  }catch(e){setFailure(e instanceof Error?e.message:'Operazione non riuscita')}
  finally{lock.current=false;setBusy(false)}
 }
 const deleteEntry=(e:RegistryEntry)=>{
  if(!athlete||busy||lock.current)return
  if(!window.confirm('Eliminare definitivamente la voce «'+REGISTRY_REASONS[e.reason]+'» di '+athlete.name+'? Verrà rimossa anche dallo storico.'))return
  if(!window.confirm('Ultima conferma: questa operazione non è reversibile. Eliminare soltanto questa voce?'))return
  void act({action:'delete',id:e.id,updated_at:e.updated_at,confirm_delete:true},'Voce eliminata definitivamente. Contatore e storico aggiornati.')
 }
 const saveForm=(e:React.FormEvent)=>{e.preventDefault();if(!form)return;void act({action:form.entry?'edit':'add',id:form.id,reason:form.reason,note:form.note,tournament_name:form.tournament_name,event_date:form.event_date,updated_at:form.entry?.updated_at},'Registro aggiornato.')}
 return <div className="mt-registry-page">
  <div className="mt-registry-page-heading"><div><p className="mt-registry-eyebrow">Super Admin · Area riservata</p><h1>Registro atleti</h1><p>Segnalazioni, annotazioni e storico.</p></div><a className="mt-registry-secondary" href="/admin/notifiche">Torna alle notifiche</a></div>
  <div className="mt-registry-stats"><div><small>Atleti in rubrica</small><strong>{data?players.filter(p=>!p.archived).length:'—'}</strong></div><div><small>Atleti segnalati</small><strong>{data?players.filter(p=>p.active>0).length:'—'}</strong></div><div><small>Segnalazioni attive</small><strong>{data?activeCount:'—'}</strong></div></div>
  <div className="mt-registry-legend"><span>Contatori:</span><span className={registryCounterClass(1)}>1</span><span className={registryCounterClass(2)}>2</span><span className={registryCounterClass(3)}>3+</span><small>Nessun blocco automatico · Solo uso interno</small></div>
  {error&&<p className="mt-registry-error" role="alert">{error.message}<button className="mt-registry-secondary" onClick={()=>void mutate()}>Riprova</button></p>}
  <div className="mt-registry-layout">
   <section className="mt-registry-panel">
    <div className="mt-registry-filter"><label>Cerca atleta<input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Nome o cognome…" /></label><div><label>Filtro<select value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">Tutti</option><option value="active">Segnalazioni attive</option><option value="history">Con storico</option><option value="archived">Non più in rubrica</option></select></label><label>Ordina<select value={sort} onChange={e=>setSort(e.target.value)}><option value="active">Per segnalazioni</option><option value="name">Alfabetico</option></select></label></div></div>
    <div className="mt-registry-list-heading">{data?shown.length+' atleti':'Caricamento…'}</div>
    <div className="mt-registry-player-list">{shown.map(p=><button className="mt-registry-player-row" key={p.id} disabled={busy} aria-pressed={p.id===selected} onClick={()=>open(p)}><span className="mt-registry-initials">{p.name.split(/\s+/).slice(0,2).map(s=>s[0]).join('').toUpperCase()}</span><span className="mt-registry-player-name"><strong>{p.name}</strong><small>{p.archived?'Non più in rubrica':p.history?p.history+' voci nello storico':'Nessuna segnalazione'}</small></span>{p.active>0&&<span className={registryCounterClass(p.active)}>{p.active}</span>}<span aria-hidden="true">›</span></button>)}</div>
   </section>
   <section className="mt-registry-panel mt-registry-detail">
    {!athlete?<div className="mt-registry-empty"><strong>Seleziona un atleta</strong><p>Consulta lo storico o aggiungi una nota interna.</p></div>:<>
     <div className="mt-registry-detail-heading"><div><p className="mt-registry-eyebrow">Scheda atleta</p><h2>{athlete.name}</h2><p>{athlete.active} attive · {athlete.total} segnalazioni nello storico</p></div>{athlete.active>0&&<span className={registryCounterClass(athlete.active)}>{athlete.active}</span>}</div>
     <div className="mt-registry-detail-actions"><button className="mt-registry-primary" disabled={busy||athlete.archived} onClick={newEntry}>＋ Aggiungi voce</button><button className="mt-registry-secondary" disabled={busy||athlete.active===0} onClick={()=>{if(window.confirm('Azzerare il contatore di '+athlete.name+'? Le segnalazioni rimarranno nello storico.'))void act({action:'reset'},'Contatore azzerato. Storico conservato.')}}>Azzera contatore</button></div>
     {failure&&<p role="alert" className="mt-registry-error">{failure}</p>}{message&&<p role="status" className="mt-registry-success">{message}</p>}
     {form&&<form className="mt-registry-form" onSubmit={saveForm}><h3>{form.entry?'Modifica voce':'Nuova voce'}</h3>
      <label>Motivazione<select value={form.reason} disabled={busy} onChange={e=>setForm(f=>f?{...f,reason:e.target.value as RegistryReason}:f)}>{REGISTRY_REASON_IDS.map(r=><option key={r} value={r}>{REGISTRY_REASONS[r]}</option>)}</select></label>
      {(form.reason==='other'||form.reason==='note')&&<label>Nota<textarea rows={3} maxLength={1000} required disabled={busy} value={form.note} onChange={e=>setForm(f=>f?{...f,note:e.target.value}:f)}/></label>}
      {form.entry?.source!=='removal'&&<div className="mt-registry-form-row"><label>Torneo (facoltativo)<input maxLength={180} value={form.tournament_name} disabled={busy} onChange={e=>setForm(f=>f?{...f,tournament_name:e.target.value}:f)}/></label><label>Data evento<input type="date" disabled={busy} value={form.event_date} onChange={e=>setForm(f=>f?{...f,event_date:e.target.value}:f)}/></label></div>}
      <div className="mt-registry-detail-actions"><button type="button" className="mt-registry-secondary" disabled={busy} onClick={()=>setForm(null)}>Annulla</button><button type="submit" className="mt-registry-primary" disabled={busy||(['other','note'].includes(form.reason)&&!form.note.trim())}>{busy?'Salvataggio…':'Salva'}</button></div>
     </form>}
     <h3 className="mt-registry-history-title">Storico segnalazioni</h3>
     {detailError?<p role="alert" className="mt-registry-error">{detailError.message}<button className="mt-registry-secondary" onClick={()=>void refreshDetail()}>Riprova</button></p>:!detail?<p>Caricamento dello storico…</p>:!entries.length?<div className="mt-registry-empty">Nessuna voce nello storico.</div>:<div className="mt-registry-history">{entries.map(e=><article key={e.id} className="mt-registry-history-item"><div className="mt-registry-history-top"><strong>{REGISTRY_REASONS[e.reason]}</strong><span className="mt-registry-entry-status" data-status={e.voided_at?'void':e.reset_at?'reset':e.reason==='note'?'note':'active'}>{e.voided_at?'Annullata':e.reset_at?'Azzerata':e.reason==='note'?'Nota':'Attiva'}</span></div><p>{e.tournament_name||'Voce manuale'}{e.event_date?' · '+date(e.event_date):''}</p>{e.note&&<p className="mt-registry-note">{e.note}</p>}<small>Registrata il {date(e.created_at)}{e.reset_at?' · Azzerata il '+date(e.reset_at):''}{e.voided_at?' · Annullata il '+date(e.voided_at):''}</small><div className="mt-registry-detail-actions">{!e.voided_at&&<><button className="mt-registry-secondary" disabled={busy} onClick={()=>edit(e)}>Modifica</button><button className="mt-registry-secondary" disabled={busy} onClick={()=>{if(window.confirm('Annullare questa voce? Non conterà più, ma rimarrà nello storico.'))void act({action:'void',id:e.id,updated_at:e.updated_at},'Voce annullata.')}}>Annulla voce</button></>}<button type="button" className="mt-registry-secondary" style={{background:'#b91c1c',color:'#fff',borderColor:'#b91c1c'}} disabled={busy} onClick={()=>deleteEntry(e)}>Elimina definitivamente</button></div></article>)}</div>}
    </>}
   </section>
  </div>
 </div>
}
