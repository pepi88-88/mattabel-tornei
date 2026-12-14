'use client'

import * as React from 'react'
import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'
import BrandLogo from '../../components/BrandLogo'
import ThemeSwitcher from '../../components/ThemeSwitcher'
import styles from './athlete-layout.module.css'
import NavigationIcon, { type NavigationIconName } from '../../components/NavigationIcon'

const ORANGE = 'rgb(240,125,0)'

function NavBtn({ href, label, icon }:{ href:string; label:string; icon:NavigationIconName }) {
  const pathname = usePathname()
  const active = pathname?.startsWith(href)
  return (
    <Link
      href={href}
      onClick={event => {
        if (href === '/atleta/tornei' && pathname === href) {
          event.preventDefault()
          window.dispatchEvent(new Event('mattabel:refresh-tournaments'))
        }
      }}
      className={[
        'inline-flex items-center justify-center',
        'h-11 px-4 rounded-md my-2 mt-athlete-nav-link',
        'min-w-[180px] md:min-w-[160px] sm:min-w-[140px] xs:min-w-[120px]',
        'bg-[--brand-navy] border border-neutral-700',
        'text-[15px] font-medium hover:border-neutral-500 transition-colors',
      ].join(' ')}
      style={active ? { borderColor: ORANGE } : undefined}
    >
      <span className="mt-nav-icon"><NavigationIcon name={icon} /></span><span className="truncate">{label}</span>
    </Link>
  )
}

function ExitBtn(){
  return (
    <button
      className="mt-athlete-exit inline-flex items-center justify-center h-11 px-4 rounded-md my-2
                 min-w-[180px] md:min-w-[160px] sm:min-w-[140px] xs:min-w-[120px]
                 bg-transparent border border-neutral-700 hover:border-neutral-500"
      onClick={()=>{ localStorage.removeItem('role'); location.href='/' }}
      title="Esci"
    >
      <span className="mt-nav-icon"><NavigationIcon name="logout" /></span>Esci
    </button>
  )
}

function AthleteLayoutInner({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const params=useSearchParams()
  const access=params.get('access')||''
  const privatePage=pathname?.startsWith('/atleta/privato/')||!!access
  const insideTournament = pathname?.startsWith('/atleta/tornei/') && pathname !== '/atleta/tornei/'
  return (
    <div className={`mt-athlete-shell min-h-screen flex flex-col ${styles.shell}`}>
      {/* Header sticky identico allo staff */}
      <header
        className={`athlete-topbar sticky top-0 z-40 bg-neutral-950/95 backdrop-blur header-shadow ${styles.topbar}`}
        style={{ borderBottom: '1px solid rgba(255,255,255,.06)' }}
      >
        <div className={`athlete-topline container-admin mx-auto px-4 sm:px-6 lg:px-8 ${styles.topline}`}>
          <div className="mt-athlete-brand"><BrandLogo width={62} height={62} className="mt-header-brand-img" alt="Logo Mattabel" /></div>
          <nav aria-label="Navigazione atleta" className="athlete-navigation flex flex-wrap gap-2">
            {privatePage ? (access?<NavBtn href={'/atleta/privato/'+encodeURIComponent(access)} label="Tappa privata" icon="back" />:<span className="mt-private-badge">🔒 Tappa privata</span>) : <>
            <NavBtn href="/atleta/tornei" label={insideTournament ? "Indietro" : "Tornei attivi"} icon={insideTournament ? "back" : "tour"} />
            <NavBtn href="/atleta/classifica" label="Classifica generale" icon="ranking" /></>}
            <ExitBtn />
          </nav>
          <div className={styles.desktopTheme}><ThemeSwitcher area="atleta" /></div>
        </div>
        <div className="brand-strip" />
      </header>

      {/* Logo sotto (non-sticky) */}
      <div className="athlete-logo-below container-admin mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-center py-4">
          <BrandLogo width={96} height={96} className="mt-athlete-secondary-logo" alt="Logo Mattabel" />
        </div>
      </div>

      {/* Contenuto */}
      <main className="mt-athlete-main flex-1 container-admin mx-auto px-4 sm:px-6 lg:px-8 py-4">
        {children}
      </main>
    </div>
  )
}

export default function AthleteLayout({children}:{children:React.ReactNode}){return <React.Suspense fallback={null}><AthleteLayoutInner>{children}</AthleteLayoutInner></React.Suspense>}
