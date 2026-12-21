'use client'

import * as React from 'react'
import useSWR from 'swr'
import StageImportDialog from '../../../components/StageImportDialog'
import BracketRankingsLauncher from '../../../components/BracketRankingsLauncher'
import { volatileDrafts } from '../../../lib/volatileDrafts'

type PlacementChange = { player_id:string; previous_position:number|null; position:number|null }
const placementNumber=(v:string|undefined):number|null => !v||v==='-'?null:Number(v)

/** Costante usata dalle API delle edizioni (la tua GET richiede tour_id) */
const TOUR_ID = 'GLOBAL'

type Edition = { id: string; name: string }
type Player  = { player_id: string; display_name: string }
type Stage   = { id: string; name: string; day: number; month: number; multiplier: number; total_teams: number }
type Tot     = { player_id: string; display_name: string; points_from_stages: number; delta_points: number; total_points: number }
type GlobalPlayer = { id: string; display_name: string }

const fetcher = (u: string) => fetch(u,{cache:'no-store'}).then(r => r.ok?r.json():null).catch(() => null)
const asNum = (v: any, d=0) => Number.isFinite(Number(v)) ? Number(v) : d
function rowPremiumClass(rank: number) {
  if (rank === 1) {
    return [
      'bg-[linear-gradient(90deg,rgba(255,145,0,0.38)_0%,rgba(255,145,0,0.20)_22%,rgba(255,145,0,0.08)_55%,rgba(0,0,0,0)_100%)]',
      'border-t border-orange-400/60',
      'shadow-[inset_0_1px_0_rgba(255,190,92,0.35)]',
    ].join(' ')
  }

  if (rank >= 2 && rank <= 8) {
    return [
      'bg-[linear-gradient(90deg,rgba(0,122,255,0.30)_0%,rgba(0,122,255,0.16)_24%,rgba(0,122,255,0.06)_55%,rgba(0,0,0,0)_100%)]',
      'border-t border-sky-500/30',
      'shadow-[inset_0_1px_0_rgba(125,190,255,0.10)]',
    ].join(' ')
  }

  return 'border-t border-neutral-800'
}

function totalCellClass(rank: number) {
  if (rank === 1) return 'text-orange-300'
  if (rank >= 2 && rank <= 8) return 'text-sky-300'
  return 'text-white'
}

