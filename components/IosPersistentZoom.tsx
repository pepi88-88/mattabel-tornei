'use client'

import {useEffect} from 'react'
import {usePathname} from 'next/navigation'

const KEY='mattabel:ios:page-zoom'
const MIN=0.7
const MAX=1.6
const EXCLUDED='.mt-athlete-ranking-scroll, .mt-athlete-zoom-panel, .mt-bracket-board-viewport, .mt-rankings-dialog, .mt-rankings-floating-dialog'
const ATHLETE_DEDICATED='.mt-athlete-standing-page, .mt-athlete-brackets'
const RESET_ATHLETE='mattabel:reset-athlete-zoom'
const clamp=(value:number)=>Math.max(MIN,Math.min(MAX,Math.round(value*100)/100))

/** Content-only pinch. Athlete screens start at 100% on each navigation,
 * including the internal profile and comparison screens. Dedicated ranking
 * and bracket viewers handle their own pinch without scaling their controls.
 * Keep the established Staff iOS zoom behavior unchanged.
 */
export default function IosPersistentZoom(){
  const pathname=usePathname()
  useEffect(()=>{
    const ios=/iPad|iPhone|iPod/.test(navigator.userAgent)
      ||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1)
    const standalone=window.matchMedia('(display-mode: standalone)').matches
      ||Boolean((navigator as Navigator & {standalone?:boolean}).standalone)
    const athlete=pathname?.startsWith('/atleta')??false
    const admin=pathname?.startsWith('/admin')??false
    const touch=ios||navigator.maxTouchPoints>0||window.matchMedia('(any-pointer: coarse)').matches
    if(athlete ? !touch : !admin||!ios||!standalone)return

    // The athlete header lives inside the root main, so zoom only its page
    // content. Otherwise zoom also scales the sticky bar and its safe area.
    const content=athlete
      ? document.querySelector<HTMLElement>('.mt-athlete-main')
      : document.getElementById('mattabel-main-content')
    if(!content)return
    let zoom=1
    if(!athlete){
      try{
        const saved=Number(localStorage.getItem(KEY))
        if(Number.isFinite(saved)&&saved>0)zoom=clamp(saved)
      }catch{}
    }
    const apply=(value:number)=>{
      zoom=clamp(value)
      // Restore the normal responsive layout exactly at the baseline.
      const naturalSize=athlete&&zoom===1
      content.style.zoom=naturalSize?'':String(zoom)
      content.style.width=naturalSize?'':`${100/zoom}%`
      content.style.maxWidth=naturalSize?'':'none'
    }
    // iOS can retain a horizontal document offset after a native pinch
    // or field focus. Restore only the document, never a nested table.
    const alignAthlete=()=>{
      if(!athlete)return
      document.documentElement.scrollLeft=0
      document.body.scrollLeft=0
      if(window.scrollX!==0)window.scrollTo(0,window.scrollY)
    }
    apply(zoom)
    alignAthlete()
    let start:{distance:number;zoom:number}|null=null
    let ownGesture=false
    let wasZooming=false
    const distance=(touches:TouchList)=>Math.hypot(
      touches[0].clientX-touches[1].clientX,
      touches[0].clientY-touches[1].clientY
    )
    const isExcluded=(target:EventTarget|null)=>
      target instanceof Element&&Boolean(target.closest(EXCLUDED))
    const isContent=(target:EventTarget|null)=>
      target instanceof Node&&content.contains(target)
    const save=()=>{if(!athlete){try{localStorage.setItem(KEY,String(zoom))}catch{}}}
    const isDedicated=(target:EventTarget|null)=>
      athlete&&target instanceof Element&&Boolean(target.closest(ATHLETE_DEDICATED))
    const canZoom=(target:EventTarget|null)=>isContent(target)&&!isExcluded(target)&&!isDedicated(target)
    const reset=()=>{
      start=null
      ownGesture=false
      wasZooming=false
      apply(1)
      alignAthlete()
    }
    const begin=(event:TouchEvent)=>{
      if(event.touches.length!==2)return
      ownGesture=canZoom(event.target)&&(!athlete||Array.from(event.touches).every(t=>canZoom(t.target)))
      if(!ownGesture){start=null;return}
      const dist=distance(event.touches)
      if(dist>0)start={distance:dist,zoom}
    }
    const move=(event:TouchEvent)=>{
      if(event.touches.length<2)return
      // Prevent native viewport scaling anywhere in the athlete UI, including
      // gestures starting on the navbar or the dedicated zoom controls.
      // Do not stop propagation: the dedicated viewers still receive events.
      if(athlete&&event.cancelable)event.preventDefault()
      if(event.touches.length!==2||!ownGesture)return
      if(!start){
        const dist=distance(event.touches)
        if(dist>0)start={distance:dist,zoom}
        return
      }
      if(event.cancelable)event.preventDefault()
      const ratio=distance(event.touches)/start.distance
      if(Number.isFinite(ratio)){
        apply(start.zoom*ratio)
        wasZooming=true
      }
    }
    const end=(event:TouchEvent)=>{
      if(event.touches.length>=2)return
      if(wasZooming)save()
      start=null
      ownGesture=false
      wasZooming=false
    }
    const gesture=(event:Event)=>{
      if(!athlete&&(!isContent(event.target)||isExcluded(event.target)))return
      if(event.cancelable)event.preventDefault()
    }
    document.addEventListener('touchstart',begin,{passive:true,capture:true})
    document.addEventListener('touchmove',move,{passive:false,capture:true})
    document.addEventListener('touchend',end,{passive:true,capture:true})
    document.addEventListener('touchcancel',end,{passive:true,capture:true})
    document.addEventListener('gesturestart',gesture,{passive:false,capture:true})
    document.addEventListener('gesturechange',gesture,{passive:false,capture:true})
    if(athlete)window.addEventListener(RESET_ATHLETE,reset)
    return()=>{
      save()
      if(athlete)window.removeEventListener(RESET_ATHLETE,reset)
      content.style.zoom=''
      content.style.width=''
      content.style.maxWidth=''
      document.removeEventListener('touchstart',begin,true)
      document.removeEventListener('touchmove',move,true)
      document.removeEventListener('touchend',end,true)
      document.removeEventListener('touchcancel',end,true)
      document.removeEventListener('gesturestart',gesture,true)
      document.removeEventListener('gesturechange',gesture,true)
    }
  },[pathname])
  return null
}
