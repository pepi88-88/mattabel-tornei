// app/admin/classifica/legenda/page.tsx
'use client'

import * as React from 'react'
import { useSWRConfig } from 'swr'

type ScoreCfg = { base:number; minLast:number; curvePercent:number }
type ScoreCfgSet = { S:ScoreCfg; M:ScoreCfg; L:ScoreCfg; XL:ScoreCfg }

const DEFAULT_SET: ScoreCfgSet = {
  S: { base:100, minLast:10, curvePercent:100 },
  M: { base:100, minLast:10, curvePercent:100 },
  L: { base:100, minLast:10, curvePercent:100 },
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

/* API helpers */
async function apiGetSettings() {
  const r = await fetch('/api/ranking/legend-curve?ts=' + Date.now(), { cache: 'no-store' })
  const j = await r.json()
  if (!r.ok || j?.ok !== true || !j?.settings || !(['S','M','L','XL'] as const).every(k => j.settings[k] && ['base','minLast','curvePercent'].every(field => typeof j.settings[k][field] === 'number' && Number.isFinite(j.settings[k][field])))) throw new Error(j?.error || 'Impossibile leggere le impostazioni salvate.')
  return j as { ok:true; settings: ScoreCfgSet }
}
async function apiSaveSettings(settings: ScoreCfgSet) {
  const r = await fetch('/api/ranking/legend-curve', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ settings, totalsFrom: 2, totalsTo: 64 }),
  })
  const j = await r.json()
  if (!r.ok || j?.ok !== true) throw new Error(j?.error || 'Salvataggio non riuscito.')
  return j
}


