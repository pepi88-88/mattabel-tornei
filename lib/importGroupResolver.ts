import { isGroupComplete } from './groupCompletion'
/* ===== stato pubblico gironi (esteso) ===== */
export type PublicPersist = {
  groupsCount?: number
  assign?: Record<string, string>   // "A-1" -> "ridXYZ"
  labels?: Record<string, string>   // "ridXYZ" -> "Mario / Luca"
  meta?:   Record<string, { capacity: number; format?: 'pool'|'ita'; bestOf?: 1 | 3 }>
  scores?: Record<string, { a: string; b: string }[]>
  times?:  Record<string, string[]>
}

/** risolutore token → nome: A1/B2, “1A”, “A 1”, “3”, Vincente/Perdente … */
export function makeSlotResolver(
  tourId?: string,
  tId?: string,
  externalResolver?: (token: string) => string | undefined,
  publicGroups?: PublicPersist | null,
) {
  const basic = (raw: string): string => {
    const token = String(raw || '').trim()
    if (!token || token === '-' || token === '—') return '—'
    if (token.toUpperCase() === 'BYE') return 'BYE'
    const s = token.toUpperCase().replace(/\s+/g, '')
    const mAB = s.match(/^([A-Z])(\d{1,2})$/) || s.match(/^(\d{1,2})([A-Z])$/)
    if (mAB) {
      const isLetterFirst = /^[A-Z]/.test(mAB[1])
      const L = isLetterFirst ? mAB[1] : mAB[2]
      const pos = Number(isLetterFirst ? mAB[2] : mAB[1])
      return nameFromGroupRankPublic(L, pos, publicGroups) || '—'
    }
    if (/^\d+$/.test(token)) return buildAvulsaPublic(publicGroups)[Number(token) - 1] || '—'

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

function rrPairs(n: number) {
  const t = Array.from({length:n}, (_,i)=>i+1)
  if (t.length < 2) return [] as Array<[number,number]>
  if (t.length % 2 === 1) t.push(0)
  const rounds = t.length-1, half = t.length/2, out: Array<[number,number]> = []
  for (let r=0; r<rounds; r++){
    for (let i=0; i<half; i++){
      const a=t[i], b=t[t.length-1-i]
      if (a!==0 && b!==0) out.push([a,b])
    }
    const f=t[0], rest=t.slice(1); rest.unshift(rest.pop()!); t.splice(0,t.length,f,...rest)
  }
  return out
}

function bestOfOfPublic(L: string, pub?: PublicPersist | null): 1 | 3 {
  const b = Number(pub?.meta?.[L]?.bestOf ?? 1)
  return b === 3 ? 3 : 1
}

function setsToWinPublic(bestOf: 1 | 3) {
  return bestOf === 3 ? 2 : 1
}

function matchWinnerFromScoresPublic(
  L: string,
  matchIdx: number,
  pub?: PublicPersist | null
): { winner?: 'A' | 'B' } {
  const bestOf = bestOfOfPublic(L, pub)
  const need = setsToWinPublic(bestOf)
  const sc = pub?.scores?.[L] ?? []

  let wa = 0
  let wb = 0

  for (let s = 0; s < bestOf; s++) {
    const row = sc[matchIdx * bestOf + s]
    const a = Number(row?.a)
    const b = Number(row?.b)
    if (!Number.isFinite(a) || !Number.isFinite(b)) continue
    if (a === b) continue
    if (a > b) wa++
    else wb++
  }

  if (wa >= need) return { winner: 'A' }
  if (wb >= need) return { winner: 'B' }
  return {}
}

function matchPointsSumPublic(
  L: string,
  matchIdx: number,
  pub?: PublicPersist | null
): { aPF: number; aPS: number; bPF: number; bPS: number } {
  const bestOf = bestOfOfPublic(L, pub)
  const sc = pub?.scores?.[L] ?? []

  let aPF = 0, aPS = 0, bPF = 0, bPS = 0

  for (let s = 0; s < bestOf; s++) {
    const row = sc[matchIdx * bestOf + s]
    const a = Number(row?.a)
    const b = Number(row?.b)
    if (!Number.isFinite(a) || !Number.isFinite(b)) continue

    aPF += a
    aPS += b
    bPF += b
    bPS += a
  }

  return { aPF, aPS, bPF, bPS }
}
function labelBySlotPublic(L: string, slot: number, pub?: PublicPersist | null) {
  const rid = pub?.assign?.[`${L}-${slot}`]
  const raw = rid ? pub?.labels?.[rid] : undefined
  return raw ? raw : `Slot ${slot}`
}
type TeamStatPub = { slot:number; label:string; W:number; PF:number; PS:number; QP:number; finish?:number }

function computeGroupRankingPublic(L: string, pub?: PublicPersist | null): TeamStatPub[] {
  if (!pub) return []

  const cap = Number(pub?.meta?.[L]?.capacity ?? 0)
  const fmt = (pub?.meta?.[L]?.format ?? 'pool').toLowerCase() as 'pool' | 'ita'
  if (cap < 2) return []

  type TeamStatPubFull = TeamStatPub & { SW: number; SL: number; QS: number }

  const init: Record<number, TeamStatPubFull> = {}
  for (let s = 1; s <= cap; s++) {
    init[s] = {
      slot: s,
      label: labelBySlotPublic(L, s, pub),
      W: 0,
      PF: 0,
      PS: 0,
      QP: 0,
      SW: 0,
      SL: 0,
      QS: 0,
    }
  }

  const apply = (slotA?: number, slotB?: number, matchIdx?: number) => {
    if (!slotA || !slotB) return
    const mi = matchIdx ?? 0

    const pts = matchPointsSumPublic(L, mi, pub)
    init[slotA].PF += pts.aPF
    init[slotA].PS += pts.aPS
    init[slotB].PF += pts.bPF
    init[slotB].PS += pts.bPS

    const bestOf = bestOfOfPublic(L, pub)
    const sc = pub?.scores?.[L] ?? []

    for (let s = 0; s < bestOf; s++) {
      const row = sc[mi * bestOf + s]
      const a = Number(row?.a)
      const b = Number(row?.b)
      if (!Number.isFinite(a) || !Number.isFinite(b)) continue
      if (a === b) continue

      if (a > b) {
        init[slotA].SW += 1
        init[slotB].SL += 1
      } else {
        init[slotB].SW += 1
        init[slotA].SL += 1
      }
    }

    const win = matchWinnerFromScoresPublic(L, mi, pub).winner
    if (win === 'A') init[slotA].W += 1
    else if (win === 'B') init[slotB].W += 1
  }

  const headToHeadWinner = (slotX: number, slotY: number): number | undefined => {
    const pairs = rrPairs(cap)
    for (let matchIdx = 0; matchIdx < pairs.length; matchIdx++) {
      const [a, b] = pairs[matchIdx]
      const ok =
        (a === slotX && b === slotY) ||
        (a === slotY && b === slotX)

      if (!ok) continue

      const w = matchWinnerFromScoresPublic(L, matchIdx, pub).winner
      if (!w) return undefined
      return w === 'A' ? a : b
    }
    return undefined
  }

  const miniStatsAmong = (slots: number[]) => {
    const setSlots = new Set(slots)
    const tmp: Record<number, { W: number; SW: number; SL: number; PF: number; PS: number; QS: number; QP: number }> = {}
    for (const s of slots) {
      tmp[s] = { W: 0, SW: 0, SL: 0, PF: 0, PS: 0, QS: 0, QP: 0 }
    }

    const pairs = rrPairs(cap)
    const bestOf = bestOfOfPublic(L, pub)
    const sc = pub?.scores?.[L] ?? []

    for (let matchIdx = 0; matchIdx < pairs.length; matchIdx++) {
      const [a, b] = pairs[matchIdx]
      if (!setSlots.has(a) || !setSlots.has(b)) continue

      for (let si = 0; si < bestOf; si++) {
        const row = sc[matchIdx * bestOf + si]
        const va = Number(row?.a)
        const vb = Number(row?.b)
        if (!Number.isFinite(va) || !Number.isFinite(vb)) continue

        tmp[a].PF += va
        tmp[a].PS += vb
        tmp[b].PF += vb
        tmp[b].PS += va

        if (va === vb) continue
        if (va > vb) {
          tmp[a].SW += 1
          tmp[b].SL += 1
        } else {
          tmp[b].SW += 1
          tmp[a].SL += 1
        }
      }

      const w = matchWinnerFromScoresPublic(L, matchIdx, pub).winner
      if (w === 'A') tmp[a].W += 1
      else if (w === 'B') tmp[b].W += 1
    }

    for (const s of slots) {
      tmp[s].QS = tmp[s].SW / Math.max(1, tmp[s].SL)
      tmp[s].QP = tmp[s].PF / Math.max(1, tmp[s].PS)
    }

    return tmp
  }

  // accumulo statistiche match
  if (fmt === 'pool' && cap === 4) {
    apply(1, 4, 0)
    apply(2, 3, 1)

    const s1: [number, number] = [1, 4]
    const s2: [number, number] = [2, 3]

    const w1 = matchWinnerFromScoresPublic(L, 0, pub).winner
    const w2 = matchWinnerFromScoresPublic(L, 1, pub).winner

    const wSlot1 = w1 ? (w1 === 'A' ? s1[0] : s1[1]) : undefined
    const lSlot1 = w1 ? (w1 === 'A' ? s1[1] : s1[0]) : undefined
    const wSlot2 = w2 ? (w2 === 'A' ? s2[0] : s2[1]) : undefined
    const lSlot2 = w2 ? (w2 === 'A' ? s2[1] : s2[0]) : undefined

    if (wSlot1 && wSlot2) {
      apply(wSlot1, wSlot2, 2)
      const wf = matchWinnerFromScoresPublic(L, 2, pub).winner
      if (wf) {
        const first = wf === 'A' ? wSlot1 : wSlot2
        const second = wf === 'A' ? wSlot2 : wSlot1
        init[first].finish = 1
        init[second].finish = 2
      }
    }

    if (lSlot1 && lSlot2) {
      apply(lSlot1, lSlot2, 3)
      const wl = matchWinnerFromScoresPublic(L, 3, pub).winner
      if (wl) {
        const third = wl === 'A' ? lSlot1 : lSlot2
        const fourth = wl === 'A' ? lSlot2 : lSlot1
        init[third].finish = 3
        init[fourth].finish = 4
      }
    }

    const arr = Object.values(init)
    for (const s of arr) {
      s.QP = s.PF / Math.max(1, s.PS)
      s.QS = s.SW / Math.max(1, s.SL)
    }

    arr.sort((A, B) => {
      const fA = A.finish ?? 999
      const fB = B.finish ?? 999
      if (fA !== fB) return fA - fB
      if (B.W !== A.W) return B.W - A.W
      if (B.QP !== A.QP) return B.QP - A.QP
      if (B.PF !== A.PF) return B.PF - A.PF
      return A.slot - B.slot
    })

    return arr.map(({ SW, SL, QS, ...rest }) => rest)
  }

  // round robin classico
  const pairs = rrPairs(cap)
  pairs.forEach(([a, b], matchIdx) => apply(a, b, matchIdx))

  const arr = Object.values(init)
  for (const s of arr) {
    s.QP = s.PF / Math.max(1, s.PS)
    s.QS = s.SW / Math.max(1, s.SL)
  }

  arr.sort((A, B) => {
    if (B.W !== A.W) return B.W - A.W

    const tiedSlots = arr.filter(x => x.W === A.W).map(x => x.slot)

    if (tiedSlots.length === 2) {
      const w = headToHeadWinner(A.slot, B.slot)
      if (w === A.slot) return -1
      if (w === B.slot) return 1
    } else if (tiedSlots.length >= 3) {
      const ms = miniStatsAmong(tiedSlots)
      const a = ms[A.slot]
      const b = ms[B.slot]
      if (a && b) {
        if (b.W !== a.W) return b.W - a.W
        if (b.QS !== a.QS) return b.QS - a.QS
        if (b.QP !== a.QP) return b.QP - a.QP
        if (b.PF !== a.PF) return b.PF - a.PF
      }
    }

    if (B.QS !== A.QS) return B.QS - A.QS
    if (B.QP !== A.QP) return B.QP - A.QP
    if (B.PF !== A.PF) return B.PF - A.PF

    return A.slot - B.slot
  })

  return arr.map(({ SW, SL, QS, ...rest }) => rest)
}



function groupCompletePublic(L: string, pub?: PublicPersist | null): boolean {
  return isGroupComplete(pub?.meta?.[L], pub?.scores?.[L], slot => {
    const rid = pub?.assign?.[`${L}-${slot}`]
    return Boolean(rid && pub?.labels?.[rid]?.trim())
  })
}

function nameFromGroupRankPublic(letter: string, pos: number, pub?: PublicPersist | null): string | undefined {
  const L = String(letter || '').toUpperCase()
  if (!/^[A-Z]$/.test(L) || !Number.isFinite(pos) || pos < 1 || !groupCompletePublic(L, pub)) return
  const stats = computeGroupRankingPublic(L, pub)
  const row = stats[pos - 1]
  return row?.label ? row.label : undefined
}
// Crea la avulsa "live" dai dati pubblici
// ❗️SOSTITUISCI interamente la funzione esistente
function buildAvulsaPublic(pub?: PublicPersist | null): string[] {
  if (!pub?.meta) return []

  const letters = Number(pub.groupsCount) > 0
    ? Array.from({ length: Number(pub.groupsCount) }, (_, i) => String.fromCharCode(65 + i))
    : Object.keys(pub.meta).sort()
  if (!letters.length || !letters.every(L => groupCompletePublic(L, pub))) return []
  type Row = { letter: string; pos: number; label: string; W: number; PF: number; PS: number; QP: number }
  const rows: Row[] = []

  for (const L of letters) {
    const stats = computeGroupRankingPublic(L, pub)
    stats.forEach((s, i) =>
      rows.push({
        letter: L,
        pos: i + 1,
        label: s.label,
        W: s.W,
        PF: s.PF,
        PS: s.PS,
        QP: s.QP,
      })
    )
  }

  // stesso ordinamento dell’admin
 rows.sort((a, b) =>
    (a.pos - b.pos) ||
    (b.W - a.W) ||
    (b.QP - a.QP) ||
    a.letter.localeCompare(b.letter) ||   // <— 4° criterio: lettera, non PF
    a.label.localeCompare(b.label)        // (facoltativo ma utile per stabilità)
  )

  // 🔴 filtro: niente placeholder "Slot n" o etichette vuote
  const rowsClean = rows.filter(r => r.label && !/^slot\s*\d+$/i.test(r.label))

  // ritorna già in formato “cognomi brevi”
  return rowsClean.map(r => r.label)
}


/* ============== External “Vincente/Perdente …” ============== */
export function makeExternalResolver(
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

