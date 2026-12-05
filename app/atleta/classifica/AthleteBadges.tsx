'use client'

import { useId, useState, type CSSProperties } from 'react'
import { badgeGroups, calculateAthleteBadges, featuredBadges, type AthleteBadge, type BadgeStats, type BadgeFamily, type BadgeTier } from './badgeCatalog'
import styles from './athlete-badges.module.css'

const tones: Record<BadgeTier,[string,string,string]> = {
  bronze: ['#f3b78b','#9d5835','#422f24'],
  silver: ['#e1eaf4','#8eabc8','#26394b'],
  gold: ['#ffdf86','#f0a130','#4b3417'],
  emerald: ['#b7f5d5','#42c48b','#173e34'],
  diamond: ['#e1dbff','#869aff','#2a2d60'],
}

function BadgeSymbol({family}:{family:BadgeFamily}){
  switch(family){
    case 'attendance': return <><circle cx="32" cy="30" r="12"/><path d="M21 26c7 0 13 3 16 13M32 18c-4 6-5 13-2 24M43 27c-7 1-12 5-15 12M24 20c3 4 9 8 18 10"/></>
    case 'wins': return <><path d="M25 19h14v9c0 5-3 8-7 8s-7-3-7-8zM25 21h-6v4c0 5 3 7 7 7m13-11h6v4c0 5-3 7-7 7M32 36v6m-7 0h14"/></>
    case 'podiums': return <><path d="M19 42V31h9v11m0 0V24h9v18m0 0V34h8v8M17 42h30"/><path d="m32 15 1.4 3 3.4.4-2.5 2.3.6 3.3-2.9-1.6-2.9 1.6.6-3.3-2.5-2.3 3.4-.4z" fill="currentColor" stroke="none"/></>
    case 'top5': return <><circle cx="32" cy="30" r="12"/><circle cx="32" cy="30" r="6"/><path d="m33 29 11-11m-2 0h3v3"/><circle cx="32" cy="30" r="1" fill="currentColor"/></>
    case 'points': return <><path d="m34 17-14 15h10l-2 12 16-17H33z" fill="currentColor" stroke="none"/><path d="M19 21h5m16 18h5"/></>
    case 'rank': return <><path d="m18 24 7 6 7-11 7 11 7-6-4 15H22zM23 43h18"/><circle cx="18" cy="23" r="1.5" fill="currentColor"/><circle cx="32" cy="18" r="1.5" fill="currentColor"/><circle cx="46" cy="23" r="1.5" fill="currentColor"/></>
    case 'gas': return <><path d="M34 17c2 11-9 11-8 18-4-2-5-5-5-8-9 15 2 21 11 17 14 0 16-16 7-22 1 6-1 8-4 9 1-5 0-9-1-14Z" fill="currentColor" stroke="none"/><path d="M32 34c-4 4-4 7 0 9 5-1 6-5 2-8l-1 3z" fill="#fff3c7" stroke="none"/></>
  }
}

function Medal({badge, small=false}:{badge:AthleteBadge;small?:boolean}){
  const id=useId().replace(/:/g,'')
  const [light,mid,deep]=badge.earned?tones[badge.tier]:['#9ba5b2','#667384','#293341']
  return <svg className={small?styles.smallMedal:styles.medal} viewBox="0 0 64 68" aria-hidden="true">
    <defs><linearGradient id={id+'metal'} x1="0" x2="1" y1="0" y2="1" gradientUnits="objectBoundingBox"><stop stopColor={light}/><stop offset=".52" stopColor={mid}/><stop offset="1" stopColor={light}/></linearGradient></defs>
    <path d="M22 48 17 65l15-6 15 6-5-17" fill={deep} stroke={mid} strokeWidth="1.5"/>
    <path d="M32 3 51 11 59 30 51 49 32 57 13 49 5 30 13 11Z" fill={deep} stroke={'url(#'+id+'metal)'} strokeWidth="3"/>
    <path d="M32 9 47 15 53 30 47 45 32 51 17 45 11 30 17 15Z" stroke={mid} strokeWidth="1" fill="none" opacity=".65"/>
    <g stroke={light} color={light} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none"><BadgeSymbol family={badge.family}/></g>
    {!badge.earned&&<g transform="translate(43 44)"><circle cx="8" cy="8" r="9" fill="#263341" stroke="#8190a0"/><path d="M5 7V5a3 3 0 0 1 6 0v2M4 7h8v6H4z" stroke="#d3dce6" strokeWidth="1.2" fill="none" strokeLinejoin="round"/></g>}
    {badge.earned&&<circle cx="32" cy="5" r="2.3" fill={light}/>}
  </svg>
}

