'use client'
/**
 * Iscrizioni:
 * - Selettori Tour + Tappa (persistenti)
 * - Nuova squadra SOLO con ricerca giocatori
 *   A: PlayerPicker (obbligatorio) + bottone a destra
 *   B: PlayerPicker (solo se Tipo=Giocatore) + select Tipo a destra
 * - Lista iscritti con DnD + Elimina
 */
import PrivateTournamentOption from '../../../components/PrivateTournamentOption'
import useSWR, { useSWRConfig } from 'swr'
import { useEffect, useMemo, useState } from 'react'
import RegistrationList from '@/components/RegistrationList'
import PlayerPicker, { type Player as PickerPlayer } from '@/components/PlayerPicker'
import RegistrationRemovalDialog, { type RemovalTarget } from '../../../components/RegistrationRemovalDialog'
import { registrationMembers, registrationSegments } from '../../../lib/athleteRegistry'

const fetcher = (url: string) =>
  fetch(url, { headers: { 'x-role': 'admin' } }).then(r => r.json())

type Player = { id:string; first_name:string; last_name:string; gender:'M'|'F' }

export default function IscrizioniPage() {
  // TOUR
  const { data: toursList } = useSWR('/api/tours', fetcher)
  const [tourId, setTourId] = useState<string>('')
  useEffect(() => { const s = localStorage.getItem('selectedTourId'); if (s) setTourId(s) }, [])
  function onPickTour(id: string) { setEditingId(null); setTourId(id); localStorage.setItem('selectedTourId', id); localStorage.removeItem('selectedTournamentId'); setTId('') }

  // TAPPA
  const { data: tournaments } = useSWR(tourId ? `/api/tournaments?tour_id=${tourId}` : null, fetcher)
  const [tId, setTId] = useState<string>('')
// helper ordinamento (data desc)
const parseDate = (s?: string|null) => (s ? new Date(s).getTime() : 0)

// SOLO tappe visibili in admin: nascondi quelle CHIUSE
const tappeVisibili = useMemo(() => {
  const arr = (tournaments?.items ?? []) as any[]
  return arr
    .filter(tp => tp?.status !== 'closed')                      // 👈 NASCONDI CHIUSE
    .sort((a,b) => parseDate(b?.event_date) - parseDate(a?.event_date))
}, [tournaments])

// se la tappa salvata è chiusa o non più in elenco → reset
useEffect(() => {
  if (!tId || !tournaments) return
  const cur = (tournaments?.items ?? []).find((t:any) => t.id === tId)
  const stillVisible = tappeVisibili.some(t => t.id === tId)
  if (!cur || cur?.status === 'closed' || !stillVisible) {
    setTId('')
    // opzionale: pulisci anche il localStorage
    const saved = localStorage.getItem('selectedTournamentId')
    if (saved === tId) localStorage.removeItem('selectedTournamentId')
  }
}, [tId, tournaments, tappeVisibili])

  useEffect(() => { const s = localStorage.getItem('selectedTournamentId'); if (s) setTId(s) }, [])
  useEffect(() => {
  if (!tId && tappeVisibili.length) {
    setTId(tappeVisibili[0].id)
  }
}, [tappeVisibili, tId])

  function onPickTappa(id: string) { setEditingId(null); setTId(id); localStorage.setItem('selectedTournamentId', id) }

  // iscritti
  const key = tId ? `/api/registrations/by-tournament?tournament_id=${tId}` : null
const { data: regs, mutate } = useSWR(key, fetcher)
const { mutate: mutateCache } = useSWRConfig()
const [removal,setRemoval]=useState<RemovalTarget|null>(null)
const countsKey=tId?'/api/athlete-registry/counts?tournament_id='+encodeURIComponent(tId):null
const {data:registryCounts,error:registryError,mutate:refreshRegistryCounts}=useSWR(countsKey,async(url:string)=>{const r=await fetch(url,{cache:'no-store'});const j=await r.json();if(!r.ok||j.ok!==true)throw Error(j.error||'Contatori non disponibili');return j},{refreshInterval:30000,revalidateOnFocus:true})
const registryRoster=(regs?.items||[]).flatMap((r:any)=>registrationMembers(r).map(p=>p.id)).sort().join(',')
useEffect(()=>{if(countsKey)void refreshRegistryCounts().catch(()=>{})},[countsKey,registryRoster,refreshRegistryCounts])

// max squadre della tappa selezionata (normalizzato a numero >= 0)
const maxTeamsRaw =
  tId ? (tappeVisibili.find((t: any) => t.id === tId)?.max_teams) : undefined
const maxTeams = Number.isFinite(+maxTeamsRaw) ? Math.max(0, +maxTeamsRaw) : 0

// elenco voci da mostrare nella lista (con flag "isWaiting")
const items = useMemo(() => {
  if (!regs?.items) return []
  // NB: l'API deve già restituire gli iscritti nell'ordine "ufficiale"
  return regs.items.map((r: any, idx: number) => ({
    id: r.id,
    label: r.label,
    segments: registrationSegments(r,registryCounts?.counts||{}),
    paid: r.paid,
    // è in attesa solo se eccede la capienza (0-based → idx >= maxTeams)
    isWaiting: maxTeams > 0 ? idx >= maxTeams : false,
  }))
}, [regs, maxTeams,registryCounts])


  async function onReorder(ids: string[]): Promise<boolean> {
    if (!regs?.items || !key) return false
    const byId = new Map(regs.items.map((r: any) => [r.id, r]))
    if (ids.length !== byId.size || new Set(ids).size !== ids.length || ids.some(id => !byId.has(id))) {
      alert('La lista è cambiata. Aggiorna e riprova.')
      return false
    }
    const prev = regs
    const reordered = ids.map(id => byId.get(id))
    try {
      await mutateCache(key, { ...prev, items: reordered }, { revalidate: false })
      const res = await fetch('/api/registrations/reorder', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'x-role': 'admin' },
        body: JSON.stringify({ tournament_id: tId, orderedRegistrationIds: ids }),
      })
      if (!res.ok) {
        const js = await res.json().catch(() => ({}))
        throw new Error(js?.error || 'Impossibile salvare il nuovo ordine.')
      }
    } catch (error) {
      await mutateCache(key, prev, { revalidate: false }).catch(() => {})
      await mutateCache(key).catch(() => {})
      alert(error instanceof Error ? error.message : 'Impossibile salvare il nuovo ordine.')
      return false
    }
    await mutateCache(key).catch(() => {})
    return true
  }

  function deleteTeam(regId:string){
    const row=(regs?.items||[]).find((r:any)=>r.id===regId&&r.tournament_id===tId)
    if(!row)return alert('Iscrizione non disponibile. Aggiorna la lista.')
    setRemoval({id:regId,tournamentId:tId,tournamentName:String(tappeVisibili.find(t=>t.id===tId)?.name||''),label:row.label,members:registrationMembers(row)})
  }
  async function closeRemoval(){
    setRemoval(null)
    await Promise.all([mutate(),refreshRegistryCounts()]).catch(()=>{})
  }
  async function afterRemoval(){
    if(editingId===removal?.id)clearEditor()
    await closeRemoval()
  }

