// app/atleta/classifica/ClassificaInner.tsx
'use client'

import * as React from 'react'
import useSWR from 'swr'
import AthleteProfile from './AthleteProfile'
import AthleteCompare from './AthleteCompare'

type Gender  = 'M' | 'F'
type Edition = { id: string; name: string }
type Player  = { player_id: string; display_name: string }
type Stage   = { id: string; name: string; day: number; month: number; multiplier: number; total_teams: number }

/** Legenda (curva) unica globale */
type ScoreCfg = { base:number; minLast:number; curvePercent:number }
type ScoreCfgSet = { S:ScoreCfg; M:ScoreCfg; L:ScoreCfg; XL:ScoreCfg }

// fetch helper
const fetcher = (u: string) => fetch(u, { cache:'no-store' }).then(r => r.json()).catch(()=>null)

// curve default (fallback UI)
const DEFAULT_SET: ScoreCfgSet = {
  S:{ base:100, minLast:10, curvePercent:100 },
  M:{ base:100, minLast:10, curvePercent:100 },
  L:{ base:100, minLast:10, curvePercent:100 },
  XL:{ base:100, minLast:10, curvePercent:100 },
}

const pickBucket = (n:number): keyof ScoreCfgSet => (n<=8?'S':n<=16?'M':n<=32?'L':'XL')
const pointsOfBucket = (pos:number, total:number, mult:number, set:ScoreCfgSet) => {
  const cfg = set[pickBucket(total)]
  if (!pos || pos<1 || total<1) return 0
  if (total<=1) return Math.round(cfg.base * mult)
  const alpha = Math.max(0.01, cfg.curvePercent/100)
  const t = (total - pos) / (total - 1)
  const raw = cfg.minLast + (cfg.base - cfg.minLast) * Math.pow(t, alpha)
  return Math.round(raw * mult)
}

// NB: il backend usa tour_id fisso "GLOBAL"
const TOUR_ID = 'GLOBAL'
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
/** Gas dinamico: 70% rendimento complessivo ponderato per punti massimi,
 * 30% media dei migliori ceil(n/2) rapporti per tappa, poi radice quadrata.
 * Nessun risultato è escluso dal rendimento complessivo. Non cambia la classifica.
 */
function calculateGas(earned: number, possible: number, performances: number[]): number | null {
  if (!Number.isFinite(earned) || !Number.isFinite(possible) || possible <= 0 || !performances.length) return null
  const clamp = (n: number) => Math.min(1, Math.max(0, n))
  const overall = clamp(earned / possible)
  const bestHalf = [...performances].sort((a, b) => b - a).slice(0, Math.ceil(performances.length / 2))
  const bestAverage = bestHalf.reduce((sum, ratio) => sum + clamp(ratio), 0) / bestHalf.length
  return Math.round(100 * Math.sqrt(0.7 * overall + 0.3 * bestAverage))
}

function GasThermometer({ percentage, stagesPlayed }: { percentage: number | null; stagesPlayed: number }) {
  const confidence = stagesPlayed <= 2 ? 'Provvisorio' : stagesPlayed <= 4 ? 'In consolidamento' : 'Consolidato'
  const value = percentage == null ? 0 : Math.min(100, Math.max(0, percentage))
  const color = value < 20 ? '#701313' :
                value < 40 ? '#a11b22' :
                value < 60 ? '#cc2830' :
                value < 80 ? '#ef4444' : '#ff7373'
  return (
    <div className="inline-flex items-center gap-2 min-w-[145px]"
      title={percentage == null ? 'Nessuna tappa disputata' : `Gas: ${percentage}% · ${confidence} (${stagesPlayed} tappe). 70% rendimento complessivo + 30% media della metà migliore delle tappe, con curva morbida.`}>
      <div className="relative flex-1 h-3 rounded-full border border-red-950 bg-neutral-800/90 min-w-[90px]" aria-hidden="true">
        <span className="absolute inset-y-[1px] left-[1px] rounded-full transition-[width] duration-300"
          style={{ width: `calc((100% - 2px) * ${value / 100})`, backgroundColor: color }} />
        <span className="absolute left-0 top-1/2 -translate-y-1/2 -translate-x-1/3 rounded-full w-4 h-4 border border-red-900/80 shadow-[0_0_0_2px_rgba(15,15,15,0.9)]"
          style={{ backgroundColor: color }} />
      </div>
      <span className="w-11 text-right text-xs font-bold tabular-nums text-red-200">
        {percentage == null ? '—' : `${percentage}%`}
      </span>
    </div>
  )
}