function rankBadgeClass(rank: number) {
  if (rank === 1) {
    return 'bg-orange-500/20 text-orange-200 border border-orange-400/40'
  }
  if (rank >= 2 && rank <= 8) {
    return 'bg-sky-500/20 text-sky-200 border border-sky-400/30'
  }
  return 'bg-neutral-800 text-neutral-200 border border-neutral-700'
}
export default function ClassificaPage() {
  /* ------------------------ Stato base ------------------------ */
  const [importStageId,setImportStageId] = React.useState('')
  const [editingMultiplier,setEditingMultiplier]=React.useState('')
  const [pendingPlacementSaves,setPendingPlacementSaves] = React.useState(0)
  const [gender, setGender] = React.useState<'M'|'F'>('M')
  const [stageView, setStageView] = React.useState<'last'|'all'>('last')

// — legend-curve settings (per calcolo punti a video)
type ScoreCfg = { base:number; minLast:number; curvePercent:number }
type ScoreCfgSet = { S:ScoreCfg; M:ScoreCfg; L:ScoreCfg; XL:ScoreCfg }
const DEFAULT_SET: ScoreCfgSet = {
  S:{ base:100, minLast:10, curvePercent:100 },
  M:{ base:100, minLast:10, curvePercent:100 },
  L:{ base:100, minLast:10, curvePercent:100 },
  XL:{ base:100, minLast:10, curvePercent:100 },
}
const pickBucket = (n:number): keyof ScoreCfgSet => (n<=8?'S':n<=16?'M':n<=32?'L':'XL')
const pointsOfBucket = (pos:number, total:number, mult:number, set:ScoreCfgSet) => {
  const cfg = set[pickBucket(total)]
  if (total<=1) return Math.round(cfg.base * mult)
  const alpha = Math.max(0.01, cfg.curvePercent/100)
  const t = (total - pos) / (total - 1)
  const raw = cfg.minLast + (cfg.base - cfg.minLast) * Math.pow(t, alpha)
  return Math.round(raw * mult)
}

// carica i parametri della curva per calcolo punti in client
const { data: legendRes } = useSWR(
  `/api/ranking/legend-curve`,
  fetcher,
  { revalidateOnFocus:false }
)
const legendSet: ScoreCfgSet = legendRes?.settings ?? DEFAULT_SET



// Edizioni per GENERE (richiede tour_id)
const { data: edRes, mutate: refetchEd } = useSWR(
  `/api/ranking/editions?tour_id=${encodeURIComponent(TOUR_ID)}&gender=${gender}`,
  fetcher,
  { revalidateOnFocus:false }
)
const editions: Edition[] = edRes?.items ?? []
const [editionIdM, setEditionIdM] = React.useState('')
const [editionIdF, setEditionIdF] = React.useState('')

const editionId = gender === 'M' ? editionIdM : editionIdF

const setEditionId = (id:string) => {
  if (gender === 'M') {
    setEditionIdM(id)
  } else {
    setEditionIdF(id)
  }
}
React.useEffect(()=>{
  if (editions.length && !editionId) setEditionId(editions[0].id)
  if (!editions.length) setEditionId('')
},[editions, editionId])

// Giocatori / Tappe / Totali
const { data: plRes, mutate: refetchPlayers } = useSWR(
  editionId ? `/api/ranking/players?edition_id=${editionId}` : null,
  fetcher,
  { revalidateOnFocus:false }
)
const players: Player[] = plRes?.items ?? []
// set per controlli O(1)
const existingIds   = React.useMemo(() => new Set(players.map(p => p.player_id)), [players])
const existingNames = React.useMemo(() => new Set(players.map(p => normalizeName(p.display_name))), [players])

const { data: stRes, mutate: refetchStages } = useSWR(
  editionId ? `/api/ranking/stages?edition_id=${editionId}` : null,
  fetcher,
  { revalidateOnFocus:false }
)

const stages: Stage[] = stRes?.items ?? []

const { data: totRes, mutate: refetchTotals } = useSWR(
  editionId ? `/api/ranking/totals?edition_id=${editionId}` : null,
  fetcher,
  { revalidateOnFocus:false }
)
const totals: Tot[] = totRes?.items ?? []

// risultati piazzamenti salvati su Supabase (per riempire le select)
const { data: resRes, mutate: refetchResults } = useSWR(
  editionId ? `/api/ranking/stages/results?edition_id=${editionId}` : null,
  fetcher,
  { revalidateOnFocus:false }
)

  /* ------------------------ TOUR (crea/rinomina/elimina) ------------------------ */
 const [tourNameInput, setTourNameInput] = React.useState('')

const createEdition = async () => {

    const name = tourNameInput.trim()
    if (!name) return alert('Inserisci un nome tour')
    try {
      const r = await fetch('/api/ranking/editions', {
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body: JSON.stringify({ tour_id: TOUR_ID, gender, name })
      })
      if (!r.ok) throw new Error(await r.text())

      let newId = ''
      try {
        const j = await r.json().catch(()=>null)
        newId = j?.id || j?.item?.id || j?.data?.id || ''
      } catch {}

      const fresh = await refetchEd()
      const list: Edition[] = fresh?.items ?? []
      if (!newId) {
        const match = list.find(e => e.name.trim().toLowerCase() === name.toLowerCase())
        newId = match?.id || ''
      }
      if (newId) setEditionId(newId)
      setTourNameInput('')
    } catch (e:any) {
      alert('Errore creazione tour: ' + (e?.message || ''))
    }
  }

  const renameEdition = async () => {
    const name = tourNameInput.trim()
    if (!editionId) return alert('Seleziona un tour')
    if (!name) return alert('Inserisci il nuovo nome')
    try {
      const r = await fetch('/api/ranking/editions', {
        method:'PUT',
        headers:{'Content-Type':'application/json'},
        body: JSON.stringify({ edition_id: editionId, name })
      })
      if (!r.ok) throw new Error(await r.text())
      await refetchEd()
      setTourNameInput('')
    } catch (e:any) {
      alert('Errore rinomina tour: ' + (e?.message || ''))
    }
  }

  const deleteEdition = async () => {
    if (!editionId) return
    const cur = editions.find(e => e.id === editionId)
    if (!cur) return
    if (!confirm(`Eliminare il tour “${cur.name}”?\n⚠️ Saranno rimossi i giocatori, le tappe e i risultati collegati.`)) return
    try {
      const r = await fetch('/api/ranking/editions', {
        method:'DELETE',
        headers:{'Content-Type':'application/json'},
        body: JSON.stringify({ edition_id: editionId })
      })
      if (!r.ok) throw new Error(await r.text())
      await refetchEd()
      setEditionId('')
      setTourNameInput('')
      await Promise.all([refetchPlayers(), refetchStages(), refetchTotals()])
    } catch (e:any) {
      alert('Errore eliminazione tour: ' + (e?.message || ''))
    }
  }

  /* ------------------------ Aggiungi giocatore (autocomplete) ------------------------ */
  const [playerInput, setPlayerInput] = React.useState('')
  const [suggestions, setSuggestions] = React.useState<GlobalPlayer[]>([])
  const [suggestOpen, setSuggestOpen] = React.useState(false)
  const [isSearching, setIsSearching] = React.useState(false)

React.useEffect(() => {
  const q = playerInput.trim()
  if (!q) { setSuggestions([]); setSuggestOpen(false); return }

  const t = setTimeout(async () => {
    try {
      setIsSearching(true)
      const r = await fetch(`/api/players?search=${encodeURIComponent(q)}`, { cache:'no-store' })
      const j = await r.json().catch(()=>({}))
      const items: GlobalPlayer[] = j?.items ?? []

      setSuggestions(
        items
          .filter(gp =>
            !existingIds.has(gp.id) &&
            !existingNames.has(normalizeName(gp.display_name))
          )
          .slice(0, 12)
      )
      setSuggestOpen(true)
    } catch {
      setSuggestions([])
      setSuggestOpen(false)
    } finally {
      setIsSearching(false)
    }
  }, 220)

  return () => clearTimeout(t)
}, [playerInput, existingIds, existingNames])

function normalizeName(s: string) {
  return String(s || '')
    .trim()
    .replace(/\s+/g, ' ')                               // spazi multipli → singolo
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')   // rimuovi accenti
    .toLowerCase();
}
// blocco di sicurezza per evitare doppi click o inserimenti concorrenti
const addingIdsRef = React.useRef<Set<string>>(new Set())

const addPlayerById = async (p: GlobalPlayer) => {
  if (!editionId) { alert('Seleziona un tour'); return }

  // blocca doppi click sullo stesso ID
  if (addingIdsRef.current.has(p.id)) return

  // check duplicati su set O(1)
  if (existingIds.has(p.id) || existingNames.has(normalizeName(p.display_name))) {
    const existing = players.find(pl => pl.player_id === p.id)
                  || players.find(pl => normalizeName(pl.display_name) === normalizeName(p.display_name))!
    let posMsg = ''
    try {
      const idx = totalsSorted.findIndex(t => t.player_id === existing.player_id)
      if (idx >= 0) posMsg = ` alla posizione ${idx + 1}`
    } catch {}
    alert(`"${p.display_name}" è già presente${posMsg}.`)
    setPlayerInput(''); setSuggestions([]); setSuggestOpen(false)
    return
  }

  addingIdsRef.current.add(p.id)
  try {
    const r = await fetch('/api/ranking/players', {
      method:'POST',
      headers:{ 'Content-Type':'application/json' },
      body: JSON.stringify({ edition_id: editionId, player_id: p.id, display_name: p.display_name })
    })
    if (!r.ok) {
      const msg = await r.text()
      throw new Error(msg || 'Errore salvataggio')
    }

    // pulizia UI + refresh
    setPlayerInput(''); setSuggestions([]); setSuggestOpen(false)
    await Promise.all([refetchPlayers(), refetchTotals()])
  } catch (e:any) {
    // se lato server hai UNIQUE, qui intercetti 409 e mostri messaggio chiaro
    alert('Errore aggiunta giocatore: ' + (e?.message || ''))
  } finally {
    addingIdsRef.current.delete(p.id)
  }
}

  /* ------------------------ TAPPE inline + placements ------------------------ */
  const [stageForm, setStageForm] = React.useState({
    name: '',
    dateText: '',      // testo libero "gg/mm"
    multiplier: '1',
    total_teams: '8'
  })

  // mappa: stageId -> (player_id -> posizione | '-')
  const [placementsByStage, setPlacementsByStage] = React.useState<Record<string, Record<string,string>>>({})

  const placementsRef = React.useRef(placementsByStage)
  const pendingRef = React.useRef<Record<string,Record<string,PlacementChange>>>({})
  const attemptedRef = React.useRef<Record<string,PlacementChange[]>>({})
  const savingStages = React.useRef(new Set<string>())
  const saveTimers = React.useRef<Record<string,ReturnType<typeof setTimeout>>>({})
  const [placementErrors,setPlacementErrors] = React.useState<Record<string,string>>({})
  const [placementBusy,setPlacementBusy] = React.useState(0)
  const [discarding,setDiscarding] = React.useState(false)
  const discardingRef=React.useRef(false)

  function syncPending(stageId:string){
    const changes=pendingRef.current[stageId]
    const key='mattabel:ranking:pending:'+stageId
    if(changes&&Object.keys(changes).length)volatileDrafts.setItem(key,JSON.stringify(changes))
    else{delete pendingRef.current[stageId];volatileDrafts.removeItem(key)}
    setPendingPlacementSaves(Object.keys(pendingRef.current).length)
  }

  React.useEffect(()=>{
    if(resRes?.ok!==true||!Array.isArray(resRes.items))return
    const next:Record<string,Record<string,string>>={}
    for(const it of resRes.items)(next[it.stage_id] ||= {})[it.player_id]=String(it.position)
    for(const [sid,changes] of Object.entries(pendingRef.current)){
      for(const ch of Object.values(changes))(next[sid] ||= {})[ch.player_id]=ch.position===null?'-':String(ch.position)
    }
    placementsRef.current=next
    setPlacementsByStage(next)
  },[editionId,resRes?.ok,JSON.stringify(resRes?.items??null)])

  const addStage = async () => {
    if (!editionId) return alert('Seleziona un tour')

    const v = (stageForm.dateText || '').trim()
    const m = v.match(/^(\d{1,2})\s*[/\-.]\s*(\d{1,2})$/)
    if (!m) return alert('Data non valida. Usa il formato gg/mm (es. 05/08).')

    const day = Number(m[1])
    const month = Number(m[2])
    if (!(day >= 1 && day <= 31))  return alert('Giorno non valido (1–31).')
    if (!(month >= 1 && month <= 12)) return alert('Mese non valido (1–12).')

    const payload = {
      edition_id: editionId,
      name: (stageForm.name || '').trim(),
      day,
      month,
      multiplier: Number(stageForm.multiplier || 1),
      total_teams: Number(stageForm.total_teams || 0),
    }

    if (!payload.name || !payload.total_teams) {
      return alert('Compila Nome tappa e Totale squadre.')
    }

    const r = await fetch('/api/ranking/stages', {
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body: JSON.stringify(payload)
    })
    if (!r.ok) return alert('Errore creazione tappa: ' + await r.text())

    setStageForm({ name:'', dateText:'', multiplier:'1', total_teams:'8' })
    await refetchStages()
    await refetchTotals()
  }

  const changeMultiplier = async (stage:Stage) => {
    if(editingMultiplier||pendingPlacementSaves>0)return
    const value=window.prompt('Nuovo coefficiente per “'+stage.name+'” (es. 1,5):',String(stage.multiplier))
    if(value===null)return
    const raw=value.trim().replace(',','.')
    if(!/^\d+(?:\.\d{1,2})?$/.test(raw)||Number(raw)<=0||Number(raw)>9999.99){
      alert('Inserisci un coefficiente positivo con massimo due decimali.');return
    }
    const multiplier=Number(raw)
    if(multiplier===Number(stage.multiplier))return
    if(!window.confirm('Modificare il coefficiente di “'+stage.name+'” da x'+Number(stage.multiplier)+' a x'+multiplier+'? I punti della tappa saranno ricalcolati, senza cambiare i piazzamenti.'))return
    setEditingMultiplier(stage.id)
    try{
      const r=await fetch('/api/ranking/stages/multiplier',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({stage_id:stage.id,multiplier,expected_multiplier:Number(stage.multiplier)})})
      const j=await r.json().catch(()=>({}))
      if(!r.ok)throw new Error(j.error||'Modifica non riuscita')
      await Promise.all([refetchStages(),refetchTotals(),refetchResults()])
    }catch(e:any){alert(e.message||'Modifica non riuscita')}
    finally{setEditingMultiplier('')}
  }

  const deleteStage = async (stage_id: string, label:string) => {
    if (!confirm(`Eliminare la tappa "${label}"?`)) return
    const r = await fetch('/api/ranking/stages', {
      method:'DELETE', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ stage_id })
    })
    if (!r.ok) return alert('Errore eliminazione tappa: ' + await r.text())
    await refetchStages()
    await refetchTotals()
  }