// form: 2x2 / 3x3 / 4x4
const [teamFormat, setTeamFormat] = useState<2 | 3 | 4>(2)
const [teamName, setTeamName] = useState<string>('')
const [editingId, setEditingId] = useState<string | null>(null)
const [savingEdit, setSavingEdit] = useState(false)

// A/B/C/D
const [playerA, setPlayerA] = useState<PickerPlayer | null>(null)
const [playerB, setPlayerB] = useState<PickerPlayer | null>(null)
const [playerC, setPlayerC] = useState<PickerPlayer | null>(null)
const [playerD, setPlayerD] = useState<PickerPlayer | null>(null)

// solo per 2x2 (come prima)
const [bMode, setBMode] = useState<'player'|'looking'|'cdc'>('player')
const [cMode, setCMode] = useState<'player'|'looking'|'cdc'>('player')
const [dMode, setDMode] = useState<'player'|'looking'|'cdc'>('player')

// Edit an existing registration in place (same id and position).
function startEdit(id: string) {
  const current = (regs?.items ?? []).find((r: any) => r.id === id)
  if (!current) return
  const fmt = [2,3,4].includes(Number(current.team_format)) ? Number(current.team_format) as 2|3|4 : 2
  setEditingId(id)
  setTeamFormat(fmt)
  setTeamName(current.team_name || '')
  setPlayerA(current.players?.a ?? null)
  setPlayerB(current.players?.b ?? null)
  setPlayerC(current.players?.c ?? null)
  setPlayerD(current.players?.d ?? null)
  setBMode(current.partner_status === 'looking' ? 'looking' : current.partner_status === 'cdc' ? 'cdc' : 'player')
  setCMode(current.c_status === 'looking' ? 'looking' : current.c_status === 'cdc' ? 'cdc' : 'player')
  setDMode(current.d_status === 'looking' ? 'looking' : current.d_status === 'cdc' ? 'cdc' : 'player')
  document.getElementById('mt-registration-editor')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}
