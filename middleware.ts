// middleware.ts (o .js)
import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { authenticatedStaff } from './lib/staffSession'

// 401 con WWW-Authenticate (fa apparire il prompt basic auth)
function unauthorized(realm = 'Restricted Area') {
  return new NextResponse('Authentication required.', {
    status: 401,
    headers: { 'WWW-Authenticate': `Basic realm="${realm}", charset="UTF-8"` },
  })
}

// Basic Auth compatibile con Edge Runtime (usa atob)
function checkBasicAuth(req: NextRequest, user?: string, pass?: string) {
  if (!user || !pass) return false
  const h = req.headers.get('authorization') || ''
  if (!h.toLowerCase().startsWith('basic ')) return false
  const base64 = h.slice(6).trim()
  // atob è disponibile in runtime edge
  try {
    const decoded = atob(base64)
    const i = decoded.indexOf(':')
    const u = decoded.slice(0, i)
    const p = decoded.slice(i + 1)
    return u === user && p === pass
  } catch {
    return false
  }
}

export async function middleware(req: NextRequest) {
  const pathname = req.nextUrl.pathname

  // regole rotte
  const isAdminPage = pathname.startsWith('/admin')
  const isCoachPage = pathname.startsWith('/coach')
  const isApi = pathname.startsWith('/api')

  // Explicit read-only public routes. Staff state and payment endpoints are never
  // public merely because they share a URL prefix with an athlete endpoint.
  const readOnly = ['GET','HEAD','OPTIONS'].includes(req.method)
  const publicReads = new Set([
    '/api/tournaments','/api/tournaments/athlete','/api/tours',
    '/api/groups/public/state','/api/brackets/public',
    '/api/registrations/by-tournament','/api/app-version',
    '/api/ranking/legend-curve','/api/ranking/editions','/api/ranking/players',
    '/api/ranking/stages','/api/ranking/stages/results','/api/ranking/profile',
    '/api/ranking/totals','/api/leaderboard/settings','/api/leaderboard/snapshots','/api/leaderboard/snapshots/tours',
    '/api/branding',
  ])
  const publicRead = readOnly && (publicReads.has(pathname) || pathname.startsWith('/api/branding/image/') ||
    /^\/api\/leaderboard\/[^/]+\/[^/]+$/.test(pathname))
  const isApiPublic = pathname.startsWith('/api/auth/') || pathname.startsWith('/api/public/') || publicRead
  if (pathname.startsWith('/atleta/privato/') || req.nextUrl.searchParams.has('access')) {
    const response=NextResponse.next()
    response.headers.set('Referrer-Policy','no-referrer')
    response.headers.set('Cache-Control','private, no-store')
    response.headers.set('X-Robots-Tag','noindex, nofollow')
    if(!isApi || isApiPublic)return response
  }
  // Se non è /admin, /coach o /api protette → passa
  if (!isAdminPage && !isCoachPage && !(isApi && !isApiPublic)) {
    return NextResponse.next()
  }

  // 1) ADMIN o API protette: richiedi cookie o basic admin
  if (isAdminPage || (isApi && !isApiPublic)) {
    if (await authenticatedStaff(req)) return NextResponse.next()

    if (isApi && !isApiPublic) {
          console.warn('[MW BLOCKED]', req.method, pathname)
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }


    const u = req.nextUrl.clone()
    u.pathname = '/login-staff'
    return NextResponse.redirect(u)
  }

  // 2) COACH: basic auth dedicata
  if (isCoachPage) {
    const coachOk = checkBasicAuth(req, process.env.COACH_USER, process.env.COACH_PASS)
    if (coachOk) return NextResponse.next()
    return unauthorized('Coach Area')
  }

  return NextResponse.next()
}

export const config = {
  matcher: ['/admin/:path*', '/coach/:path*', '/api/:path*','/atleta/:path*'],
}