// Each stage has one ordered writer. Send only explicitly edited cells.
async function flushPlacementStage(stageId:string){
  if(discardingRef.current||savingStages.current.has(stageId)||!pendingRef.current[stageId])return
  savingStages.current.add(stageId)
  setPlacementBusy(savingStages.current.size)
  setPlacementErrors(prev=>{const next={...prev};delete next[stageId];return next})
  try{
    while(pendingRef.current[stageId]){
      const current=pendingRef.current[stageId]
      const batch=attemptedRef.current[stageId]||Object.values(current).map(ch=>({...ch}))
      attemptedRef.current[stageId]=batch
      const r=await fetch('/api/ranking/stages/placements',{
        method:'PUT',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({stage_id:stageId,changes:batch}),
        signal:AbortSignal.timeout(15000)
      })
      const j=await r.json().catch(()=>null)
      if(!r.ok||j?.ok!==true)throw new Error(j?.error||'Salvataggio non riuscito. Riprova.')
      for(const sent of batch){
        const live=current[sent.player_id]
        if(!live)continue
        if(live.position===sent.position)delete current[sent.player_id]
        else current[sent.player_id]={...live,previous_position:sent.position}
      }
      delete attemptedRef.current[stageId]
      syncPending(stageId)
    }
    await Promise.all([refetchTotals(),refetchResults()])
  }catch(e:any){
    setPlacementErrors(prev=>({...prev,[stageId]:e?.message||'Salvataggio non riuscito.'}))
  }finally{
    savingStages.current.delete(stageId)
    setPlacementBusy(savingStages.current.size)
    if(pendingRef.current[stageId]&&!attemptedRef.current[stageId]){
      saveTimers.current[stageId]=setTimeout(()=>{delete saveTimers.current[stageId];void flushPlacementStage(stageId)},100)
    }
  }
}

