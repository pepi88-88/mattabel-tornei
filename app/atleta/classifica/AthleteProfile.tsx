'use client'

import useSWR from 'swr'
import styles from './athlete-profile.module.css'
import AthleteBadges from './AthleteBadges'

import {AthleteSearch, type History, type Candidate} from './AthleteCompare'
type Props = {
 name:string;edition:string;editionId:string;playerId:string;gender:'M'|'F';rank:number;total:number;
 gas:number|null;history:History[];onBack:()=>void;candidates:Candidate[];onCompare:(id:string)=>void
}
const months=['GEN','FEB','MAR','APR','MAG','GIU','LUG','AGO','SET','OTT','NOV','DIC']
const number=new Intl.NumberFormat('it-IT',{maximumFractionDigits:0})
async function getPartners(url:string){
 const r=await fetch(url)
 if(!r.ok)throw Error('Compagni non disponibili')
 return r.json() as Promise<{partners:Record<string,string[]>;teamCounts?:Record<string,number>}>
}
export default function AthleteProfile(p:Props){
 const {data,error,isLoading,mutate}=useSWR(
  '/api/ranking/profile?edition_id='+encodeURIComponent(p.editionId)+'&player_id='+encodeURIComponent(p.playerId),
  getPartners,{revalidateOnFocus:false,revalidateOnReconnect:false,dedupingInterval:60000,shouldRetryOnError:false}
 )
 const wins=p.history.filter(h=>h.position===1).length
 const podiums=p.history.filter(h=>h.position<=3).length
 const stats=[{label:'Posizione',value:p.rank+'°'},{label:'Punti',value:number.format(p.total)},{label:'Tornei',value:p.history.length},{label:'Vittorie',value:wins},{label:'Podi',value:podiums},{label:'Gasometro',value:p.gas===null?'—':p.gas+'%'}]
 return <section className={styles.profile} aria-label="Profilo atleta">
  <button type="button" className={styles.back} onClick={p.onBack}>← Torna alla classifica</button>
  <div className={styles.heading}>
    <div className={styles.avatar} aria-hidden="true">{p.name.split(/\s+/).slice(0,2).map(n=>n[0]).join('')}</div>
    <div className={styles.identity}><p className={styles.kicker}>PROFILO ATLETA</p><h1>{p.name}</h1><p className={styles.muted}>{p.edition} · {p.gender==='M'?'Maschile':'Femminile'}</p></div>
  </div>
  <div className={styles.stats}>{stats.map(s=><div key={s.label} className={styles.stat}><strong>{s.value}</strong><span>{s.label}</span></div>)}</div>
  <AthleteBadges history={p.history} rank={p.rank} total={p.total} gas={p.gas}/>
  <AthleteSearch candidates={p.candidates} onSelect={p.onCompare}/>
  <div className={styles.historyHeader}><h2>Storico tornei</h2><span className={styles.muted}>{p.history.length} tappe</span></div>
  {error&&<div className={styles.muted}>I compagni non sono disponibili al momento. <button type="button" className={styles.retry} onClick={()=>void mutate()}>Riprova</button></div>}
  {p.history.length===0?<p className={styles.muted}>Nessun risultato registrato nella stagione.</p>:<ul className={styles.history}>
   {p.history.map(h=>{
    const partners=data?.partners?.[h.id]
    const actualTeams=data?.teamCounts?.[h.id]
    const verified=Number.isInteger(actualTeams)&&Number(actualTeams)>=h.position
    const totalTeams=verified?actualTeams:h.totalTeams
    return <li key={h.id} className={styles.event}>
     <div className={styles.date}><strong>{h.day}</strong><span>{months[h.month-1]||'—'}</span></div>
     <div className={styles.eventInfo}>
      <h3>{h.name}</h3>
      <p className={styles.muted}>{partners?.length?'Con '+partners.join(' / '):isLoading?'Caricamento compagno…':'Compagno non disponibile'}</p>
     </div>
     <div className={styles.result}>
      <strong className={h.position===1?styles.gold:h.position===2?styles.silver:h.position===3?styles.bronze:''}>{h.position}° <span className={styles.of} title={verified?'Coppie effettive dei gironi':'Numero squadre registrato in classifica'}>/ {totalTeams}</span></strong>
      <span>+{number.format(h.points)} pt</span>
     </div>
    </li>
   })}
  </ul>}
 </section>
}
