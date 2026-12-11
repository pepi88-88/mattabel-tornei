'use client'

import * as React from 'react'
import Link from 'next/link'
import useSWR from 'swr'
import { publicRegistrationUrl } from '../../../lib/registrationLinks'
import styles from './tournaments.module.css'
import ThemeSwitcher from '../../../components/ThemeSwitcher'

type Tour = { id: string; name: string; season_start?: string|null; season_end?: string|null }
type Phase = 'registration' | 'groups' | 'live'
type Tournament = {
  id: string; name: string; event_date: string | null;
  phase: Phase; groupsPublic: boolean; bracketsPublic: boolean;
  registrationsCount: number | null; registration_url: string | null
}

// Always request a new URL: installed iOS web apps may retain old responses
// even after a background/foreground transition. SWR keeps its stable key.
const fetcher = (url: string) => fetch(url + (url.includes('?') ? '&' : '?') + '_fresh=' + Date.now(), {
  cache: 'no-store', headers: { 'Cache-Control': 'no-cache, no-store' },
}).then(r => {
  if (!r.ok) throw new Error(`Fetch failed: ${url}`)
  return r.json()
})

const dateFormatter = new Intl.DateTimeFormat('it-IT', {
  weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Europe/Rome'
})
const fullDateFormatter = new Intl.DateTimeFormat('it-IT', { dateStyle: 'full', timeZone: 'Europe/Rome' })
const phaseLabels: Record<Phase, string> = {
  registration: 'Iscrizioni aperte', groups: 'Gironi disponibili', live: 'Torneo in corso'
}

function DateTile({ date }: { date: string | null }) {
  const parsed = date ? new Date(date) : null
  if (!parsed || !Number.isFinite(parsed.getTime())) {
    return <div className={styles.dateTile} aria-label="Data da definire">
      <span className={styles.day}>–</span><span className={styles.month}>DA DEF.</span>
    </div>
  }
  const parts = dateFormatter.formatToParts(parsed)
  const part = (type: string) => parts.find(p => p.type === type)?.value.replace('.', '') ?? ''
  return <time className={styles.dateTile} dateTime={date!} aria-label={fullDateFormatter.format(parsed)}>
    <span className={styles.weekday}>{part('weekday')}</span>
    <span className={styles.day}>{part('day')}</span>
    <span className={styles.month}>{part('month')}</span>
  </time>
}

