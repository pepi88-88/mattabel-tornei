import type { Viewport } from 'next'
import AthleteLayoutClient from './AthleteLayoutClient'

// The athlete UI owns its content, ranking and bracket zooms. Keep the
// mobile browser viewport at its natural size so the navbar never scales
// or slides outside the screen, including after returning from Staff.
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  minimumScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
}

export default function AthleteLayout({children}: {children: React.ReactNode}) {
  return <AthleteLayoutClient>{children}</AthleteLayoutClient>
}