export default function LegendAdminPage() {
  const { mutate } = useSWRConfig()
  const [setCfg, setSetCfg] = React.useState<ScoreCfgSet>(DEFAULT_SET)
  const [loaded, setLoaded] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const [message, setMessage] = React.useState('')
  const savingRef = React.useRef(false)
  const [totalTeams, setTotalTeams] = React.useState<number>(8)
  const [multiplier, setMultiplier] = React.useState<number>(1)

  React.useEffect(()=>{
    let alive = true
    apiGetSettings()
      .then(j => { if (alive) { setSetCfg(j.settings); setLoaded(true) } })
      .catch(()=>{ if (alive) setMessage('Impossibile leggere i valori salvati. Ricarica la pagina prima di modificarli.') })
    return ()=>{ alive = false }
  },[])

  const legend = React.useMemo(()=>{
    if (!totalTeams || totalTeams < 1) return []
    return Array.from({length: totalTeams}, (_,i)=>({
      pos: i+1, pts: pointsOfBucket(i+1, totalTeams, multiplier, setCfg)
    }))
  },[totalTeams, multiplier, setCfg])

  return (
    <div className="mt-legend-page p-6 space-y-6">
      {/* Tabs */}
      <div className="mt-legend-tabs flex items-center gap-2">
        <a className="btn btn-outline btn-sm" href="/admin/classifica">Classifica</a>
        <span className="btn btn-primary btn-sm border-2 border-primary ring-2 ring-primary/30">
          Legenda punti
        </span>
      </div>

      {/* Preview parametri */}
      <div className="mt-legend-preview card p-4 space-y-3">
        <div className="flex items-center gap-3">
          <div className="w-40 text-sm text-neutral-400">Totale squadre</div>
          <input
            className="input w-40" type="number" min={2} max={128}
            value={totalTeams} onChange={e=>setTotalTeams(Math.max(2, Number(e.target.value)||0))}
          />
        </div>
        <div className="flex items-center gap-3">
          <div className="w-40 text-sm text-neutral-400">Moltiplicatore (preview)</div>
          <input
            className="input w-40" type="number" step="0.01" min={0}
            value={multiplier} onChange={e=>setMultiplier(Math.max(0, Number(e.target.value)||0))}
          />
        </div>
        <div className="text-xs text-neutral-500">
          Questi valori sono solo per la <b>preview</b>. Il moltiplicatore reale si imposta per tappa nella pagina Classifica.
        </div>
      </div>

      {/* Legenda calcolata: opens only when requested */}
      <details className="mt-legend-calculated card p-4">
        <summary className="mt-legend-summary">Legenda calcolata <span className="mt-legend-hint">Mostra / nascondi tabella</span></summary>
        <div className="mt-legend-calculated-content">
        {legend.length === 0 ? (
          <div className="text-sm text-neutral-500">Imposta un numero di squadre valido.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="text-sm">
              <thead className="text-neutral-400">
                <tr><th className="text-left pr-4">Pos</th><th className="text-left">Punti</th></tr>
              </thead>
              <tbody>
                {legend.map(r => (
                  <tr key={r.pos}><td className="py-1 pr-4">{r.pos}</td><td className="py-1">{r.pts}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        </div>
      </details>

      {/* Parametri S/M/L/XL */}
      <div className="mt-legend-parameters card p-4 space-y-3">
        <div className="font-medium">Parametri di calcolo (S/M/L/XL)</div>

        {(['S','M','L','XL'] as (keyof ScoreCfgSet)[]).map(k=>(
          <div key={k} className="mt-legend-parameter-row grid grid-cols-4 gap-3 items-end border-t border-neutral-800 pt-3 mt-3">
            <div className="font-medium">
              {k==='S' ? '1–8 squadre'
               : k==='M' ? '9–16 squadre'
               : k==='L' ? '17–32 squadre'
               : '33+ squadre'}
            </div>
            <div>
              <div className="text-xs mb-1">Punteggio 1° (BASE)</div>
              <input className="input w-full" type="number"
                disabled={!loaded || saving}
                value={setCfg[k].base}
                onChange={e=>setSetCfg({...setCfg, [k]: {...setCfg[k], base: Number(e.target.value)}})} />
            </div>
            <div>
              <div className="text-xs mb-1">Punteggio ultimo (MIN_LAST)</div>
              <input className="input w-full" type="number"
                disabled={!loaded || saving}
                value={setCfg[k].minLast}
                onChange={e=>setSetCfg({...setCfg, [k]: {...setCfg[k], minLast: Number(e.target.value)}})} />
            </div>
            <div>
              <div className="text-xs mb-1">Curvatura %</div>
              <input className="input w-full" type="number" step="1"
                disabled={!loaded || saving}
                value={setCfg[k].curvePercent}
                onChange={e=>setSetCfg({...setCfg, [k]: {...setCfg[k], curvePercent: Number(e.target.value)}})} />
            </div>
          </div>
        ))}

        <div className="flex items-center gap-3">
          <button
            className="btn"
            disabled={!loaded || saving}
            onClick={async ()=>{
              if (!loaded || savingRef.current) return
              savingRef.current = true
              setSaving(true); setMessage('Salvataggio in corso…')
              try {
                await apiSaveSettings(setCfg)
                const verified = await apiGetSettings()
                setSetCfg(verified.settings)
                await mutate('/api/ranking/legend-curve', verified, { revalidate:false })
                const matches = (['S','M','L','XL'] as const).every(k => verified.settings[k].base === setCfg[k].base && verified.settings[k].minLast === setCfg[k].minLast && verified.settings[k].curvePercent === setCfg[k].curvePercent)
                setMessage(matches ? '✓ Impostazioni salvate e verificate.' : 'I valori sul server sono diversi da quelli richiesti. Sono mostrati i valori effettivi: controlla e riprova.')
              } catch (e:any) {
                setMessage('Salvataggio non verificato: ' + (e?.message || 'errore') + '. Ricarica per controllare i valori effettivi.')
              } finally {
                savingRef.current = false; setSaving(false)
              }
            }}
          >
            {saving ? 'Salvataggio…' : 'Salva impostazioni'}
          </button>
          <span className="text-xs text-neutral-500">Le classifiche a video utilizzano i parametri della curva salvata.</span>
        </div>
        {message && <p role="status" className="text-sm">{message}</p>}
      </div>

      <div className="text-xs text-neutral-500">
        Formula: <code>punti = minLast + (base - minLast) * ((total - pos)/(total - 1))^(curvatura/100)</code>, poi × moltiplicatore.
      </div>
    </div>
  )
}