function clearEditor() {
  setEditingId(null)
  setTeamName('')
  setTeamFormat(2)
  setPlayerA(null); setPlayerB(null); setPlayerC(null); setPlayerD(null)
  setBMode('player'); setCMode('player'); setDMode('player')
}

// reset totale quando cambi formato (evita residui)
function onChangeFormat(next: 2 | 3 | 4) {
  setTeamFormat(next)
  setTeamName('')
  setPlayerA(null)
  setPlayerB(null)
  setPlayerC(null)
  setPlayerD(null)
  setBMode('player')
  setCMode('player')
  setDMode('player')

}


  async function createTeam() {
  if (!tId || savingEdit) return

  // A sempre obbligatorio
  if (!playerA) return alert('Seleziona il Giocatore A')

  // An edit updates the same registration/team: no new registration, no new order_index.
  if (editingId) {
    if (teamFormat > 2 && !teamName.trim()) return alert('Inserisci il nome della squadra')
    if (bMode === 'player' && !playerB) return alert('Seleziona il Giocatore B')
    if (teamFormat >= 3 && cMode === 'player' && !playerC) return alert('Seleziona il Giocatore C')
    if (teamFormat === 4 && dMode === 'player' && !playerD) return alert('Seleziona il Giocatore D')
    const ids = [playerA.id, bMode === 'player' ? playerB?.id : null,
      teamFormat >= 3 && cMode === 'player' ? playerC?.id : null,
      teamFormat === 4 && dMode === 'player' ? playerD?.id : null].filter(Boolean)
    if (new Set(ids).size !== ids.length) return alert('Hai selezionato lo stesso giocatore più volte')
    setSavingEdit(true)
    try {
      const res = await fetch('/api/registrations/edit', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'x-role': 'admin' },
        body: JSON.stringify({
          id: editingId, tournament_id: tId, team_name: teamName.trim(), team_format: teamFormat,
          a: { id: playerA.id },
          b: bMode === 'player' ? { existingId: playerB!.id } : { mode: bMode },
          c: teamFormat >= 3 ? (cMode === 'player' ? { existingId: playerC!.id } : { mode: cMode }) : null,
          d: teamFormat === 4 ? (dMode === 'player' ? { existingId: playerD!.id } : { mode: dMode }) : null,
        }),
      })
      const js = await res.json().catch(() => ({}))
      if (!res.ok) { alert(js?.error || 'Impossibile modificare la squadra'); return }
      clearEditor()
      await mutate()
    } finally { setSavingEdit(false) }
    return
  }

  // ===== 2x2 (vecchio comportamento) =====
  if (teamFormat === 2) {
    const payload: any = { tournament_id: tId, a: { id: playerA.id } }

    if (bMode === 'player') {
      if (!playerB) return alert('Seleziona il Giocatore B')
      payload.b = { existingId: playerB.id }
    } else if (bMode === 'looking') payload.b = { mode: 'looking' }
    else payload.b = { mode: 'cdc' }

    const res = await fetch('/api/registrations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-role': 'admin' },
      body: JSON.stringify(payload),
    })

    if (!res.ok) { const js = await res.json().catch(()=>({})); alert(js?.error || 'Errore creazione squadra'); return }

    // reset
    setPlayerA(null); setPlayerB(null); setBMode('player')
    mutate()
    return
  }

// ===== 3x3 / 4x4 (squadra anche incompleta su B/C/D) =====
if (!teamName.trim()) return alert('Inserisci il Nome squadra')

// obbligatori solo se il tipo è "player"
if (bMode === 'player' && !playerB) return alert('Seleziona il Giocatore B')
if (cMode === 'player' && !playerC) return alert('Seleziona il Giocatore C')
if (teamFormat === 4 && dMode === 'player' && !playerD) return alert('Seleziona il Giocatore D')