function BadgeTile({badge,compact=false}:{badge:AthleteBadge;compact?:boolean}){
  const tone=tones[badge.tier][1]
  return <li className={`${styles.tile} ${badge.earned?styles.earned:styles.locked} ${compact?styles.compact:''}`} style={{'--badge-tone':tone} as CSSProperties}>
    <Medal badge={badge} small={compact}/>
    <div className={styles.tileInfo}>
      <strong>{badge.name}</strong>
      {compact?<span className={styles.status}>{badge.current?'Attivo':'Conquistato'}</span>:<>
        <span className={styles.description}>{badge.description}</span>
        <span className={styles.progressText}>{badge.earned?(badge.current?'Attivo':'Conquistato'):badge.progressText}</span>
        {!badge.earned&&badge.family!=='rank'&&<span className={styles.track} aria-hidden="true"><span style={{width:`${badge.progress*100}%`}}/></span>}
      </>}
    </div>
  </li>
}

export default function AthleteBadges(stats:BadgeStats){
  const badges=calculateAthleteBadges(stats)
  const milestones=badges.filter(b=>!b.current)
  const current=badges.filter(b=>b.current)
  const earned=milestones.filter(b=>b.earned).length
  const active=current.filter(b=>b.earned).length
  const featured=featuredBadges(badges)
  const [expanded,setExpanded]=useState(false)
  const contentId=useId()
  return <section className={styles.panel} aria-label="Badge e traguardi stagionali">
    <div className={styles.heading}>
      <div><p className={styles.eyebrow}>COLLEZIONE STAGIONALE</p><h2>Badge e traguardi</h2></div>
      <div className={styles.counter}><strong>{earned}<span>/{milestones.length}</span></strong><span>conquistati</span></div>
    </div>
    <div className={styles.summary}><div className={styles.collectionTrack} aria-hidden="true"><span style={{width:`${earned/milestones.length*100}%`}}/></div><span>{active} {active===1?'badge attivo':'badge attivi'}</span></div>
    {featured.length>0?<ul className={styles.featured} aria-label="Badge in evidenza">{featured.map(b=><BadgeTile key={b.id} badge={b} compact/>)}</ul>:<p className={styles.empty}>La prima tappa è il primo passo verso la tua collezione!</p>}
    <button type="button" className={styles.toggle} aria-expanded={expanded} aria-controls={contentId} onClick={()=>setExpanded(value=>!value)}>
      {expanded?'Nascondi collezione':`Tutti i badge (${badges.length})`} <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" style={{transform:expanded?'rotate(180deg)':'none'}}><path d="m6 9 6 6 6-6"/></svg>
    </button>
    <div id={contentId} hidden={!expanded} className={styles.collection}>
      <p className={styles.note}>I traguardi si calcolano sui risultati registrati nel tour selezionato. Classifica e Gasometro sono badge di forma: possono attivarsi o disattivarsi nel corso della stagione.</p>
      {badgeGroups.map(group=>{
        const list=badges.filter(b=>b.family===group.family)
        return <section className={styles.group} key={group.family} aria-label={group.title}>
          <div className={styles.groupHeading}><h3>{group.title}</h3><span>{list.filter(b=>b.earned).length}/{list.length} {group.current?'attivi':'conquistati'}</span></div>
          <ul className={styles.grid}>{list.map(b=><BadgeTile key={b.id} badge={b}/>)}</ul>
        </section>
      })}
    </div>
  </section>
}