const setPlacement=(stageId:string,playerId:string,value:string)=>{
  if(discardingRef.current||resRes?.ok!==true||!stages.some(s=>s.id===stageId))return
  const previous=placementNumber(placementsRef.current[stageId]?.[playerId])
  const position=placementNumber(value)
  if(previous===position)return
  const pending=pendingRef.current[stageId]||{}
  const existing=pending[playerId]
  pending[playerId]={player_id:playerId,previous_position:existing?existing.previous_position:previous,position}
  pendingRef.current[stageId]=pending
  const next={...placementsRef.current,[stageId]:{...(placementsRef.current[stageId]||{}),[playerId]:value}}
  placementsRef.current=next
  setPlacementsByStage(next)
  syncPending(stageId)
  if(saveTimers.current[stageId])clearTimeout(saveTimers.current[stageId])
  saveTimers.current[stageId]=setTimeout(()=>{delete saveTimers.current[stageId];void flushPlacementStage(stageId)},350)
}
const discardPendingPlacements=async()=>{
  if(discardingRef.current||savingStages.current.size||!window.confirm('Scartare le sole modifiche non confermate e ricaricare i piazzamenti dal server?'))return
  discardingRef.current=true;setDiscarding(true)
  try{
    for(const id of Object.keys(saveTimers.current)){clearTimeout(saveTimers.current[id]);delete saveTimers.current[id]}
    const fresh=await refetchResults()
    if(fresh?.ok!==true||!Array.isArray(fresh.items)){alert('Impossibile rileggere Supabase. Modifiche conservate.');return}
    for(const id of Object.keys(pendingRef.current)){
      delete pendingRef.current[id];delete attemptedRef.current[id];syncPending(id)
    }
    const next:Record<string,Record<string,string>>={}
    for(const it of fresh.items)(next[it.stage_id] ||= {})[it.player_id]=String(it.position)
    placementsRef.current=next;setPlacementsByStage(next);setPlacementErrors({})
  }finally{discardingRef.current=false;setDiscarding(false)}
}

