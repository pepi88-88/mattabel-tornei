'use client'
import useSWR from 'swr'
import { useEffect, useMemo, useState } from 'react'
import RegistrationLinksDialog from './RegistrationLinksDialog'
import { demoEvent,demoToken } from '../../../lib/privateTournamentDemo'

const fetcher = (u: string) =>
  fetch(u, { cache: 'no-store', headers: { 'x-role': 'admin' } }).then(async r => {if(!r.ok)throw new Error('Caricamento non riuscito');return r.json()})

export default function Page(){
  const { data: tours, mutate: refreshTours } = useSWR('/api/tours', fetcher)
  const [tourId, setTourId] = useState<string>('')
  const [showClosed,setShowClosed]=useState(false)
  const [linksOpen,setLinksOpen]=useState(false)
  const [privateDemo,setPrivateDemo]=useState<any|null>(null)
  const [privateLink,setPrivateLink]=useState<{id:string;name:string;token:string;enabled:boolean;demo?:boolean}|null>(null)
  const [busy,setBusy]=useState(false)
  const privateUrl=(token:string)=>window.location.origin+'/atleta/privato/'+token
  async function manageLink(tp:any){
    if(tp.demo){setPrivateLink({id:tp.id,name:tp.name,token:demoToken,enabled:true,demo:true});return}
    const res=await fetch('/api/tournaments/private-link?id='+encodeURIComponent(tp.id),{cache:'no-store'})
    const j=await res.json().catch(()=>({}))
    if(!res.ok)return alert(j.error||'Impossibile caricare il link privato')
    setPrivateLink({id:tp.id,name:tp.name,token:j.token,enabled:j.enabled})
  }
  async function changeLink(action:'rotate'|'enable'|'disable'){
    if(!privateLink||privateLink.demo||busy)return
    if(action==='rotate'&&!confirm('Rigenerare il link? Quello precedente non funzionerà più.'))return
    if(action==='disable'&&!confirm('Disattivare il link? I partecipanti non potranno più accedere.'))return
    setBusy(true)
    try{
      const r=await fetch('/api/tournaments/private-link',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:privateLink.id,action})})
      const j=await r.json();if(!r.ok)throw Error(j.error||'Errore aggiornamento')
      setPrivateLink({...privateLink,token:j.token,enabled:j.enabled})
    }catch(e:any){alert(e.message)}finally{setBusy(false)}
  }
  async function copyLink(){
    if(!privateLink?.enabled)return
    const url=privateUrl(privateLink.token)
    try{await navigator.clipboard.writeText(url);alert('Link copiato!')}catch{prompt('Copia il link riservato:',url)}
  }

  useEffect(()=>{
    const saved = localStorage.getItem('selectedTourId')
    if (!tourId && saved) setTourId(saved)
  }, [tourId])

  useEffect(()=>{
    if (tours?.items?.length && !tourId) {
      setTourId(tours.items[0].id)
      localStorage.setItem('selectedTourId', tours.items[0].id)
    }
  }, [tours, tourId])

  function pickTour(id:string){
    setTourId(id)
    localStorage.setItem('selectedTourId', id)
  }

