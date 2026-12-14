// Signed staff credential, required before exposing private tournament records.
// Web Crypto works both in Next middleware (Edge) and in Node route handlers.
export const STAFF_COOKIE = 'mattabel_staff_signed'
export const STAFF_TTL = 365 * 24 * 60 * 60
type Role = 'admin' | 'coach'
const encoder = new TextEncoder()
const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b),n=>n.toString(16).padStart(2,'0')).join('')
async function key() {
  const secret = process.env.STAFF_SESSION_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.ADMIN_PASS
  if (!secret) return null
  return crypto.subtle.importKey('raw',encoder.encode('mattabel-staff-v1:'+secret),{name:'HMAC',hash:'SHA-256'},false,['sign','verify'])
}
export async function makeStaffSession(role:Role) {
  const k=await key()
  if(!k) throw new Error('Staff session not configured')
  const payload=role+'.'+(Math.floor(Date.now()/1000)+STAFF_TTL)+'.'+crypto.randomUUID()
  return payload+'.'+hex(await crypto.subtle.sign('HMAC',k,encoder.encode(payload)))
}
export async function verifyStaffSession(value?:string):Promise<Role|null>{
  if(!value)return null
  const parts=value.split('.')
  if(parts.length!==4||!['admin','coach'].includes(parts[0])||!/^\d+$/.test(parts[1])||Number(parts[1])<=Date.now()/1000||!/^[a-f0-9]{64}$/.test(parts[3]))return null
  const k=await key()
  if(!k)return null
  try{
    const sig=Uint8Array.from(parts[3].match(/../g)!,x=>parseInt(x,16))
    return await crypto.subtle.verify('HMAC',k,sig,encoder.encode(parts.slice(0,3).join('.')))?parts[0] as Role:null
  }catch{return null}
}
export async function authenticatedStaff(req:{cookies:{get(name:string):{value:string}|undefined},headers:Headers}):Promise<boolean>{
  if(await verifyStaffSession(req.cookies.get(STAFF_COOKIE)?.value))return true
  const auth=req.headers.get('authorization')||''
  if(!auth.toLowerCase().startsWith('basic ')||!process.env.ADMIN_USER||!process.env.ADMIN_PASS)return false
  try{return atob(auth.slice(6).trim())===process.env.ADMIN_USER+':'+process.env.ADMIN_PASS}catch{return false}
}