// --- Calcolo punteggi & ordinamento (dopo aver caricato totals/stages/placements) ---
const pointsForPlayer = React.useCallback((playerId: string) => {
  let sum = 0
  for (const st of stages) {
    const cur = placementsByStage[st.id]?.[playerId]
    const pos = Number(cur)
    if (cur && cur !== '-' && Number.isFinite(pos)) {
      const pts = pointsOfBucket(
        pos,
        Number(st.total_teams || 0),
        Number(st.multiplier || 1),
        legendSet
      )
      sum += pts
    }
  }
  return sum
}, [stages, placementsByStage, legendSet])

const totalsWithComputed = React.useMemo(() => {
  return totals.map(t => ({
    ...t,
    client_total: pointsForPlayer(t.player_id),
  }))
}, [totals, pointsForPlayer])

// La vista filtra soltanto le colonne; non altera i punti o i piazzamenti.
const visibleStages = React.useMemo(() => stageView === 'all' ? stages : stages.slice(0, 1), [stages, stageView])

const totalsSorted = React.useMemo(() => {
  const best = (pid: string) => {
    let best = Infinity
    stages.forEach(st => {
      const v = placementsByStage[st.id]?.[pid]
      const n = Number(v)
      if (v && v !== '-' && Number.isFinite(n)) best = Math.min(best, n)
    })
    return best
  }

  return [...totalsWithComputed].sort((a, b) => {
    const t = Number(b.client_total || 0) - Number(a.client_total || 0) // 1) totale calcolato
    if (t) return t
    const ba = best(a.player_id)                                       // 2) miglior piazzamento
    const bb = best(b.player_id)
    if (ba !== bb) return ba - bb
    return a.display_name.localeCompare(b.display_name)                 // 3) alfabetico
  })
}, [totalsWithComputed, stages, placementsByStage])


  /* ------------------------ RENDER ------------------------ */
  return (
    <div className="mt-ranking-page p-2 sm:p-3 xl:p-6 space-y-6">
      <h1 className="mt-ranking-title">Classifica</h1>
      {pendingPlacementSaves>0&&<div role="status" className="card p-3 flex flex-wrap items-center gap-3">
        <span className={Object.keys(placementErrors).length?'text-amber-400':'text-neutral-300'}>{Object.keys(placementErrors).length?Object.values(placementErrors).join(' · '):'Salvataggio piazzamenti in corso…'}</span>
        {Object.keys(placementErrors).length>0&&<>
          <button className="btn btn-sm" disabled={placementBusy>0||discarding} onClick={()=>Object.keys(pendingRef.current).forEach(id=>void flushPlacementStage(id))}>Riprova</button>
          <button className="btn btn-sm" disabled={placementBusy>0||discarding} onClick={()=>void discardPendingPlacements()}>Rileggi dal server</button>
        </>}
      </div>}
      {importStageId && <StageImportDialog stageId={importStageId} onClose={()=>setImportStageId('')} onSaved={async()=>{await Promise.all([refetchPlayers(),refetchTotals(),refetchResults()])}}/>}
      {/* top: genere + link legenda */}
      <div className="mt-ranking-switch-row flex flex-wrap items-center gap-3">
        <div className="mt-ranking-gender inline-flex rounded-xl overflow-hidden border border-neutral-700">
          <button className={`px-3 py-2 text-sm ${gender==='M'?'bg-neutral-800 text-white':'bg-neutral-900 text-neutral-300'}`} disabled={pendingPlacementSaves>0} onClick={()=>setGender('M')}>Maschile</button>
          <button className={`px-3 py-2 text-sm ${gender==='F'?'bg-neutral-800 text-white':'bg-neutral-900 text-neutral-300'}`} disabled={pendingPlacementSaves>0} onClick={()=>setGender('F')}>Femminile</button>
        </div>
        <BracketRankingsLauncher />
        <a className="btn btn-outline btn-sm" href="/admin/classifica/legenda">Legenda punti</a>
      </div>

      {/* TOUR: select + azioni */}
      <div className="mt-ranking-tour card p-4 space-y-3">
        <div className="text-sm font-semibold">Tour</div>
        <div className="mt-ranking-tour-form flex flex-wrap items-center gap-2">
          <select className="input w-80" disabled={pendingPlacementSaves>0} value={editionId} onChange={e=>setEditionId(e.target.value)}>
            <option value="">— seleziona —</option>
            {editions.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
          </select>
          <input className="input w-72" placeholder="Nome tour (crea/rinomina)" value={tourNameInput} onChange={e=>setTourNameInput(e.target.value)} />
          <button className="btn" disabled={pendingPlacementSaves>0} onClick={createEdition}>Crea</button>
          <button className="btn" onClick={renameEdition} disabled={!editionId}>Rinomina</button>
          <button className="btn" onClick={deleteEdition} disabled={!editionId||pendingPlacementSaves>0}>Elimina</button>
        </div>
        <div className="text-xs text-neutral-500">Suggerimento: crea il tour, selezionalo nella tendina, poi rinominalo se serve.</div>
      </div>

      {/* AGGIUNGI GIOCATORE */}
      <div className="mt-ranking-add-player card p-4 space-y-3">
        <div className="text-sm font-semibold">Aggiungi giocatore</div>
        <div className="mt-ranking-player-search relative max-w-[560px]">
          <input
            className="input w-full"
            placeholder="Cerca un giocatore creato in “Crea giocatori”…"
            value={playerInput}
            onChange={(e)=>setPlayerInput(e.target.value)}
            onFocus={()=> playerInput.trim() && setSuggestOpen(true)}
          />
          {isSearching && (
            <div className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-neutral-400">…</div>
          )}
          {suggestOpen && suggestions.length>0 && (
            <div
              className="absolute z-20 mt-1 w-full bg-neutral-900 border border-neutral-800 rounded-xl max-h-72 overflow-auto shadow-lg"
              onMouseLeave={()=>setSuggestOpen(false)}
            >
              {suggestions.map(p => (
                <button
                  key={p.id}
                  className="w-full text-left px-3 py-2 text-sm hover:bg-neutral-800"
                  onClick={()=>addPlayerById(p)}
                >
                  {p.display_name}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="text-xs text-neutral-500">
          I suggerimenti vengono dalla tabella <code>players</code>. Se non trovi il nome, crealo prima in “Crea giocatori”.
        </div>
      </div>

      {/* AGGIUNGI TAPPA (inline) */}
      <div className="mt-ranking-add-stage card p-4 space-y-3">
        <div className="text-sm font-semibold">Aggiungi tappa</div>

        <div className="mt-ranking-stage-form grid gap-2 sm:grid-cols-[1fr_160px_120px_120px_auto] items-end">
          <div>
            <div className="text-xs text-neutral-400 mb-1">Nome tappa</div>
            <input
              className="input w-full"
              placeholder="Nome tappa"
              value={stageForm.name}
              onChange={e=>setStageForm(s=>({...s, name:e.target.value}))}
            />
          </div>

          <div>
            <div className="text-xs text-neutral-400 mb-1">Data (gg/mm)</div>
            <input
              className="input w-full"
              placeholder="es. 05/08"
              value={stageForm.dateText}
              onChange={e=>setStageForm(s=>({...s, dateText:e.target.value}))}
            />
          </div>

          <div>
            <div className="text-xs text-neutral-400 mb-1">Moltiplicatore</div>
            <input
              className="input w-full"
              placeholder="1"
              value={stageForm.multiplier}
              onChange={e=>setStageForm(s=>({...s, multiplier:e.target.value}))}
            />
          </div>

          <div>
            <div className="text-xs text-neutral-400 mb-1">Totale squadre</div>
            <input
              className="input w-full"
              placeholder="8"
              value={stageForm.total_teams}
              onChange={e=>setStageForm(s=>({...s, total_teams:e.target.value}))}
            />
          </div>

          <div>
            <button className="btn w-full" onClick={addStage} disabled={!editionId}>Aggiungi</button>
          </div>
        </div>
      </div>

         {/* CLASSIFICA TOTALE */}
      <div className="mt-ranking-table-card card p-0 overflow-hidden">
        <div className="mt-ranking-table-bar px-3 py-2 border-b border-neutral-800 flex items-center justify-between">
          <div className="text-sm font-semibold">Classifica totale</div>
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="rank-stage-view" className="text-xs text-neutral-300">Visualizza</label>
            <select id="rank-stage-view" className="input h-9 text-xs sm:text-sm w-auto"
              value={stageView} onChange={e => setStageView(e.target.value as 'last'|'all')}>
              <option value="last">Solo ultima tappa</option>
              <option value="all">Tutte le tappe</option>
            </select>
            <button className="btn btn-sm" onClick={()=>void Promise.all([refetchStages(),refetchPlayers(),refetchTotals(),refetchResults()])}>Aggiorna</button>
          </div>
        </div>

        <div className="mt-ranking-table-scroll p-3 overflow-x-auto">
          <table className="mt-ranking-table w-full text-sm">
            <thead className="text-xs uppercase opacity-70">
              <tr>
                <th className="text-left w-14">#</th>
                <th className="text-left">Giocatore</th>
                <th className="text-right w-24 pr-4">Totale</th>

                {/* Colonne TAPPE dinamiche */}
                {visibleStages.map((st, idx) => (
                  <th
                    key={st.id}
                    className={`mt-ranking-stage-header min-w-[160px] align-bottom ${idx >= 0 ? 'border-l border-neutral-800' : ''}`}
                  >
                    <div className={`mt-ranking-stage-heading ${stageView === 'last' && visibleStages.length === 1 ? 'mt-ranking-stage-single' : ''} flex flex-col items-center gap-1 py-1`}>
                      <div className="mt-ranking-stage-name font-medium">{st.name}</div>
                      <div className="mt-ranking-stage-date text-xs text-neutral-400">
                        {String(st.day).padStart(2,'0')}/{String(st.month).padStart(2,'0')}
                      </div>
                      <div className="mt-ranking-stage-meta text-[11px] text-neutral-500">
                        x{Number(st.multiplier).toFixed(2)} · {st.total_teams} sq
                      </div>
                      <button className="btn btn-xs mt-1 border border-orange-400/60 text-orange-300" disabled={!!editingMultiplier||pendingPlacementSaves>0||!resRes||!plRes} onClick={()=>setImportStageId(st.id)} title="Importa partecipanti o risultati da uno o due tornei">Importa da torneo</button>
                      <button className="btn btn-xs mt-1" disabled={!!editingMultiplier||pendingPlacementSaves>0} onClick={()=>changeMultiplier(st)} title="Modifica il coefficiente senza cambiare i piazzamenti">{editingMultiplier===st.id?'Salvataggio…':'Modifica coefficiente'}</button>
                      <button
                        disabled={!!editingMultiplier||pendingPlacementSaves>0}
                        className="mt-ranking-stage-remove btn btn-xs mt-1"
                        onClick={() => deleteStage(st.id, st.name)}
                        title="Elimina tappa"
                      >
                        Elimina
                      </button>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>

           <tbody>
  {totalsSorted.map((r, i) => (
    <tr
      key={r.player_id}
      className={rowPremiumClass(i + 1)}
    >
      <td className="py-1">
        <span
          className={`mt-ranking-position inline-flex min-w-[28px] h-7 items-center justify-center rounded-md text-sm font-semibold tabular-nums ${rankBadgeClass(i + 1)}`}
        >
          {i + 1}
        </span>
      </td>

      <td className="py-1 truncate">
        <div className="flex items-center gap-2">
          <span className="truncate">{r.display_name}</span>
          <button
            className="mt-ranking-remove-player btn btn-xs"
            disabled={pendingPlacementSaves>0}
            onClick={async () => {
              if (!editionId) return
              if (
                !confirm(
                  `Eliminare “${r.display_name}” dal tour? Saranno rimossi anche i suoi risultati.`
                )
              ) return

              try {
                const del = await fetch('/api/ranking/players', {
                  method: 'DELETE',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ edition_id: editionId, player_id: r.player_id })
                })
                if (!del.ok) throw new Error(await del.text())
                await Promise.all([refetchPlayers(), refetchTotals()])
              } catch (e: any) {
                alert('Errore eliminazione: ' + (e?.message || ''))
              }
            }}
          >
            Elimina
          </button>
        </div>
      </td>

    <td className={`py-1 text-right font-extrabold pl-3 pr-4 ${totalCellClass(i + 1)}`}>
  {new Intl.NumberFormat('it-IT', { maximumFractionDigits: 0 }).format(
    Number(r.client_total || 0)
  )}
</td>

      {visibleStages.map((st, idx2) => {
        const maxPos = Math.max(1, Number(st.total_teams || 0))
        const cur = placementsByStage[st.id]?.[r.player_id] ?? '-'
        const posNum = Number(cur)
        const pts =
          cur !== '-' && Number.isFinite(posNum)
            ? pointsOfBucket(
                posNum,
                maxPos,
                Number(st.multiplier || 1),
                legendSet
              )
            : ''

        return (
          <td
            key={`${st.id}-${r.player_id}`}
            className={`py-1 ${idx2 > 0 ? 'border-l border-neutral-800' : ''}`}
          >
            <div className="flex items-center justify-center gap-3">
              <div className="w-10 text-right tabular-nums">
                {pts !== '' ? pts : '—'}
              </div>

              <select
                className="input w-20 text-center px-0"
                value={cur}
                disabled={!!editingMultiplier||!!importStageId||discarding||resRes?.ok!==true}
                onChange={e => setPlacement(st.id, r.player_id, e.target.value)}
                title="Posizione"
              >
                <option value="-">-</option>
                {Array.from({ length: maxPos }, (_, n) => n + 1).map(n => (
                  <option key={n} value={String(n)}>
                    {n}
                  </option>
                ))}
              </select>
            </div>
          </td>
        )
      })}
    </tr>
  ))}

  {totalsSorted.length === 0 && (
    <tr>
      <td colSpan={3 + visibleStages.length} className="py-4 text-center text-neutral-500">
        Nessun dato
      </td>
    </tr>
  )}
</tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