export default function AthleteTappePage() {
  const [tours, setTours] = React.useState<Tour[]>([])
  const [tourId, setTourId] = React.useState('')

  React.useEffect(() => {
    (async () => {
      try {
        const data = await fetcher('/api/tours') as { items: Tour[] }
        const items = data?.items ?? []
        setTours(items)
        const saved = localStorage.getItem('selectedTourId')
        const next = saved && items.some(t => t.id === saved) ? saved : items[0]?.id ?? ''
        setTourId(next)
        if (next) localStorage.setItem('selectedTourId', next)
      } catch (e) {
        console.error(e)
        setTours([])
        setTourId('')
      }
    })()
  }, [])

  const tournamentKey = tourId ? '/api/tournaments/athlete?tour_id=' + encodeURIComponent(tourId) : null
  // Do not briefly display old visibility flags from the shared SWR cache on entry.
  const [freshKey, setFreshKey] = React.useState('')
  const { data, error, mutate } = useSWR<{items:Tournament[]}>(
    tournamentKey, fetcher, {
      refreshInterval: 5000, focusThrottleInterval: 0, dedupingInterval: 0,
      revalidateOnMount: true, revalidateOnFocus: true, revalidateOnReconnect: true,
      onSuccess: (_data, key) => setFreshKey(key),
    }
  )
  // Standalone iOS and restored tabs may not emit a normal window focus.
  React.useEffect(() => {
    const refresh = () => { if (document.visibilityState === 'visible') void mutate() }
    window.addEventListener('pageshow', refresh)
    window.addEventListener('focus', refresh)
    window.addEventListener('online', refresh)
    window.addEventListener('mattabel:refresh-tournaments', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.removeEventListener('pageshow', refresh)
      window.removeEventListener('focus', refresh)
      window.removeEventListener('online', refresh)
      window.removeEventListener('mattabel:refresh-tournaments', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [mutate])
  const tappe = data?.items ?? []

  return <div className="mt-athlete-tournaments space-y-4">
    <h1 className="sr-only">Tornei attivi</h1>
    <div className={styles.toolbar}>
      <div className={styles.tourPicker}>
        <label htmlFor="athlete-tour" className={styles.tourLabel}>Tour</label>
        <select id="athlete-tour" className="input max-w-full" value={tourId}
          onChange={e => { if (e.target.value !== tourId) setFreshKey(''); setTourId(e.target.value); localStorage.setItem('selectedTourId', e.target.value) }}>
          {tours.map(tr => <option key={tr.id} value={tr.id}>
            {tr.name}{tr.season_start && tr.season_end ? ` (${tr.season_start}/${tr.season_end})` : ''}
          </option>)}
        </select>
      </div>
      <div className={styles.mobileTheme}><ThemeSwitcher area="atleta" /></div>
    </div>
    <div className="mt-athlete-tournament-list card p-4">
      {!tourId ? <div className="text-sm text-neutral-500">Seleziona un tour.</div>
        : error ? <div role="alert" className="text-sm">Caricamento non riuscito. <button className="underline" onClick={() => void mutate()}>Riprova</button></div>
        : freshKey !== tournamentKey || !data ? <div className="text-sm text-neutral-500">Caricamento…</div>
        : !tappe.length ? <div className="text-sm text-neutral-500">Nessuna tappa disponibile per questo tour.</div>
        : <ul className={styles.list}>
          {tappe.map(t => {
            const online = t.groupsPublic || t.bracketsPublic
            const url = !online ? publicRegistrationUrl(t.registration_url) : null
            const base = `/atleta/tornei/${encodeURIComponent(tourId)}`
            const query = `?tid=${encodeURIComponent(t.id)}&tname=${encodeURIComponent(t.name)}`
            return <li key={t.id} className={styles.tournament}>
              <div className={styles.summary}>
                <DateTile date={t.event_date}/>
                <div className={styles.details}>
                  <h2 className={styles.name}>{t.name}</h2>
                  <div className={styles.meta}>
                    <span className={styles.status} data-phase={t.phase}>
                      <span className={styles.dot} aria-hidden="true"/>{phaseLabels[t.phase]}
                    </span>
                    {!online && t.registrationsCount !== null &&
                      <span className={styles.count}>
                        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M22 21v-2a4 4 0 0 0-3-3.9"/><circle cx="9" cy="7" r="4"/><path d="M16 3.1a4 4 0 0 1 0 7.8"/></svg>
                        {t.registrationsCount} {t.registrationsCount === 1 ? 'coppia iscritta' : 'coppie iscritte'}
                      </span>}
                  </div>
                </div>
              </div>
              <div className={styles.actions}>
                {!online && <>
                  <Link className={styles.action} href={base + '/iscritti' + query}>Iscritti</Link>
                  {url && <a className={`${styles.action} ${styles.primary}`} href={url} target="_blank" rel="noopener noreferrer"
                    aria-label={'Iscriviti al torneo ' + t.name + ' (Google Forms, nuova scheda)'}>
                    Iscriviti <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M13 5h6v6M19 5l-9 9"/><path d="M19 13v6H5V5h6"/></svg>
                  </a>}
                </>}
                {t.groupsPublic && <Link className={styles.action} href={base + '/gironi' + query}>Gironi</Link>}
                {t.bracketsPublic && <Link className={styles.action} href={base + '/tabellone' + query}>Tabellone finale</Link>}
              </div>
            </li>
          })}
        </ul>}
    </div>
  </div>
}
