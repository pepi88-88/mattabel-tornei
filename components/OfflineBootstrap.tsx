'use client'
import {useEffect} from 'react'

// Registra il Service Worker per la navigazione offline. Gli aggiornamenti
// sono gestiti automaticamente da AppUpdateNotice quando non ci sono salvataggi in sospeso.
export default function OfflineBootstrap(){
 useEffect(()=>{
  if(!('serviceWorker' in navigator))return
  navigator.serviceWorker.register('/mattabel-offline-sw.js',{scope:'/',updateViaCache:'none'}).catch(()=>{})
 },[])
 return null
}