export default function ClassificaInner() {
  const [selectedPlayerId, setSelectedPlayerId] = React.useState<string | null>(null)
  const [comparisonPlayerId, setComparisonPlayerId] = React.useState<string | null>(null)
  const [showStageColumns, setShowStageColumns] = React.useState(false)
  // Zoom della sola tabella: resta stabile al rilascio e si azzera cambiando schermata.
  const [mobileZoom, setMobileZoom] = React.useState(0.65)
  const currentZoomRef = React.useRef(mobileZoom)
  const rankingTouchRef = React.useRef<HTMLDivElement>(null)
  const pinchStartRef = React.useRef<{distance:number; zoom:number} | null>(null)
  const dragStartRef = React.useRef<{x:number;y:number;left:number;top:number} | null>(null)
  const clampZoom = React.useCallback((n:number)=>Math.min(1.5, Math.max(0.35, Math.round(n*100)/100)),[])

  const resetZoom=React.useCallback(()=>{
    const next=window.matchMedia('(min-width: 640px) and (pointer: coarse)').matches?1:.65
    currentZoomRef.current=next
    setMobileZoom(next)
    pinchStartRef.current=null
    dragStartRef.current=null
    if(rankingTouchRef.current)rankingTouchRef.current.scrollLeft=0
    window.dispatchEvent(new Event('mattabel:reset-athlete-zoom'))
  },[])
  React.useEffect(()=>{
    resetZoom()
    // Reset when moving between list, profile and comparison (same URL).
  },[resetZoom,selectedPlayerId,comparisonPlayerId])
  React.useEffect(()=>{
    currentZoomRef.current=mobileZoom
  },[mobileZoom])
  React.useEffect(()=>{
    const el=rankingTouchRef.current
    if (!el) return
    const distance=(touches:TouchList)=>Math.hypot(
      touches[0].clientX-touches[1].clientX,
      touches[0].clientY-touches[1].clientY
    )
    const start=(event:TouchEvent)=>{
      if(event.touches.length===2){
        pinchStartRef.current={distance:distance(event.touches),zoom:currentZoomRef.current}
        dragStartRef.current=null
      }else if(event.touches.length===1){
        const touch=event.touches[0]
        dragStartRef.current={x:touch.clientX,y:touch.clientY,left:el.scrollLeft,top:window.scrollY}
      }
    }
    const move=(event:TouchEvent)=>{
      if(event.touches.length===2){
        if(!pinchStartRef.current){
          pinchStartRef.current={distance:distance(event.touches),zoom:currentZoomRef.current}
        }
        const start=pinchStartRef.current
        if(start.distance<=0)return
        // La tabella stessa gestisce il gesto, non il browser.
        event.preventDefault()
        setMobileZoom(clampZoom(start.zoom*distance(event.touches)/start.distance))
      }else if(event.touches.length===1 && dragStartRef.current){
        // Con touch-action:none sulla tabella, manteniamo sia lo
        // scorrimento orizzontale sia quello verticale con un dito.
        if(!(event.target instanceof Element) || !event.target.closest('.ranking-mobile-zoom'))return
        const touch=event.touches[0],from=dragStartRef.current
        event.preventDefault()
        el.scrollLeft=from.left+from.x-touch.clientX
        window.scrollTo(window.scrollX,from.top+from.y-touch.clientY)
      }
    }
    const end=(event:TouchEvent)=>{
      if(event.touches.length<2)pinchStartRef.current=null
      if(event.touches.length===0)dragStartRef.current=null
    }
    el.addEventListener('touchstart',start,{passive:true})
    el.addEventListener('touchmove',move,{passive:false})
    el.addEventListener('touchend',end)
    el.addEventListener('touchcancel',end)
    return ()=>{
      el.removeEventListener('touchstart',start)
      el.removeEventListener('touchmove',move)
      el.removeEventListener('touchend',end)
      el.removeEventListener('touchcancel',end)
    }
  },[clampZoom,selectedPlayerId])
  const [gender, setGender] = React.useState<Gender>(() =>
    ((typeof window !== 'undefined' && (localStorage.getItem('ath:lastGender') as Gender|null)) || 'M')
  )
  React.useEffect(()=>{ if (typeof window!=='undefined') localStorage.setItem('ath:lastGender', gender) },[gender])

  // --- Legenda (curva unica) ---
  const { data: legendRes } = useSWR('/api/ranking/legend-curve', fetcher, { revalidateOnFocus:false })
  const legendSet: ScoreCfgSet = legendRes?.settings ?? DEFAULT_SET

  // --- Edizioni per GENERE ---
  const { data: edRes } = useSWR(
    `/api/ranking/editions?tour_id=${encodeURIComponent(TOUR_ID)}&gender=${gender}`,
    fetcher, { revalidateOnFocus:false }
  )
  const editions: Edition[] = edRes?.items ?? []

  const [editionId, setEditionId] = React.useState('')

  // ogni volta che cambiano GENERE o LISTA edizioni => punta alla PRIMA
  React.useEffect(()=>{
    if (editions.length) {
      setEditionId(editions[0].id)
    } else {
      setEditionId('')
    }
  }, [gender, editions.map(e=>e.id).join(',')])

  // --- Dati dell’edizione selezionata ---
  const { data: plRes } = useSWR(
    editionId ? `/api/ranking/players?edition_id=${editionId}` : null, fetcher, { revalidateOnFocus:false }
  )
  const players: Player[] = plRes?.items ?? []

  const { data: stRes } = useSWR(
    editionId ? `/api/ranking/stages?edition_id=${editionId}` : null, fetcher, { revalidateOnFocus:false }
  )
  const stages: Stage[] = stRes?.items ?? []

  // risultati salvati (posizioni per (stage,player))
  const { data: resRes } = useSWR(
    editionId ? `/api/ranking/stages/results?edition_id=${editionId}` : null, fetcher, { revalidateOnFocus:false }
  )

  // mappa veloce: stageId -> (playerId -> posizione)
  const placementsByStage = React.useMemo(()=>{
    const m: Record<string, Record<string, number>> = {}
    const items: Array<{stage_id:string; player_id:string; position:number}> = resRes?.items || []
    for (const it of items) {
      if (!m[it.stage_id]) m[it.stage_id] = {}
      m[it.stage_id][it.player_id] = Number(it.position)
    }
    return m
  }, [resRes?.items ? JSON.stringify(resRes.items) : ''])

  // --- calcolo totale per player in base alla curva e alle tappe ---
  const pointsForPlayer = React.useCallback((pid: string) => {
    let sum = 0
    for (const st of stages) {
      const pos = placementsByStage[st.id]?.[pid] ?? 0
      if (pos>0) {
        sum += pointsOfBucket(
          pos,
          Number(st.total_teams || 0),
          Number(st.multiplier || 1),
          legendSet
        )
      }
    }
    return sum
  }, [stages, placementsByStage, legendSet])

  // Gas dinamico sulle sole tappe disputate; i punti stagionali restano invariati.
  const gasForPlayer = React.useCallback((pid: string) => {
    let participated = 0
    let possible = 0
    let earned = 0
    const performances: number[] = []
    for (const st of stages) {
      const pos = placementsByStage[st.id]?.[pid] ?? 0
      const total = Number(st.total_teams || 0)
      if (!Number.isFinite(pos) || !Number.isFinite(total) || pos < 1 || total < 1 || pos > total) continue
      const mult = Number(st.multiplier || 1)
      participated++
      const points = pointsOfBucket(pos, total, mult, legendSet)
      const maximum = pointsOfBucket(1, total, mult, legendSet)
      if (!Number.isFinite(points) || !Number.isFinite(maximum) || maximum <= 0) continue
      earned += points
      possible += maximum
      performances.push(points / maximum)
    }
    return {
      stagesPlayed: participated,
      gas: calculateGas(earned, possible, performances),
    }
  }, [stages, placementsByStage, legendSet])

  // ordinamento: totale desc, miglior piazzamento asc, nome asc
  const rows = React.useMemo(()=>{
    const bestPlacementOf = (pid:string) => {
      let best = Infinity
      for (const st of stages) {
        const p = placementsByStage[st.id]?.[pid]
        if (p && p < best) best = p
      }
      return best
    }

    const out = players.map(p => ({
      player_id: p.player_id,
      name: p.display_name,
      total: pointsForPlayer(p.player_id),
      best: bestPlacementOf(p.player_id),
      ...gasForPlayer(p.player_id)
    }))
    out.sort((a,b)=>{
      const t = b.total - a.total
      if (t) return t
      if (a.best !== b.best) return a.best - b.best
      return a.name.localeCompare(b.name, 'it')
    })
    return out
  }, [players, stages, placementsByStage, pointsForPlayer, gasForPlayer])

  

  const selected = rows.find(r=>r.player_id===selectedPlayerId)
  if (selected) {
    const historyFor = (playerId:string) => stages.flatMap(st=>{
      const position = placementsByStage[st.id]?.[playerId] ?? 0
      if (position < 1 || position > Number(st.total_teams)) return []
      return [{id:st.id,name:st.name,day:st.day,month:st.month,position,totalTeams:Number(st.total_teams),points:pointsOfBucket(position,Number(st.total_teams),Number(st.multiplier||1),legendSet)}]
    }).sort((a,b)=>((b.month+3)%12)-((a.month+3)%12)||b.day-a.day)
    const candidates=rows.map((r,i)=>({id:r.player_id,name:r.name,rank:i+1})).filter(r=>r.id!==selected.player_id)
    const second=rows.find(r=>r.player_id===comparisonPlayerId && r.player_id!==selected.player_id)
    const summary=(r:typeof selected)=>({id:r.player_id,name:r.name,rank:rows.indexOf(r)+1,total:r.total,gas:r.gas,history:historyFor(r.player_id)})
    const onCompare=(id:string)=>{setComparisonPlayerId(id);window.scrollTo({top:0})}
    if(second) return <AthleteCompare first={summary(selected)} second={summary(second)}
      edition={editions.find(e=>e.id===editionId)?.name||''} gender={gender}
      candidates={candidates.filter(r=>r.id!==second.player_id)} onSelect={onCompare}
      onBack={()=>{setComparisonPlayerId(null);window.scrollTo({top:0})}}/>
    return <AthleteProfile key={editionId+':'+selected.player_id} playerId={selected.player_id}
      name={selected.name} edition={editions.find(e=>e.id===editionId)?.name||''} editionId={editionId}
      gender={gender} rank={rows.indexOf(selected)+1} total={selected.total} gas={selected.gas}
      history={historyFor(selected.player_id)} candidates={candidates} onCompare={onCompare} onBack={()=>{setSelectedPlayerId(null);setComparisonPlayerId(null)}} />
  }

  // ------------------------ RENDER ------------------------
  return (
    <div className="mt-athlete-standing-page px-3 py-5 sm:p-6">
      <div className={`mx-auto space-y-5 ${showStageColumns ? 'w-full max-w-[1400px]' : 'w-full sm:w-fit max-w-full'}`}>
      {/* Filtri e classifica condividono lo stesso contenitore centrato. */}
      <div className="mt-athlete-ranking-filters flex flex-wrap items-center gap-3">
        <div className="inline-flex rounded-xl overflow-hidden border border-neutral-700">
          <button
            className={`px-3 py-2 text-sm ${gender==='M'?'bg-neutral-800 text-white':'bg-neutral-900 text-neutral-300'}`}
            onClick={()=>setGender('M')}
          >
            Maschile
          </button>
          <button
            className={`px-3 py-2 text-sm ${gender==='F'?'bg-neutral-800 text-white':'bg-neutral-900 text-neutral-300'}`}
            onClick={()=>setGender('F')}
          >
            Femminile
          </button>
        </div>
        <select className="input w-full sm:w-80 max-w-full" value={editionId} onChange={e=>setEditionId(e.target.value)}>
          {editions.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
        </select>
      </div>

           {/* Card classifica */}
      <div className="mt-athlete-ranking-card card p-0 overflow-hidden w-full">
        <div className="px-4 py-3 border-b border-neutral-800 flex flex-wrap items-center justify-between gap-3 bg-neutral-950/60">
          <div className="text-base font-semibold tracking-wide">Classifica</div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="mt-athlete-ranking-zoom-controls sm:hidden items-center gap-1" aria-label="Zoom classifica">
              <button type="button" className="btn btn-xs" aria-label="Riduci zoom della classifica"
                onClick={()=>setMobileZoom(v=>clampZoom(v-0.1))}>−</button>
              <button type="button" className="btn btn-xs min-w-[45px] text-center text-xs tabular-nums" onClick={resetZoom}
                aria-label="Ripristina zoom classifica" title="Ripristina zoom di base">{Math.round(mobileZoom*100)}%</button>
              <button type="button" className="btn btn-xs" aria-label="Aumenta zoom della classifica"
                onClick={()=>setMobileZoom(v=>clampZoom(v+0.1))}>+</button>
            </div>
          <button type="button" className="btn btn-sm btn-outline"
            onClick={() => setShowStageColumns(value => !value)}
            aria-expanded={showStageColumns}>
            {showStageColumns ? 'Nascondi punti delle tappe' : 'Mostra punti delle tappe'}
          </button>
          </div>
        </div>

        {/* Una sola tabella, con gli stessi allineamenti su PC e cellulare.
            Sul telefono si può pizzicare per cambiare zoom, senza ritorno automatico. */}
        <div ref={rankingTouchRef} className="mt-athlete-ranking-scroll p-2 sm:p-4 overflow-x-auto">
          <div className={`ranking-mobile-zoom ${showStageColumns ? 'ranking-mobile-expanded' : ''}`} style={{'--ranking-zoom':mobileZoom} as React.CSSProperties}>
          <table className="w-max table-auto text-sm">
           <thead className="text-xs uppercase">
              <tr>
                <th className="text-left w-12">#</th>
                <th className="text-left pr-3 whitespace-nowrap">Giocatore</th>
                <th className="text-right w-[72px] pr-2">Totale</th>

                {!showStageColumns && <>
                  <th className="text-center w-[60px]">Tappe</th>
                  <th className="text-center w-[175px] min-w-[175px]" title="Indice di rendimento: 70% tutte le tappe + 30% metà migliore, con curva morbida. Non modifica i punti.">Gas</th>
                </>}
                {showStageColumns && stages.map((st, idx)=>(
                 <th key={st.id} className={`min-w-[120px] align-bottom border-l border-neutral-800`}>
                    <div className="flex flex-col items-center gap-1 py-1">
                      <div className="font-medium">{st.name}</div>
                      <div className="text-xs text-neutral-400">
                        {String(st.day).padStart(2,'0')}/{String(st.month).padStart(2,'0')}
                      </div>
                      <div className="text-[11px] text-neutral-500">x{Number(st.multiplier).toFixed(2)} · {st.total_teams} sq</div>
                    </div>
                  </th>
                ))}
              </tr>
              {showStageColumns && stages.length>0 && (
                <tr className="text-neutral-400">
                  <th /><th /><th />
                  {stages.map(st=>(
                    <th key={st.id} className="py-1 border-l border-neutral-800">
                      <div className="grid grid-cols-2 w-24 mx-auto">
                        <span className="text-left">POS</span>
                        <span className="text-right">PTS</span>
                      </div>
                    </th>
                  ))}
                </tr>
              )}
            </thead>

            <tbody>
             {rows.map((r, i)=>(
  <tr key={r.player_id} className={rowPremiumClass(i + 1)}>
    <td className="py-2">
      <span
        className={`inline-flex min-w-[28px] h-7 items-center justify-center rounded-md text-sm font-semibold tabular-nums ${rankBadgeClass(i + 1)}`}
      >
        {i + 1}
      </span>
    </td>

    <td className="py-2 whitespace-nowrap pr-3 font-medium" title={r.name}>
      <button type="button" onClick={()=>{setComparisonPlayerId(null);setSelectedPlayerId(r.player_id);window.scrollTo({top:0})}} className="text-left underline decoration-dotted underline-offset-4 hover:text-orange-300 focus-visible:outline focus-visible:outline-orange-400" aria-label={`Apri profilo di ${r.name}`}>{r.name}</button>
    </td>

    <td className={`py-2 text-right font-extrabold pr-2 tabular-nums ${totalCellClass(i + 1)}`}>
      {new Intl.NumberFormat('it-IT', { maximumFractionDigits: 0 }).format(r.total)}
    </td>

                  {!showStageColumns && <>
                    <td className="py-2 text-center tabular-nums">{r.stagesPlayed}</td>
                    <td className="py-2 px-3"><div className="flex justify-center"><GasThermometer percentage={r.gas} stagesPlayed={r.stagesPlayed} /></div></td>
                  </>}
                  {showStageColumns && stages.map((st, idx2)=>{
                    const pos = placementsByStage[st.id]?.[r.player_id] ?? 0
                    const pts = pos ? pointsOfBucket(pos, Number(st.total_teams||0), Number(st.multiplier||1), legendSet) : 0
                    return (
                     <td
  key={`${st.id}-${r.player_id}`}
  className={`py-2 ${idx2 > 0 ? 'border-l border-neutral-800/80' : ''}`}
>
  <div className="grid grid-cols-2 items-center w-24 mx-auto">
    <div className="w-12 tabular-nums text-left text-neutral-200">{pos || '—'}</div>
    <div className="w-12 tabular-nums text-right text-neutral-100">{pts ? pts : '—'}</div>
  </div>
</td>
                    )
                  })}
                </tr>
              ))}

              {rows.length===0 && (
                <tr>
                  <td colSpan={3 + (showStageColumns ? stages.length : 2)} className="py-4 text-center text-neutral-500">
                    Nessun dato
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          </div>
        </div>

      </div>
      </div>
    </div>
  )
}
