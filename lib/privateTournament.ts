import { NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabaseAdmin'

export const privateHeaders = {
  'Cache-Control':'private, no-store, no-cache, max-age=0, must-revalidate',
  'CDN-Cache-Control':'no-store','Vercel-CDN-Cache-Control':'no-store',
  'Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow'
}
export const tokenValid = (token:unknown): token is string => typeof token==='string' && /^[a-f0-9]{64}$/.test(token)
export const privateCreationEnabled = () => process.env.VERCEL_ENV === 'production' || process.env.MATTABEL_PRIVATE_TEST === '1'
export const notFound = () => NextResponse.json({error:'Tappa non disponibile'},{status:404,headers:privateHeaders})
// The ordinary/public API never accepts access tokens for registrations/payments.
export async function publicTournamentExists(id:string) {
  const {data,error}=await getSupabaseAdmin(true).from('tournaments').select('id').eq('id',id).eq('is_private',false).maybeSingle()
  if(error)throw error
  return !!data
}
