import './globals.css'
import './private-tournaments.css'
import type { Metadata, Viewport } from 'next'
import AppHeader from '../components/AppHeader'
import OfflineBootstrap from '../components/OfflineBootstrap'
import AppUpdateNotice from '../components/AppUpdateNotice'
import IosPersistentZoom from '../components/IosPersistentZoom'

export const metadata: Metadata = {
  title: 'Mattabel Tornei',
  description: 'Gironi, tabelloni, risultati e classifiche dei tornei beach volley Mattabel.',
  applicationName: 'Mattabel Tornei',
  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, title: 'Mattabel Tornei', statusBarStyle: 'default' },
  icons: { apple: [{ url: '/pwa-icon/192', sizes: '192x192', type: 'image/png' }], icon: [{ url: '/pwa-icon/192', sizes: '192x192', type: 'image/png' }] },
}

// ✅ niente blocchi allo zoom qui
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="it" data-mattabel-theme="blu">
      <body className="app-admin bg-neutral-950 text-neutral-100">
        <OfflineBootstrap />
        <IosPersistentZoom />
        <AppUpdateNotice buildVersion={process.env.VERCEL_GIT_COMMIT_SHA || process.env.VERCEL_URL || process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA || 'local-development'} />
        <AppHeader />
        <main id="mattabel-main-content" className="container-admin mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-12">
          {children}
        </main>
      </body>
    </html>
  )
}
