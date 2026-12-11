'use client'

import {useCallback,useEffect,useRef,useState} from 'react'
import {hasUnsavedChanges} from '../lib/volatileDrafts'
import {canAutoUpdate} from '../lib/appUpdatePolicy'

const VERSION_KEY='mattabel:app:version'
const UPDATE_PARAM='_mt_update'
const CHECK_INTERVAL=5*60*1000
const RETRY_INTERVAL=5000
const RELOAD_BACKOFF=60_000

function isInstalledApp(){
  if(typeof window==='undefined')return false
  return window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches ||
    Boolean((navigator as Navigator & {standalone?:boolean}).standalone)
}

function isStaffPage(){
  return /^\/(admin|coach)(\/|$)/.test(window.location.pathname)
}

function isEditing(){
  const el=document.activeElement
  return el instanceof HTMLElement && (el.isContentEditable || el.matches('input:not([type=button]):not([type=checkbox]):not([type=radio]),textarea,select'))
}

function safeStorageSet(key:string,value:string){
  try{localStorage.setItem(key,value)}catch{}
}

function allowed(lastActivity:number){
  return canAutoUpdate({
    online:navigator.onLine,
    visible:document.visibilityState==='visible',
    unsaved:hasUnsavedChanges(),
    staff:isStaffPage(),
    editing:isEditing(),
    idleMs:Date.now()-lastActivity,
  })
}

async function activateWaitingWorker(){
  if(!('serviceWorker' in navigator))return
  const registration=await navigator.serviceWorker.getRegistration('/')
  if(!registration)return
  await Promise.race([
    registration.update().catch(()=>{}),
    new Promise<void>(resolve=>window.setTimeout(resolve,3000)),
  ])
  const waiting=registration.waiting
  if(!waiting || !navigator.serviceWorker.controller)return
  await new Promise<void>(resolve=>{
    let timer:number
    const done=()=>{
      window.clearTimeout(timer)
      navigator.serviceWorker.removeEventListener('controllerchange',done)
      resolve()
    }
    navigator.serviceWorker.addEventListener('controllerchange',done)
    timer=window.setTimeout(done,8000)
    waiting.postMessage({type:'MATTABEL_ACTIVATE_UPDATE'})
  })
}

export default function AppUpdateNotice({buildVersion}:{buildVersion:string}){
  const [available,setAvailable]=useState('')
  const [busy,setBusy]=useState(false)
  const [pending,setPending]=useState(false)
  const checking=useRef(false)
  const applying=useRef(false)
  const lastActivity=useRef(0)
  const latestRef=useRef('')
  const latestCheckedAt=useRef(0)

  useEffect(()=>{
    // Record the actual loaded build, never merely the version requested by a reload.
    if(!buildVersion || buildVersion==='local-development')return
    safeStorageSet(VERSION_KEY,buildVersion)
    const url=new URL(window.location.href)
    if(url.searchParams.get(UPDATE_PARAM)===buildVersion){
      url.searchParams.delete(UPDATE_PARAM)
      window.history.replaceState(window.history.state,'',url.toString())
    }
    const activity=()=>{lastActivity.current=Date.now()}
    for(const name of ['pointerdown','keydown','input'])window.addEventListener(name,activity,true)
    return()=>{for(const name of ['pointerdown','keydown','input'])window.removeEventListener(name,activity,true)}
  },[buildVersion])

  const check=useCallback(async()=>{
    if(!isInstalledApp()||checking.current||!navigator.onLine||document.visibilityState!=='visible')return
    checking.current=true
    try{
      const response=await fetch('/api/app-version?ts='+Date.now(),{
        cache:'no-store',headers:{'Cache-Control':'no-cache, no-store'},
      })
      if(!response.ok)return
      const data=await response.json()
      const next=typeof data?.version==='string'?data.version:''
      if(!next||next==='local-development'||!buildVersion||buildVersion==='local-development')return
      latestRef.current=next===buildVersion?'':next
      latestCheckedAt.current=Date.now()
      setAvailable(latestRef.current)
      setPending(Boolean(latestRef.current)&&hasUnsavedChanges())
    }catch{
      // Offline: keep the current build and wait for reconnection.
    }finally{
      checking.current=false
    }
  },[buildVersion])

  const applyUpdate=useCallback(async()=>{
    const version=latestRef.current
    if(!version||applying.current||!isInstalledApp())return
    if(!allowed(lastActivity.current)){
      setPending(hasUnsavedChanges())
      return
    }
    // Require a recent successful network check, especially after offline use.
    if(Date.now()-latestCheckedAt.current>CHECK_INTERVAL){void check();return}
    const retryKey='mattabel:app:reload:'+version
    try{
      const last=Number(sessionStorage.getItem(retryKey)||0)
      if(Date.now()-last<RELOAD_BACKOFF)return
    }catch{}
    applying.current=true
    setBusy(true)
    setPending(false)
    try{
      await activateWaitingWorker().catch(()=>{})
      // A staff member can start editing while the worker is preparing.
      if(version!==latestRef.current||!allowed(lastActivity.current))return
      try{sessionStorage.setItem(retryKey,String(Date.now()))}catch{}
      const url=new URL(window.location.href)
      url.searchParams.set(UPDATE_PARAM,version)
      // Unique navigation URL forces fresh HTML; the new build clears the flag.
      window.location.replace(url.toString())
    }finally{
      applying.current=false
      setBusy(false)
    }
  },[check])

  useEffect(()=>{
    void check()
    const resume=()=>{if(document.visibilityState==='visible')void check()}
    document.addEventListener('visibilitychange',resume)
    window.addEventListener('online',resume)
    window.addEventListener('focus',resume)
    window.addEventListener('pageshow',resume)
    const interval=window.setInterval(()=>void check(),CHECK_INTERVAL)
    return()=>{
      document.removeEventListener('visibilitychange',resume)
      window.removeEventListener('online',resume)
      window.removeEventListener('focus',resume)
      window.removeEventListener('pageshow',resume)
      window.clearInterval(interval)
    }
  },[check])

  useEffect(()=>{
    if(!available)return
    void applyUpdate()
    const retry=window.setInterval(()=>void applyUpdate(),RETRY_INTERVAL)
    return()=>window.clearInterval(retry)
  },[available,applyUpdate])

  useEffect(()=>{
    const beforeUnload=(event:BeforeUnloadEvent)=>{if(hasUnsavedChanges()){event.preventDefault();event.returnValue=''}}
    const beforeNav=(event:Event)=>{
      if(!hasUnsavedChanges())return
      event.preventDefault()
      event.stopImmediatePropagation()
      window.alert('Ci sono modifiche non ancora salvate su Supabase. Attendi il salvataggio o verifica la connessione prima di cambiare pagina.')
    }
    window.addEventListener('beforeunload',beforeUnload)
    window.addEventListener('mattabel:before-admin-nav',beforeNav,true)
    return()=>{
      window.removeEventListener('beforeunload',beforeUnload)
      window.removeEventListener('mattabel:before-admin-nav',beforeNav,true)
    }
  },[])

  // Legacy local drafts are intentionally ignored, not replayed or erased.
  // Live unsaved changes remain protected until their existing sync completes.
  if(!available||(!pending&&!busy))return null
  return <aside className="fixed bottom-4 left-3 right-3 z-[99999] mx-auto max-w-md rounded-xl border border-sky-600 bg-slate-950 px-4 py-2 text-sm text-slate-100 shadow-lg" role="status" aria-live="polite">
    {pending?'Aggiornamento automatico in attesa del salvataggio dei dati.':'Aggiornamento automatico Mattabel…'}
  </aside>
}
