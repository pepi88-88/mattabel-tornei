'use client'

import * as React from 'react'
import Link from 'next/link'
import useSWR from 'swr'
import {publicRegistrationUrl} from '../../../lib/registrationLinks'

type Tour = { id: string; name: string; season_start?: string|null; season_end?: string|null }
type Tournament = { id: string; name: string; title?: string; event_date?: string|null; archived?: boolean|null; status?: string|null; max_teams?: number|null; registration_url?: string|null }


const fetcher = (url: string) => fetch(url, { cache: 'no-store' }).then(r => {
  if (!r.ok) throw new Error(`Fetch failed: ${url}`)
  return r.json()
})

export default function AthleteTappePage(){
  const [tours, setTours] = React.useState<Tour[]>([])
  const [tourId, setTourId] = React.useState<string>('')

  // carico i tour e imposto il selezionato come in Iscrizioni
  React.useEffect(()=>{
    (async ()=>{
      try {
        const data = await fetcher('/api/tours') as { items: Tour[] }
        const items = data?.items ?? []
        setTours(items)
        const saved = localStorage.getItem('selectedTourId')
        const fallback = items[0]?.id ?? ''
        const next = (saved && items.some(t => t.id === saved)) ? saved : fallback
        setTourId(next)
        if (next) localStorage.setItem('selectedTourId', next)
      } catch (e) {
        console.error(e)
        setTours([])
        setTourId('')
      }
    })()
  },[])

  // Refresh open tournaments and registration links without changing the existing list.
  const {data:stageData,error:stageError,isLoading:loading,mutate:refreshStages}=useSWR<{items:Tournament[]}>(tourId?'/api/tournaments?tour_id='+encodeURIComponent(tourId):null,fetcher,{refreshInterval:30000,revalidateOnFocus:true,revalidateOnReconnect:true})
  const tappe=(stageData?.items??[]).filter(tp=>tp.status!=='closed'&&!tp.archived)
    .sort((a,b)=>(b.event_date?+new Date(b.event_date):0)-(a.event_date?+new Date(a.event_date):0))

  return (
    <div className="mt-athlete-tournaments space-y-4">
      <h1 className="mt-athlete-page-title text-xl font-semibold">Tappe attive</h1>

      {/* selezione tour (stesso comportamento di Iscrizioni) */}
      <div className="flex items-end gap-2">
        <div className="flex flex-col gap-1">
          <span className="text-sm text-neutral-400">Tour</span>
          <select
            className="input"
            value={tourId}
            onChange={(e)=>{ setTourId(e.target.value); localStorage.setItem('selectedTourId', e.target.value) }}
          >
            {tours.map(tr => (
              <option key={tr.id} value={tr.id}>
                {tr.name}{tr.season_start && tr.season_end ? ` (${tr.season_start}/${tr.season_end})` : ''}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* elenco tappe del tour selezionato (solo lettura) */}
      <div className="mt-athlete-tournament-list card p-4">
        {!tourId ? (
          <div className="text-sm text-neutral-500">Seleziona un tour.</div>
        ) : loading ? (
          <div className="text-sm text-neutral-500">Caricamento…</div>
        ) : stageError&&!stageData ? (
          <div role="alert" className="text-sm">Caricamento non riuscito. <button className="underline" onClick={()=>void refreshStages()}>Riprova</button></div>
        ) : tappe.length === 0 ? (
          <div className="text-sm text-neutral-500">Nessuna tappa disponibile per questo tour.</div>
        ) : (
          <ul className="mt-athlete-tournaments-list space-y-2">
            {tappe.map(t => {
              const registrationUrl=t.status==='open'&&!stageError?publicRegistrationUrl(t.registration_url):null
              return <li
  key={t.id}
  className="mt-athlete-tournament-item flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-3 border-b border-neutral-800 py-2"
>
  <div className="mt-athlete-stage-summary min-w-0">
    {/* niente truncate su mobile; da sm in su torna truncate */}
    <div className="font-medium break-words whitespace-normal sm:truncate sm:whitespace-nowrap">
      {t.name}
    </div>
    <div className="mt-athlete-registration-line">
      <span className="text-xs text-neutral-500">{t.event_date ? t.event_date : 'data da definire'}</span>
      {registrationUrl&&<a className="mt-athlete-register-link" href={registrationUrl} target="_blank" rel="noopener noreferrer" aria-label={'Iscriviti al torneo '+t.name+' (Google Forms, nuova scheda)'}>
        Iscriviti <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M13 5h6v6M19 5l-9 9"/><path d="M19 13v6H5V5h6"/></svg>
      </a>}
    </div>
  </div>

  {/* su mobile i bottoni vanno a capo e occupano tutta la riga; da sm in su tornano inline */}
  <div className="mt-athlete-tournament-actions flex flex-wrap gap-2 sm:shrink-0">

                  {/* passiamo tid = tournament_id alle pagine atleta */}

 <Link  className="btn btn-ghost btn-sm w-full sm:w-auto" href={`/atleta/tornei/${encodeURIComponent(tourId)}/iscritti?tid=${t.id}&tname=${encodeURIComponent(t.name)}`}>
  Iscritti
</Link>

<Link  className="btn btn-ghost btn-sm w-full sm:w-auto" href={`/atleta/tornei/${encodeURIComponent(tourId)}/gironi?tid=${t.id}&tname=${encodeURIComponent(t.name)}`}>
  Gironi
</Link>

<Link className="btn btn-ghost btn-sm w-full sm:w-auto" href={`/atleta/tornei/${tourId}/tabellone?tid=${t.id}&tname=${encodeURIComponent(t.name)}`}>
  Tabellone finale
</Link>

                </div>
              </li>
            })}
          </ul>
        )}
      </div>
    </div>
  )
}