const { data: taps, error:tapsError, isLoading:tapsLoading, mutate: refreshTaps } = useSWR(
  tourId ? `/api/tournaments?tour_id=${tourId}&include_closed=1` : null,
  fetcher
)


  // Ordina le tappe: APERTE → CHIUSE → ARCHIVIATE
  const tapSorted = useMemo(() => {
    const arr = [...(taps?.items ?? []),...(privateDemo?.tour_id===tourId?[privateDemo]:[])]
    const rank = (t: any) => {
      if (t?.archived) return 2
      const s = String(t?.status || '').toLowerCase()
      return s === 'closed' ? 1 : 0
    }
    arr.sort((a: any, b: any) => {
      const ra = rank(a), rb = rank(b)
      if (ra !== rb) return ra - rb
      const da = a?.event_date ? new Date(a.event_date).getTime() : Number.MAX_SAFE_INTEGER
      const db = b?.event_date ? new Date(b.event_date).getTime() : Number.MAX_SAFE_INTEGER
      if (da !== db) return da - db
      return String(a?.name || '').localeCompare(String(b?.name || ''))
    })
    return arr
  }, [taps?.items,privateDemo,tourId])
  const openTaps=tapSorted.filter((t:any)=>t.status!=='closed'&&!t.archived)
  const shownTaps=showClosed?tapSorted:openTaps
  const hiddenCount=tapSorted.length-openTaps.length

  // --- form CREAZIONE TOUR ---
  const [tName,  setTName]  = useState('2025/2026')
  const [tStart, setTStart] = useState<number | ''>(2025)
  const [tEnd,   setTEnd]   = useState<number | ''>(2026)

  // >>> UNICA createTour (usa name, non title)
  async function createTour(){
    const payload = {
      name: (tName || '').trim(),                              // <-- campo corretto
      season_start: tStart === '' ? null : Number(tStart),
      season_end:   tEnd   === '' ? null : Number(tEnd),
    }
    if (!payload.name) { alert('Inserisci il nome del tour'); return }

    const res = await fetch('/api/tours', {
      method:'POST',
      headers:{
        'Content-Type':'application/json',
        'x-role':'admin',
      },
      body: JSON.stringify(payload),
    })
    const j = await res.json().catch(()=>({}))
    if (!res.ok) { alert(j?.error || 'Errore creazione tour'); return }

    // opzionale: lasciamo gli anni come sono per creare più tour di fila
    setTName('')
    refreshTours()
  }

  async function deleteTour(id:string){
    const key = prompt('Password cancellazione TOUR:')
    if(!key) return
    const res = await fetch(`/api/tours?id=${encodeURIComponent(id)}`, {
      method:'DELETE',
      headers:{
        'x-role':'admin',
        'x-admin-delete-key': key,   // <-- DEVE combaciare con la route API
      }
    })
    const js = await res.json().catch(()=>({}))
    if (!res.ok) { alert(js?.error || 'Password errata o errore.'); return }
    if (id===tourId) localStorage.removeItem('selectedTourId')
    refreshTours(); refreshTaps()
  }

  // --- form CREAZIONE TAPPA ---
  const [name, setName] = useState('Nuova tappa')
  const [date, setDate] = useState<string>('')
  const [mult, setMult] = useState<number>(1)
  const [max,  setMax]  = useState<number | ''>('')

  async function createTappa(isPrivate=false){
    if (!tourId) return alert('Seleziona prima un Tour')
    if(!name.trim())return alert('Inserisci il nome della tappa')
    if(busy)return
    setBusy(true)
    try{
    const res = await fetch('/api/tournaments', {
      method:'POST',
      headers:{
        'Content-Type':'application/json',
        'x-role':'admin',
      },
      body: JSON.stringify({
        tour_id: tourId,
        name,
        event_date: date || null,
        multiplier: isPrivate?1:mult,
        is_private:isPrivate,
        max_teams:  max === '' ? null : Number(max),
      })
    })
    const j = await res.json().catch(()=>({}))
    if(isPrivate&&j.preview_demo){
      const demo={...demoEvent,tour_id:tourId,name:name.trim()+' · DEMO',event_date:date||demoEvent.event_date,max_teams:max||6,is_private:true,multiplier:1,demo:true}
      setPrivateDemo(demo);setPrivateLink({id:demo.id,name:demo.name,token:demoToken,enabled:true,demo:true})
      return
    }
    if (!res.ok) { alert(j?.error || 'Errore creazione tappa'); return }
    if(isPrivate&&j.token)setPrivateLink({id:j.item.id,name:j.item.name,token:j.token,enabled:true})
    setName('Nuova tappa'); setDate(''); setMult(1); setMax('')
    refreshTaps()
    }catch(e:any){alert(e.message||'Errore creazione tappa')}finally{setBusy(false)}
  }

  async function updateMaxTeams(tappaId:string, value:number | ''){
    const res = await fetch('/api/tournaments', {
      method:'PATCH',
      headers:{
        'Content-Type':'application/json',
        'x-role':'admin',
      },
      body: JSON.stringify({ id: tappaId, max_teams: value===''? null : Number(value) })
    })
    const j = await res.json().catch(()=>({}))
    if (!res.ok) { alert(j?.error || 'Errore aggiornamento'); return }
    refreshTaps()
  }

  // >>> UNICA patchTappaSecure (niente duplicati)
  async function patchTappaSecure(id: string, update: Record<string, any>) {
    const key = prompt('Password amministratore (ADMIN_DELETE_KEY):')
    if (!key) return
    const res = await fetch('/api/tournaments', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'x-role':'admin',
        'x-admin-delete-key': key,      // <-- DEVE combaciare con la route API
      },
      body: JSON.stringify({ id, ...update }),
    })
    const j = await res.json().catch(()=>({}))
    if (!res.ok) { alert(j?.error || 'Password errata o errore.'); return }
    refreshTaps()
  }

  async function deleteTappa(id:string,isPrivate=false,demo=false){
    if(demo){if(confirm('Rimuovere la tappa dimostrativa?'))setPrivateDemo(null);return}
    if(isPrivate&&!confirm('Eliminare definitivamente questa tappa privata? Iscrizioni, gironi, tabelloni e risultati saranno cancellati; i giocatori restano in anagrafica.'))return
    const key = prompt('Password cancellazione TAPPA:')
    if(!key) return
    const res = await fetch(`/api/tournaments?id=${encodeURIComponent(id)}${isPrivate?'&confirm_private=1':''}`, {
      method:'DELETE',
      headers:{
        'x-role':'admin',
        'x-admin-delete-key': key,      // <-- stesso header
      }
    })
    const j = await res.json().catch(()=>({}))
    if (!res.ok) { alert(j?.error || 'Password errata o errore.'); return }
    refreshTaps()
  }

  return (
    <div className="mt-tour-page p-2 sm:p-3 xl:p-6 space-y-6">
      <h1 className="text-xl font-semibold"><span className="mt-tour-title-new">Gestione Tour / Tappa</span><span className="mt-tour-title-legacy">Tour / Tappe</span></h1>

      {/* Crea tour */}
      <div className="mt-tour-create card p-4 grid grid-cols-1 md:grid-cols-5 gap-3">
        <input className="input" placeholder="Nome tour (es. 2025/2026)" value={tName} onChange={e=>setTName(e.target.value)} />
        <input className="input" type="number" placeholder="Anno iniziale" value={tStart} onChange={e=>setTStart(e.target.value===''? '': Number(e.target.value))} />
        <input className="input" type="number" placeholder="Anno finale" value={tEnd} onChange={e=>setTEnd(e.target.value===''? '': Number(e.target.value))} />
        <button className="btn" onClick={createTour}>Crea Tour</button>
      </div>

      {/* Lista tour */}
      <div className="mt-tour-list card p-4 space-y-2">
        {!tours?.items?.length && <div className="text-neutral-400">Nessun tour.</div>}
        {tours?.items?.map((t:any)=>(
          <div key={t.id} className={`mt-tour-row flex items-center justify-between border-b border-neutral-800 py-2 ${t.id===tourId?'bg-neutral-900/40 rounded-xl px-3':''}`}>
            <div className="mt-tour-row-summary flex flex-col">
              <span className="font-medium">{t.name}</span>  {/* <-- usa name */}
              <span className="text-xs text-neutral-400">
                Stagione: {t.season_start ?? '—'} / {t.season_end ?? '—'}
              </span>
            </div>
            <div className="mt-tour-row-actions flex items-center gap-2">
              <button className="btn" onClick={()=>pickTour(t.id)}>Seleziona</button>
              <button className="btn" onClick={()=>deleteTour(t.id)}>Elimina Tour</button>
            </div>
          </div>
        ))}
      </div>

      {/* Crea tappa */}
      <div className="mt-stage-create card p-4 grid grid-cols-1 md:grid-cols-6 gap-3">
        <input className="input" placeholder="Nome tappa" value={name} onChange={e=>setName(e.target.value)} />
        <div>
          <div className="text-xs text-neutral-400 mb-1">Data tappa</div>
          <input className="input" type="date" value={date} onChange={e=>setDate(e.target.value)} />
        </div>
        <input className="input" type="number" placeholder="Moltiplicatore" value={mult} onChange={e=>setMult(Number(e.target.value))} />
        <input className="input" type="number" placeholder="Max squadre (opz.)" value={max} onChange={e=>setMax(e.target.value===''? '': Number(e.target.value))} />
        <div className="mt-stage-create-buttons">
          <button className="btn" disabled={busy} onClick={()=>createTappa(false)}>Crea Tappa</button>
          <button className="btn mt-private-button" disabled={busy} onClick={()=>createTappa(true)} title="Crea una tappa accessibile solo tramite link">🔒 Tappa Privata</button>
        </div>
      </div>

      {/* Lista tappe */}
      <div className="mt-stage-list card p-4">
        <div className="mt-stage-list-toolbar">
          <span className="font-medium text-sm">Elenco tappe</span>
          <label className="mt-stage-closed-toggle">
            <span>Mostra tappe chiuse{hiddenCount>0?' ('+hiddenCount+')':''}</span>
            <input type="checkbox" role="switch" checked={showClosed} onChange={e=>setShowClosed(e.target.checked)}/>
            <span aria-hidden="true" className="mt-stage-switch-track"/>
          </label>
        </div>
        {tapsError?<p role="alert" className="text-sm text-red-400">Caricamento tappe non riuscito. <button className="underline" onClick={()=>void refreshTaps()}>Riprova</button></p>:tapsLoading?<p className="text-sm opacity-70">Caricamento…</p>:shownTaps.length ? (
          <div className="mt-stage-rows space-y-2">
            {shownTaps.map((tp: any) => (
              <div key={tp.id} className={`mt-stage-row flex items-center justify-between border-b border-neutral-800 py-2 ${tp.is_private?'mt-stage-private':''}`}>
                <div className="mt-stage-info">
                  <div className="font-medium">{tp.name} {tp.is_private&&<span className="mt-private-badge">🔒 PRIVATA{tp.demo?' · DEMO':''}</span>}</div>
                  <div className="text-xs text-neutral-400">
                    Data: {tp.event_date ?? '—'} · {tp.is_private?'Fuori classifica': 'Moltiplicatore: '+tp.multiplier}
                  </div>
                  <div className="mt-stage-status mt-1 flex items-center gap-2">
                    <span className="text-xs text-neutral-400">Stato:</span>
                    <span
                      className={
                        'px-2 py-0.5 rounded text-[11px] font-semibold ' +
                        (tp.archived
                          ? 'bg-amber-600/20 text-amber-400 border border-amber-700/50'
                          : tp.status === 'closed'
                          ? 'bg-red-600/20 text-red-400 border border-red-700/50'
                          : 'bg-emerald-600/20 text-emerald-400 border border-emerald-700/50')
                      }
                    >
                      {tp.archived ? 'ARCHIVIATA' : tp.status === 'closed' ? 'CHIUSA' : 'APERTA'}
                    </span>
                    {tp.closed_at && (
                      <span className="text-xs text-neutral-500">
                        · chiusa il {new Date(tp.closed_at).toLocaleString()}
                      </span>
                    )}
                  </div>
                </div>

                <div className="mt-stage-actions flex items-center gap-2 flex-wrap">
                  {tp.is_private&&<button className="btn mt-private-button" onClick={()=>manageLink(tp)}>🔗 Link privato</button>}
                  <div className="mt-stage-max flex items-center gap-1">
                    <span className="text-xs text-neutral-400">Max</span>
                    <input
                      className="input w-20"
                      type="number"
                      value={tp.max_teams ?? ''} disabled={tp.demo}
                      onChange={(e) =>
                        updateMaxTeams(tp.id, e.target.value === '' ? '' : Number(e.target.value))
                      }
                    />
                  </div>

                  {!tp.demo && tp.status !== 'closed' && (
                    <button className="btn" title="Chiudi tappa" onClick={() => patchTappaSecure(tp.id, { status: 'closed' })}>
                      Chiudi
                    </button>
                  )}
                  {!tp.demo && tp.status === 'closed' && (
                    <button className="btn" title="Riapri tappa" onClick={() => patchTappaSecure(tp.id, { status: 'open' })}>
                      Riapri
                    </button>
                  )}

                  <button className="btn" onClick={() => deleteTappa(tp.id,tp.is_private,tp.demo)}>Elimina</button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-neutral-400">{tapSorted.length?'Nessuna tappa aperta. Attiva Mostra tappe chiuse per consultare lo storico.':'Nessuna tappa per questo tour.'}</div>
        )}
        <div className="mt-stage-links-footer">
          <button type="button" className="btn mt-stage-links-button" disabled={!tourId||!taps||!!tapsError||tapsLoading} onClick={()=>setLinksOpen(true)}>
            <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.8 1.8"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.8-1.8"/></svg>
            Gestione link iscrizioni
          </button>
        </div>
      </div>
      {privateLink&&<div className="fixed inset-0 z-[100] bg-black/70 flex items-center justify-center p-4" role="presentation" onClick={()=>setPrivateLink(null)}>
        <section role="dialog" aria-modal="true" aria-label="Link tappa privata" onClick={e=>e.stopPropagation()} className="card w-full max-w-lg p-5 space-y-4">
          <div className="flex items-center justify-between gap-2"><h2 className="font-bold text-lg">🔒 Link tappa privata</h2><button className="btn" onClick={()=>setPrivateLink(null)}>Chiudi</button></div>
          <p className="font-medium break-words">{privateLink.name}</p>
          {privateLink.demo&&<p className="text-sm text-amber-400">Preview: esempio dimostrativo. Nessuna tappa reale viene creata nel database.</p>}
          <span className={privateLink.enabled?'text-green-400':'text-red-400'}>{privateLink.enabled?'Link attivo':'Link disattivato'}</span>
          <input className="input w-full" aria-label="URL riservato" readOnly value={privateUrl(privateLink.token)} onFocus={e=>e.currentTarget.select()}/>
          <p className="text-sm opacity-75">Chiunque abbia questo link può consultare i gironi e i tabelloni che rendi visibili. Non appare nell’elenco atleta.</p>
          <div className="flex gap-2 flex-wrap"><button className="btn mt-private-button" disabled={!privateLink.enabled} onClick={copyLink}>Copia link</button>
          {privateLink.enabled&&<a className="btn" href={privateUrl(privateLink.token)} target="_blank" rel="noopener noreferrer">Apri link</a>}
          {!privateLink.demo&&<><button className="btn" disabled={busy} onClick={()=>changeLink(privateLink.enabled?'disable':'enable')}>{privateLink.enabled?'Disattiva':'Riattiva'}</button><button className="btn" disabled={busy} onClick={()=>changeLink('rotate')}>Rigenera</button></>}
          </div>
        </section>
      </div>}
      {linksOpen&&<RegistrationLinksDialog key={tourId} tourId={tourId} tourName={tours?.items?.find((t:any)=>t.id===tourId)?.name||'Tour selezionato'} stages={openTaps.filter((t:any)=>!t.is_private)} onClose={()=>setLinksOpen(false)} onSaved={()=>refreshTaps()}/>}
    </div>
  )
}
