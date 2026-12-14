'use client'

import React, { useEffect, useMemo, useState } from 'react'
import { useParams, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import BracketCanvas, { type Bracket as BracketType, type WinnerMap } from '../../../../../components/BracketCanvas'
import { lastSurnames } from '../../../../../lib/athleteBracketQualifications'
import { parseItaPositionToken, resolveItaPosition } from '../../../../../lib/itaSources'
import PreliminaryBracket from '../../../../../components/PreliminaryBracket'
import AthleteBracketZoom from '../../../../../components/AthleteBracketZoom'

/* ============== Helpers comuni ============== */

const nextPow2 = (n: number) => { let p = 1; while (p < n) p <<= 1; return p }

function normalizeBracket(b: any): BracketType {
  const n = Math.max(2, Number(b?.nTeams) || 8)
  const typeRaw = String(b?.type || 'SE').toUpperCase() as BracketType['type']
  const r1 = Array.from({ length: nextPow2(n) / 2 }, (_, i) => ({
    A: b?.r1?.[i]?.A ?? '-',
    B: b?.r1?.[i]?.B ?? '-',
  }))
  const slots = Array.from({ length: nextPow2(n) }, (_, i) => b?.slots?.[i] ?? '')
  return {
    id: String(b?.id || Math.random().toString(36).slice(2, 10)),
    title: String(b?.title || 'TABELLONE 1'),
    color: String(b?.color || '#22c55e'),
    type: typeRaw,
    nTeams: n,
    source: (b?.source as BracketType['source']) || 'gironi',
    fromTableId: b?.fromTableId || undefined,
    r1,
    prelims: b?.prelims,
    slots,
  }
}

// nomi “brevi”:
// - se è team_name (nessun separatore) -> mostra NOME SQUADRA COMPLETO
// - se è 2x2 ("Rossi Luca — Bianchi Marco" o "Rossi Luca / Bianchi Marco") -> "Rossi / Bianchi"
// - gestisce cognomi composti tipo "Della Costa"
/** risolutore token → nome: A1/B2, “1A”, “A 1”, “3”, Vincente/Perdente … */
function makeSlotResolver(
  tourId?: string,
  tId?: string,
  externalResolver?: (token: string) => string | undefined,
  qualifications: Record<string,string> = {},
) {
  const basic = (raw: string): string => {
    const token = String(raw || '').trim()
    if (!token || token === '-' || token === '—') return '—'
    if (token.toUpperCase() === 'BYE') return 'BYE'
    const s = token.toUpperCase().replace(/\s+/g, '')
    const mAB = s.match(/^([A-Z])(\d{1,2})$/) || s.match(/^(\d{1,2})([A-Z])$/)
    if (mAB || /^\d+$/.test(token)) return qualifications[s] || '—'

    // default: nessuna regola speciale
    return token;
  }; // <-- CHIUDE basic ✅

  // wrapper: prima Vincente/Perdente (external), poi normalizza
  return (token: string): string => {
    const ext = externalResolver?.(token);
    if (ext) return basic(ext);
    return basic(token);
  };
} // <-- CHIUDE makeSlotResolver ✅

function seedFromBracket(b: BracketType, resolveToken: (t: string) => string): string[] {
  const set = new Set<string>()
  for (const s of b.slots || []) {
    const name = resolveToken(String(s || '').trim())
    if (name && name !== '-' && name !== '—') set.add(name)
  }
  for (const m of b.r1 || []) {
    for (const side of ['A','B'] as const) {
      const name = resolveToken(String((m as any)[side] || '').trim())
      if (name && name !== '-' && name !== '—') set.add(name)
    }
  }
  return Array.from(set)
}


/* ============== External “Vincente/Perdente …” ============== */
function makeExternalResolver(
  brackets: Array<{ id:string; title:string; type?:string; r1?:{A:string;B:string}[]; prelims?:{A:string;B:string}[] }>,
  winnersById: Record<string, Record<string,'A'|'B'|undefined>>,
) {
  const byTitle = new Map(brackets.map(b => [b.title.trim().toUpperCase(), b]))
  const resolveOne = (token: string, seen: Set<string>): string | undefined => {
    const raw = String(token || '').trim()
    if (seen.has(raw)) return undefined
    seen.add(raw)
    const m=String(token || '').trim().match(/^(Perdente|Loser|Vincente|Winner)\s+(.+?)\s+([A-Za-z])?(\d+)$/i)
    if (!m) return undefined
    const br=byTitle.get(m[2].trim().toUpperCase())
    if (!br) return undefined
    let letter=String(m[3] || 'R').toUpperCase()
    if (['M','G','S','F'].includes(letter)) letter='R'
    if (letter!=='P' && letter!=='R') return undefined
    const idx=Number(m[4])-1
    const pair=letter==='P' ? br.prelims?.[idx] : br.r1?.[idx]
    if (!pair) return undefined
    const w=winnersById[br.id] || {}
    const p=br.prelims?.[idx]
    const pw=w[`P${idx+1}`]
    const actualA=letter==='R' && (br.type==='PSE' || br.type==='PDE')
      ? pw==='A' ? p?.A : pw==='B' ? p?.B : undefined
      : pair.A
    const actualB=pair.B
    const side=w[`${letter}${idx+1}`]
    if (!side || !actualA || !actualB) return undefined
    const loser=/^(Perdente|Loser)$/i.test(m[1])
    const selected = (side==='A') !== loser ? actualA : actualB
    return resolveOne(selected,seen) || selected
  }
  return (token: string): string | undefined => resolveOne(token,new Set<string>())
}

/* ============== ITA viewer (read-only) ============== */

function buildRR_Ita(n: number): Array<[number, number]> {
  const t: number[] = Array.from({ length: Math.max(2, n) }, (_, i) => i + 1)
  if (t.length % 2 === 1) t.push(0)
  const rounds = t.length - 1
  const half = t.length / 2
  const out: Array<[number, number]> = []
  for (let r = 0; r < rounds; r++) {
    for (let i = 0; i < half; i++) {
      const a = t[i], b = t[t.length - 1 - i]
      if (a !== 0 && b !== 0) out.push([a, b])
    }
    const fixed = t[0]
    const rest = t.slice(1)
    rest.unshift(rest.pop()!)
    t.splice(0, t.length, fixed, ...rest)
  }
  return out
}

type ItaScore = { a?: number; b?: number }

function ItaViewer({
  bracket, tourId, tId, resolve, serverScores,
}: {
  bracket: BracketType
  tourId: string
  tId: string
  resolve: (token: string) => string
  serverScores?: ItaScore[]
}) {
  const n = Math.max(2, Number(bracket.nTeams) || 0)

  const teams = useMemo(() => {
    const seeded = seedFromBracket(bracket, resolve)
    const arr = seeded.slice(0, n)
    while (arr.length < n) arr.push('—')
    return arr
  }, [bracket, resolve, n])

  const pairs = useMemo(() => buildRR_Ita(n), [n])
  const scores: ItaScore[] = Array.isArray(serverScores) ? serverScores : []

  const standings = useMemo(() => {
    const S = teams.map((name, idx) => ({ idx: idx + 1, name, W: 0, PF: 0, PS: 0, QP: 0 }))
    pairs.forEach(([aIdx1, bIdx1], i) => {
      const s = scores[i] || {}
      const a = Number(s.a), b = Number(s.b)
      if (!Number.isFinite(a) || !Number.isFinite(b)) return
      const ai = aIdx1 - 1, bi = bIdx1 - 1
      S[ai].PF += a; S[ai].PS += b
      S[bi].PF += b; S[bi].PS += a
      if (a > b) S[ai].W += 1
      else if (b > a) S[bi].W += 1
    })
    S.forEach(r => (r.QP = r.PF / Math.max(1, r.PS)))
    S.sort((A,B)=> B.W-A.W || B.QP-A.QP || B.PF-A.PF || A.name.localeCompare(B.name))
    return S
  }, [teams, pairs, scores])

  return (
    <div className="card p-0 overflow-hidden mb-4">
      <div className="h-9 px-3 flex items-center justify-between text-white" style={{ background: bracket.color }}>
        <div className="text-sm font-semibold">Girone all’italiana — {bracket.title}</div>
      </div>

      <div className="p-3 grid gap-4 md:grid-cols-2">
        {/* calendario & punteggi (read-only) */}
        <div>
          <div className="text-sm font-semibold mb-2">Calendario & punteggi</div>
          <div className="space-y-2">
            {pairs.map(([a1,b1], i) => {
              const aName = teams[a1-1] || `S${a1}`
              const bName = teams[b1-1] || `S${b1}`
              const s = scores[i] || {}
              return (
                <div key={`m-${i}`} className="grid items-center gap-2"
                     style={{ gridTemplateColumns: 'minmax(0,1fr) 52px 16px 52px minmax(0,1fr)' }}>
                  <div className="truncate pr-1 text-right" title={aName}>{aName}</div>
                  <div className="input input-sm text-center select-none">{s.a ?? ''}</div>
                  <div className="text-center opacity-60">–</div>
                  <div className="input input-sm text-center select-none">{s.b ?? ''}</div>
                  <div className="truncate pl-1 text-left" title={bName}>{bName}</div>
                </div>
              )
            })}
          </div>
        </div>

        {/* classifica */}
        <div>
          <div className="text-sm font-semibold mb-2">Classifica (auto)</div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-xs uppercase opacity-70">
                <tr>
                  <th className="text-left py-1">#</th>
                  <th className="text-left">Squadra</th>
                  <th className="text-right">W</th>
                  <th className="text-right">PF</th>
                  <th className="text-right">PS</th>
                  <th className="text-right">QP</th>
                </tr>
              </thead>
              <tbody>
                {standings.map((r,i)=>(
                  <tr key={`st-${r.idx}-${i}`} className="border-t border-neutral-800">
                    <td className="py-1">{i+1}</td>
                    <td className="truncate">{r.name}</td>
                    <td className="text-right">{r.W}</td>
                    <td className="text-right">{r.PF}</td>
                    <td className="text-right">{r.PS}</td>
                    <td className="text-right">{(r.QP||0).toFixed(3).replace(/\.?0+$/,'')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

      </div>
    </div>
  )
}

/* ============== Pagina atleta: Tabellone finale (read-only) ============== */

export default function AthleteTabellonePage() {
  const params = useParams() as { tour?: string }
  const tourId = params?.tour || ''
  const q = useSearchParams()
  const access=q.get('access')||''

  // 🛡️ SSR-safe: niente localStorage nel render
  const [tId, setTId] = useState<string>('')
  const [tname, setTname] = useState<string>('Tabellone finale')

  useEffect(() => {
    const qTid = q.get('tid')
    const qName = q.get('tname')

    if (qTid) {
      setTId(qTid)
      if (!access && typeof window !== 'undefined') localStorage.setItem('selectedTournamentId', qTid)
    } else if (typeof window !== 'undefined') {
      setTId(localStorage.getItem('selectedTournamentId') || '')
    }

    if (qName) {
      const decoded = decodeURIComponent(qName)
      setTname(decoded)
      if (!access && typeof window !== 'undefined' && (qTid || tId)) {
        localStorage.setItem(`tournamentTitle:${qTid || tId}`, decoded)
      }
    } else if (typeof window !== 'undefined') {
      const fromLS = localStorage.getItem(`tournamentTitle:${qTid || tId}`)
      if (fromLS) setTname(fromLS)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q])

  // blocco visibilità: mostra il tabellone solo quando i gironi sono confermati
  const [isPublic, setIsPublic] = useState<boolean>(false)
  const [qualifications, setQualifications] = useState<Record<string,string>>({})

  const [brackets, setBrackets] = useState<BracketType[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [winnersById, setWinnersById] = useState<Record<string, WinnerMap>>({})
  const [courtsByBracket, setCourtsByBracket] = useState<Record<string, Record<string, string>>>({})
  const [bracketScoresById, setBracketScoresById] = useState<Record<string, Record<string, {A:number|null;B:number|null}>>>({})
  const [itaScoresById, setItaScoresById] = useState<Record<string, ItaScore[]>>({})

  useEffect(() => {
    let cancelled = false
    let pending = false
    setBrackets([]); setActiveId(null); setWinnersById({}); setItaScoresById({})
    setCourtsByBracket({}); setBracketScoresById({}); setIsPublic(false); setQualifications({})
    if (!tId) return
    const refresh = async () => {
      if (cancelled || pending || document.visibilityState === 'hidden') return
      pending = true
      try {
        const r = await fetch(`/api/brackets/public?tournament_id=${encodeURIComponent(tId)}&refresh=${Date.now()}&access=${encodeURIComponent(access)}`, {cache:'no-store',referrerPolicy:'no-referrer'})
        if (!r.ok) {if(access&&r.status===404&&!cancelled){setBrackets([]);setQualifications({});setWinnersById({});setIsPublic(false)};return}
        const js = await r.json()
        const raw = js?.is_public === true ? js?.state : null
        const items = Array.isArray(raw) ? raw : (raw?.items || [])
        const normalized = items.map(normalizeBracket)
        if (cancelled) return
        setBrackets(normalized)
        setActiveId(previous => normalized.some((b: BracketType) => b.id === previous) ? previous : normalized[0]?.id ?? null)
        setWinnersById(Array.isArray(raw) ? {} : (raw?.winnersById || {}))
        setCourtsByBracket(Array.isArray(raw) ? {} : (raw?.courtsByBracket || {}))
        setBracketScoresById(Array.isArray(raw) ? {} : (raw?.bracketScoresById || {}))
        setItaScoresById(Array.isArray(raw) ? {} : (raw?.itaScoresById || {}))
        setQualifications(js?.is_public === true ? js?.qualifications || {} : {})
        setIsPublic(js?.is_public === true)
      } catch {
        // Keep the last successful response during network interruption.
      } finally { pending = false }
    }
    void refresh()
    const timer = window.setInterval(refresh, 10000)
    document.addEventListener('visibilitychange',refresh)
    window.addEventListener('focus',refresh)
    return () => {
      cancelled = true
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange',refresh)
      window.removeEventListener('focus',refresh)
    }
  }, [tId,access])

  // resolver per Vincente/Perdente e nomi
  const external = useMemo(() => makeExternalResolver(brackets, winnersById), [brackets, winnersById])
  const resolve  = useMemo(() => {
    const base=makeSlotResolver(tourId, tId, external, qualifications)
    return (token:string) => parseItaPositionToken(token)
      ? lastSurnames(resolveItaPosition(token,brackets,itaScoresById,base) || token)
      : base(token)
  }, [tourId, tId, external, qualifications, brackets, itaScoresById])

  const active = useMemo(
    () => brackets.find((b) => b.id === activeId) || null,
    [activeId, brackets]
  )

  // bracket con nomi già risolti (A1/B2/… + Vincente/Perdente …)
  const resolvedActive = useMemo(() => {
    if (!active) return null
    return {
      ...active,
      r1: (active.r1 || []).map((m, i) => ({
        A: (active.type === 'PSE' || active.type === 'PDE') ? (winnersById[active.id]?.[`P${i+1}`] === 'A' ? resolve(active.prelims?.[i]?.A || '-') : winnersById[active.id]?.[`P${i+1}`] === 'B' ? resolve(active.prelims?.[i]?.B || '-') : `Vincente P${i+1}`) : resolve(m.A),
        B: resolve(m.B),
      })),
      slots: (active.slots || []).map(s => resolve(s)),
    }
  }, [active, resolve, winnersById])

  return (
    <div className="mt-athlete-brackets min-h-screen px-4 sm:px-6 lg:px-8">
      <div className="mt-athlete-brackets-content mx-auto w-full max-w-[1400px] py-6 space-y-6">
        {/* header */}
        <div className="mt-athlete-brackets-header flex items-center gap-2">
          <Link prefetch={false} className="btn btn-ghost btn-sm" href={access?'/atleta/privato/'+encodeURIComponent(access):'/atleta/tornei'}>{access?'← Tappa privata':'← Tornei attivi'}</Link>
          {!access&&<Link className="btn btn-ghost btn-sm" href="/atleta/classifica">Classifica generale</Link>}
          <h1 className="mt-athlete-brackets-title mx-auto text-2xl md:text-3xl font-semibold text-center">{tname || 'Tabellone finale'}</h1>
        </div>

        {!tId ? (
          <div className="card p-6 text-sm text-neutral-400">
            Seleziona una tappa dalla pagina <Link className="link" href="/atleta/tornei">Tornei attivi</Link>.
          </div>
        ) : !isPublic ? (
          <div className="card p-6 text-sm text-neutral-400">
            Il tabellone non è attualmente pubblicato dagli organizzatori.
          </div>
        ) : !brackets.length ? (
          <div className="card p-6 text-sm text-neutral-400">Nessun tabellone disponibile per questa tappa.</div>
        ) : (
          <div className="mt-athlete-bracket-card card p-0 overflow-hidden">
            {/* tabs dei tabelloni */}
            <div role="tablist" aria-label="Categorie del tabellone" className="mt-athlete-bracket-tabs p-3 flex flex-wrap gap-2 border-b border-neutral-800">
              {brackets.map((b, i) => (
                <button
                  key={b.id}
                  className={`mt-athlete-bracket-tab btn ${b.id === activeId ? '' : 'opacity-80'}`}
                  role="tab"
                  aria-selected={b.id === activeId}
                  onClick={() => setActiveId(b.id)}
                  title={b.title}
                  style={b.id === activeId ? { outline: `2px solid ${b.color}`, outlineOffset: 2 } : {}}
                >
                  {b.title}
                  <span className="ml-2 text-[10px] opacity-60">L{i + 1}</span>
                  {i === 0 && <span className="ml-1">👑</span>}
                </button>
              ))}
            </div>

            {/* Contenuto con zoom persistente per ogni categoria */}
            <div className="mt-athlete-bracket-board p-4">
              <AthleteBracketZoom storageId={tId + ':' + (activeId || '')}>
              {resolvedActive && (
                String(resolvedActive.type).toUpperCase() === 'ITA' ? (
                  <ItaViewer
                    bracket={resolvedActive}
                    tourId={tourId}
                    tId={tId}
                    resolve={resolve}
                    serverScores={itaScoresById[resolvedActive.id]}
                  />
                ) : (resolvedActive.type === 'PSE' || resolvedActive.type === 'PDE') ? (
                  <PreliminaryBracket title={resolvedActive.title} color={resolvedActive.color}
                    type={resolvedActive.type} nTeams={resolvedActive.nTeams}
                    prelims={resolvedActive.prelims} r1={active?.r1 || []}
                    winners={winnersById[resolvedActive.id] || {}} resolve={resolve}
                    courts={courtsByBracket[resolvedActive.id] || {}}
                    scores={Object.fromEntries(Object.entries(bracketScoresById[resolvedActive.id] || {}).flatMap(([code,score]) => score.A != null && score.B != null ? [[code,{A:score.A,B:score.B}]] : []))}
                  />
                ) : (
                  <>
                    <BracketCanvas
                    bracket={resolvedActive}
                    interactive={false}
                    confirmOnPick={false}
                    winners={winnersById[resolvedActive.id] || {}}
                    onWinnersChange={() => {}}
                    tourId={tourId}
                    tId={tId}
                    externalResolver={resolve}
                    courts={courtsByBracket[resolvedActive.id] || {}}
                    scores={Object.fromEntries(Object.entries(bracketScoresById[resolvedActive.id] || {}).flatMap(([code,score]) => score.A != null && score.B != null ? [[code,{A:score.A,B:score.B}]] : []))}
                  />
                  </>
                )
              )}
              </AthleteBracketZoom>
            </div>
          </div>
        )}

      </div>
    </div>
  )
}
