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

function Metric({label,a,b,suffix='',lower=false,neutral=false,bar=true}:{label:string;a:number|null;b:number|null;suffix?:string;lower?:boolean;neutral?:boolean;bar?:boolean}){
 const aLeads=!neutral&&a!==null&&b!==null&&(lower?a<b:a>b)
 const bLeads=!neutral&&a!==null&&b!==null&&(lower?b<a:b>a)
 const scale=suffix==='%'?100:Math.max(a??0,b??0,1)
 return <div className={styles.metric}>
  <div className={styles.metricSide}>
   <strong className={aLeads?styles.lead:''}>{a===null?'—':format.format(a)+suffix}</strong>
   {bar&&<div className={styles.track}><span className={styles.blueBar} style={{width:`${Math.min(100,Math.max(0,(a??0)/scale*100))}%`}}/></div>}
  </div>
  <span className={styles.metricLabel}>{label}</span>
  <div className={styles.metricSide}>
   <strong className={bLeads?styles.lead:''}>{b===null?'—':format.format(b)+suffix}</strong>
   {bar&&<div className={styles.track}><span className={styles.orangeBar} style={{width:`${Math.min(100,Math.max(0,(b??0)/scale*100))}%`}}/></div>}
  </div>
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
  <div className={styles.compareHead}>
   <div className={styles.comparePerson}><div className={styles.compareAvatarBlue} aria-hidden="true">{initials(first.name)}</div><h2>{first.name}</h2></div>
   <span className={styles.versus}>VS</span>
   <div className={styles.comparePerson}><div className={styles.compareAvatarOrange} aria-hidden="true">{initials(second.name)}</div><h2>{second.name}</h2></div>
  </div>
  <div className={styles.compareMetrics}>
   <Metric label="Posizione" a={first.rank} b={second.rank} suffix="°" lower bar={false}/>
   <Metric label="Punti" a={first.total} b={second.total}/>
   <Metric label="Tornei" a={first.history.length} b={second.history.length} neutral/>
   <Metric label="Vittorie" a={wins(first)} b={wins(second)}/>
   <Metric label="Podi" a={podiums(first)} b={podiums(second)}/>
   <Metric label="Gasometro" a={first.gas} b={second.gas} suffix="%"/>
   <Metric label="Punti / tappa" a={average(first)} b={average(second)}/>
  </div>
  <AthleteSearch key={second.id} candidates={candidates} onSelect={onSelect} changing/>
  <div className={styles.historyHeader}><h2>Tornei in comune</h2><span className={styles.muted}>{common.length} {common.length===1?'tappa':'tappe'}</span></div>
  {common.length===0?<p className={styles.muted}>Nessuna tappa disputata da entrambi nella stagione.</p>:<>
   <p className={styles.muted}>Piazzamenti e punti nelle stesse tappe, non scontri diretti.</p>
   <ul className={styles.history}>{common.map(({a,b})=><li key={a.id} className={styles.commonEvent}>
    <div className={styles.commonTitle}><div className={styles.date}><strong>{a.day}</strong><span>{months[a.month-1]||'—'}</span></div><h3>{a.name}</h3></div>
    <div className={styles.commonResults}><div><strong className={a.position<b.position?styles.lead:''}>{a.position}°</strong><span>+{format.format(a.points)} pt</span></div><div><strong className={b.position<a.position?styles.lead:''}>{b.position}°</strong><span>+{format.format(b.points)} pt</span></div></div>
   </li>)}</ul>
  </>}
 </section>
}
