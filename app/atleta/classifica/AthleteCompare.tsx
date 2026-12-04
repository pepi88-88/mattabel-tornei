'use client'

import {useId, useState} from 'react'
import styles from './athlete-profile.module.css'

export type History = {id:string;name:string;day:number;month:number;position:number;points:number;totalTeams:number}
export type Candidate = {id:string;name:string;rank:number}
export type Summary = Candidate & {total:number;gas:number|null;history:History[]}

const months=['GEN','FEB','MAR','APR','MAG','GIU','LUG','AGO','SET','OTT','NOV','DIC']
const format=new Intl.NumberFormat('it-IT',{maximumFractionDigits:1})
const normalize=(name:string)=>name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('it').trim()

export function AthleteSearch({candidates,onSelect,changing=false}:{candidates:Candidate[];onSelect:(id:string)=>void;changing?:boolean}){
 const [query,setQuery]=useState('')
 const inputId=useId()
 const normalized=normalize(query)
 const terms=normalized.split(/\s+/)
 const results=normalized.length>=2?candidates.filter(c=>terms.every(term=>normalize(c.name).includes(term))):[]
 return <div className={styles.compareSearch}>
  <label htmlFor={inputId}>{changing?'Cambia atleta':'Confronta con un altro atleta'}</label>
  <div className={styles.searchField}>
   <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m16 16 4 4"/></svg>
   <input id={inputId} type="search" placeholder="Cerca nome o cognome…" value={query} onChange={e=>setQuery(e.target.value)} autoComplete="off" />
  </div>
  {normalized.length>=2&&<div className={styles.searchResults}>
   {results.length===0?<p className={styles.muted} role="status">Nessun atleta trovato in questa classifica.</p>:<ul aria-label="Atleti trovati">
    {results.map(c=><li key={c.id}><button type="button" onClick={()=>{setQuery('');onSelect(c.id)}}><span>{c.name}</span><span className={styles.muted}>{c.rank}° <span aria-hidden="true">›</span></span></button></li>)}
   </ul>}
  </div>}
 </div>
}

function Metric({label,a,b,suffix=''}:{label:string;a:number|null;b:number|null;suffix?:string}){
 const comparable=a!==null&&b!==null&&a>=0&&b>=0&&a+b>0
 const aShare=comparable?100*a/(a+b):0
 const bShare=comparable?100*b/(a+b):0
 return <div className={styles.metric}>
  <div className={styles.metricValues}>
   <strong className={styles.blueValue}>{a===null?'—':format.format(a)+suffix}</strong>
   <span className={styles.metricLabel}>{label}</span>
   <strong className={styles.orangeValue}>{b===null?'—':format.format(b)+suffix}</strong>
  </div>
  <div className={styles.splitTrack} aria-hidden="true">
   {aShare>0&&<span className={styles.blueBar} style={{flexGrow:aShare}}/>}
   {bShare>0&&<span className={styles.orangeBar} style={{flexGrow:bShare}}/>}
  </div>
 </div>
}

function Finish({position,points}:{position:number;points:number}){
 const medal=position===1?'🥇':position===2?'🥈':position===3?'🥉':null
 return <div className={styles.finish}>
  <strong>{medal&&<span aria-hidden="true">{medal} </span>}{position}°</strong>
  <span className={styles.muted}>+{format.format(points)} pt</span>
 </div>
}

const initials=(name:string)=>name.split(/\s+/).slice(0,2).map(n=>n[0]).join('')
export default function AthleteCompare({first,second,edition,gender,candidates,onSelect,onBack}:{first:Summary;second:Summary;edition:string;gender:'M'|'F';candidates:Candidate[];onSelect:(id:string)=>void;onBack:()=>void}){
 const secondHistory=new Map(second.history.map(h=>[h.id,h]))
 const common=first.history.flatMap(a=>{const b=secondHistory.get(a.id);return b?[{a,b}]:[]})
 const wins=(s:Summary)=>s.history.filter(h=>h.position===1).length
 const podiums=(s:Summary)=>s.history.filter(h=>h.position<=3).length
 const average=(s:Summary)=>s.history.length?s.total/s.history.length:null
 return <section className={styles.profile} aria-label="Confronto atleti">
  <button type="button" className={styles.back} onClick={onBack}>← Torna al profilo atleta</button>
  <div className={styles.compareIntro}><p className={styles.kicker}>CONFRONTO ATLETI</p><h1>Confronto stagionale</h1><p className={styles.muted}>{edition} · {gender==='M'?'Maschile':'Femminile'}</p></div>
  <div className={styles.matchup}>
   <div className={styles.compareHead}>
    <div className={styles.comparePerson}>
     <div className={styles.compareAvatarBlue} aria-hidden="true">{initials(first.name)}</div>
     <h2>{first.name}</h2><span className={styles.rankBlue}>{first.rank}° in classifica</span>
    </div>
    <span className={styles.versus}>VS</span>
    <div className={styles.comparePerson}>
     <div className={styles.compareAvatarOrange} aria-hidden="true">{initials(second.name)}</div>
     <h2>{second.name}</h2><span className={styles.rankOrange}>{second.rank}° in classifica</span>
    </div>
   </div>
   <div className={styles.compareMetrics} aria-label="Statistiche stagionali">
    <Metric label="Punti stagionali" a={first.total} b={second.total}/>
    <Metric label="Tornei disputati" a={first.history.length} b={second.history.length}/>
    <Metric label="Vittorie" a={wins(first)} b={wins(second)}/>
    <Metric label="Podi" a={podiums(first)} b={podiums(second)}/>
    <Metric label="Gasometro" a={first.gas} b={second.gas} suffix="%"/>
    <Metric label="Media punti per torneo" a={average(first)} b={average(second)}/>
   </div>
   <div className={styles.commonSection}>
    <div className={styles.historyHeader}><h2>Tornei disputati da entrambi</h2><span className={styles.muted}>{common.length} {common.length===1?'tappa':'tappe'}</span></div>
    {common.length===0?<p className={styles.muted}>Nessuna tappa disputata da entrambi nella stagione.</p>:
     <table className={styles.commonTable} aria-label="Piazzamenti nei tornei in comune">
      <thead><tr><th scope="col" className={styles.blueValue}>{first.name}</th><th scope="col">Torneo</th><th scope="col" className={styles.orangeValue}>{second.name}</th></tr></thead>
      <tbody>{common.map(({a,b})=><tr key={a.id}>
       <td><Finish position={a.position} points={a.points}/></td>
       <th scope="row"><span className={styles.commonTournament}>{a.name}</span><span className={styles.muted}>{a.day} {months[a.month-1]||'—'}</span></th>
       <td><Finish position={b.position} points={b.points}/></td>
      </tr>)}</tbody>
     </table>}
   </div>
  </div>
  <AthleteSearch key={second.id} candidates={candidates} onSelect={onSelect} changing/>
 </section>
}
