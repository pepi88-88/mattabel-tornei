'use client'
import React from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
type Event={id:string,tour_id:string,name:string,event_date:string|null,status:string,groups_public:boolean,brackets_public:boolean,demo?:boolean}
export default function PrivateEvent(){
  const {token}=useParams<{token:string}>()
  const [event,setEvent]=React.useState<Event|null>(null)
  const [loading,setLoading]=React.useState(true)
  const [error,setError]=React.useState('')
  React.useEffect(()=>{
    let live=true;let pending=false
    const refresh=async()=>{
      if(!live||pending)return;pending=true
      try{
        const r=await fetch('/api/public/private-event?token='+encodeURIComponent(token)+'&fresh='+Date.now(),{cache:'no-store',referrerPolicy:'no-referrer'})
        if(!live)return
        if(!r.ok){setEvent(null);setError(r.status===404?'Link non valido, disattivato o torneo eliminato.':'Impossibile caricare il torneo. Riprova.');return}
        setEvent(await r.json());setError('')
      }catch{if(live){setEvent(null);setError('Connessione non disponibile. Riprova.')}}
      finally{pending=false;if(live)setLoading(false)}
    }
    void refresh();const timer=setInterval(refresh,10000)
    return()=>{live=false;clearInterval(timer)}
  },[token])
  const link=(part:string)=>event?'/atleta/tornei/'+event.tour_id+'/'+part+'?'+new URLSearchParams({tid:event.id,tname:event.name,access:token}).toString():'#'
  return <section className="mx-auto max-w-xl space-y-4 py-4">
    <div className="card p-5 space-y-3">
      <span className="mt-private-badge">🔒 Tappa privata</span>
      {loading?<p>Caricamento torneo…</p>:error?<p role="alert">{error}</p>:event&&<>
        {event.demo&&<p className="text-sm text-amber-400">PREVIEW · Dati dimostrativi, non salvati nel Tour.</p>}
        <h1 className="text-2xl font-bold break-words">{event.name}</h1>
        {event.event_date&&<p className="opacity-80">{new Date(event.event_date+'T12:00:00').toLocaleDateString('it-IT',{dateStyle:'full'})}</p>}
        <p className="text-sm opacity-75">{event.status==='closed'?'Torneo concluso':'Risultati aggiornati in diretta'}</p>
        <div className="grid gap-3 grid-cols-1 sm:grid-cols-2">
          {event.groups_public&&<Link prefetch={false} href={link('gironi')} className="btn text-center">Gironi</Link>}
          {event.brackets_public&&<Link prefetch={false} href={link('tabellone')} className="btn text-center">Tabellone finale</Link>}
        </div>
        {!event.groups_public&&!event.brackets_public&&<p className="opacity-75 text-sm">Gironi non ancora disponibili. La pagina si aggiorna automaticamente.</p>}
      </>}
    </div>
  </section>
}