// duplicati solo tra i player scelti davvero
const ids = [
  playerA.id,
  bMode === 'player' ? playerB?.id : null,
  cMode === 'player' ? playerC?.id : null,
  teamFormat === 4 && dMode === 'player' ? playerD?.id : null,
].filter(Boolean) as string[]

if (new Set(ids).size !== ids.length) return alert('Hai selezionato lo stesso giocatore più volte')

const payload: any = {
  tournament_id: tId,
  team_name: teamName.trim(),
  team_format: teamFormat,
  a: { id: playerA.id },

  b: bMode === 'player' ? { existingId: playerB!.id } : { mode: bMode },
  c: cMode === 'player' ? { existingId: playerC!.id } : { mode: cMode },
  d: teamFormat === 4
    ? (dMode === 'player' ? { existingId: playerD!.id } : { mode: dMode })
    : null,
}

const res = await fetch('/api/registrations', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'x-role': 'admin' },
  body: JSON.stringify(payload),
})

if (!res.ok) {
  const js = await res.json().catch(()=>({}))
  alert(js?.error || 'Errore creazione squadra')
  return
}

// reset
setTeamName('')
setTeamFormat(2)
setPlayerA(null); setPlayerB(null); setPlayerC(null); setPlayerD(null)
setBMode('player'); setCMode('player'); setDMode('player')
mutate()
return
}  // ✅ CHIUDE createTeam()


  return (
    <div className="mt-registrations-page space-y-4 xl:space-y-6 p-2 sm:p-3 xl:p-6">
      <h1 className="mt-registrations-title text-xl font-semibold">Iscrizioni</h1>
      {removal&&<RegistrationRemovalDialog key={removal.id} target={removal} onClose={()=>void closeRemoval()} onRemoved={afterRemoval}/>}
      {/* intestazione */}
      <div className="mt-registrations-context flex items-end gap-3">
        <div className="flex flex-col gap-1">
          <span className="text-sm text-neutral-400">Tour</span>
          <select className="input" value={tourId} onChange={(e) => onPickTour(e.target.value)}>
            {toursList?.items?.map((tr: any) => (
              <option key={tr.id} value={tr.id}>
                {tr.name}{tr.season_start && tr.season_end ? ` (${tr.season_start}/${tr.season_end})` : ''}
              </option>
            ))}
          </select>
        </div>
      {/* Tappa */}
<div className="flex flex-col gap-1">
  <span className="text-sm text-neutral-400">Tappa</span>
  <select
    className="input"
    value={tId}
    onChange={(e) => onPickTappa(e.target.value)}
  >
    {!tappeVisibili.length && <option value="">— Nessuna tappa aperta —</option>}
    {tappeVisibili.map((t: any) => (
      <PrivateTournamentOption key={t.id} tournament={t}>
        {t.event_date ? `${t.event_date} — ` : ''}{t.name}
      </PrivateTournamentOption>
    ))}
  </select>
</div>

        <div className="mt-registrations-capacity ml-auto text-sm text-neutral-400">Max squadre: {maxTeams ?? '∞'}</div>
      </div>

      {/* NUOVA SQUADRA: A in alto (larga) + bottone a destra / B sotto con select a destra */}
      <div id="mt-registration-editor" className="mt-registrations-create card p-4 space-y-4">
        <div className="mt-reg-edit-header flex items-center justify-between gap-2"><h3 className="font-semibold">{editingId ? "Modifica squadra" : "Nuova squadra"}</h3>{editingId && <button type="button" className="btn" onClick={clearEditor}>Annulla modifica</button>}</div>
    {/* Formato + Nome squadra (Nome squadra solo 3x3/4x4) */}
<div className="mt-reg-format grid grid-cols-1 md:grid-cols-12 gap-3">
  <div className="md:col-span-3">
    <div className="text-base text-neutral-400 mb-1">Formato</div>
    <select
      className="input w-full"
      value={teamFormat}
      onChange={(e) => onChangeFormat(Number(e.target.value) as 2 | 3 | 4)}
    >
      <option value={2}>2x2</option>
      <option value={3}>3x3</option>
      <option value={4}>4x4</option>
    </select>
  </div>

  {teamFormat !== 2 && (
    <div className="md:col-span-9">
      <div className="text-base text-neutral-400 mb-1">Nome squadra</div>
      <input
        className="input w-full"
        value={teamName}
        onChange={(e) => setTeamName(e.target.value)}
        placeholder="Es. BVI Wolves"
      />
    </div>
  )}
</div>



        {/* Riga A */}
        <div className="mt-reg-player-row mt-reg-player-a grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-9">
            <div className="text-base text-neutral-400 mb-1">Giocatore A</div>
            <PlayerPicker value={playerA} onChange={setPlayerA} placeholder="Cerca Giocatore A…" />
          </div>
          <div className="md:col-span-3">
            <button className="mt-reg-add btn w-full" disabled={savingEdit} onClick={createTeam}>{savingEdit ? "Salvataggio…" : editingId ? "Conferma modifica" : "Aggiungi squadra"}</button>
          </div>
        </div>

     {/* Riga B */}
<div className="mt-reg-player-row mt-reg-player-b grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
  <div className="md:col-span-9">
    <div className="text-base text-neutral-400 mb-1">Giocatore B</div>

    {bMode === 'player' ? (
      <PlayerPicker value={playerB} onChange={setPlayerB} placeholder="Cerca Giocatore B…" />
    ) : (
      <div className="text-neutral-400 text-sm border border-neutral-800 rounded-xl px-3 py-2">
        Nessun giocatore da cercare ({bMode === 'looking' ? 'IN CERCA' : 'CDC'})
      </div>
    )}
  </div>

  <div className="md:col-span-3">
    <div className="text-base text-neutral-400 mb-1">Tipo B</div>
    <select className="input w-full" value={bMode} onChange={(e)=>setBMode(e.target.value as any)}>
      <option value="player">Giocatore</option>
      <option value="looking">In cerca</option>
      <option value="cdc">CDC</option>
    </select>
  </div>
</div>


 
{/* Riga C (solo 3x3/4x4) */}
{teamFormat !== 2 && (
  <div className="mt-reg-player-row grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
    <div className="md:col-span-9">
      <div className="text-base text-neutral-400 mb-1">Giocatore C</div>

      {cMode === 'player' ? (
        <PlayerPicker value={playerC} onChange={setPlayerC} placeholder="Cerca Giocatore C…" />
      ) : (
        <div className="text-neutral-400 text-sm border border-neutral-800 rounded-xl px-3 py-2">
          Nessun giocatore da cercare ({cMode === 'looking' ? 'IN CERCA' : 'CDC'})
        </div>
      )}
    </div>

    <div className="md:col-span-3">
      <div className="text-base text-neutral-400 mb-1">Tipo C</div>
      <select className="input w-full" value={cMode} onChange={(e)=>setCMode(e.target.value as any)}>
        <option value="player">Giocatore</option>
        <option value="looking">In cerca</option>
        <option value="cdc">CDC</option>
      </select>
    </div>
  </div>
)}


{/* Riga D (solo 4x4) */}
{teamFormat === 4 && (
  <div className="mt-reg-player-row grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
    <div className="md:col-span-9">
      <div className="text-base text-neutral-400 mb-1">Giocatore D</div>

      {dMode === 'player' ? (
        <PlayerPicker value={playerD} onChange={setPlayerD} placeholder="Cerca Giocatore D…" />
      ) : (
        <div className="text-neutral-400 text-sm border border-neutral-800 rounded-xl px-3 py-2">
          Nessun giocatore da cercare ({dMode === 'looking' ? 'IN CERCA' : 'CDC'})
        </div>
      )}
    </div>

    <div className="md:col-span-3">
      <div className="text-base text-neutral-400 mb-1">Tipo D</div>
      <select className="input w-full" value={dMode} onChange={(e)=>setDMode(e.target.value as any)}>
        <option value="player">Giocatore</option>
        <option value="looking">In cerca</option>
        <option value="cdc">CDC</option>
      </select>
    </div>
  </div>
)}
</div> 
           {/* lista iscritti */}
      <div className="mt-registrations-list-card card p-4 space-y-3">
        <div className="mt-registrations-list-heading flex items-center justify-between">
          <h3 className="font-semibold text-lg">Iscritti</h3>
          <div className="text-xs text-neutral-400">Trascina (su touch tieni premuto) o usa Sposta</div>
        </div>
        {registryError&&<p className="text-sm text-amber-400" role="status">Contatori interni temporaneamente non disponibili.</p>}
        <div className="mt-registrations-list"><RegistrationList key={tId} items={items} onReorder={onReorder} onDelete={deleteTeam} onEdit={startEdit} /></div>
      </div>

    </div>
  )
}
