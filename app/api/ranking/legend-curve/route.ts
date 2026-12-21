import { NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabaseAdmin'

// (opzionali ma utili nei deploy su Vercel/Edge)
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const revalidate = 0
export const fetchCache = 'force-no-store'
const headers = { 'Cache-Control': 'private, no-store, no-cache, max-age=0, must-revalidate', 'CDN-Cache-Control': 'no-store', 'Vercel-CDN-Cache-Control': 'no-store' }

// Tipi lato API
type Bucket = 'S' | 'M' | 'L' | 'XL'
type ScoreCfg = { base: number; minLast: number; curvePercent: number }
type ScoreCfgWire = { base: number; min_last: number; curve_percent: number }

// Helpers di mapping
const fromRow = (r: any): ScoreCfg => ({
  base: Number(r.base ?? 100),
  minLast: Number(r.min_last ?? 10),
  curvePercent: Number(r.curve_percent ?? 100),
})
const toRow = (bucket: Bucket, v: ScoreCfg): ScoreCfgWire & { bucket: Bucket } => ({
  bucket,
  base: Number(v.base ?? 100),
  min_last: Number(v.minLast ?? 10),
  curve_percent: Number(v.curvePercent ?? 100),
})

// ========== GET /api/ranking/legend-curve ==========
export async function GET() {
  try {
    const { data, error } = await getSupabaseAdmin(true)
      .from('rank_legend_curve')
      .select('bucket, base, min_last, curve_percent')

    if (error) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 500, headers })
    }

    const map = new Map<string, ScoreCfg>()
    ;(data || []).forEach((r: any) => map.set(String(r.bucket).toUpperCase(), fromRow(r)))

    const settings = {
      S: map.get('S') || { base: 100, minLast: 10, curvePercent: 100 },
      M: map.get('M') || { base: 100, minLast: 10, curvePercent: 100 },
      L: map.get('L') || { base: 100, minLast: 10, curvePercent: 100 },
      XL: map.get('XL') || { base: 100, minLast: 10, curvePercent: 100 },
    }

    return NextResponse.json({ ok: true, settings }, { headers })
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || 'GET failed' }, { status: 500, headers })
  }
}

// ========== PUT /api/ranking/legend-curve ==========
export async function PUT(req: Request) {
  try {
    const body = await req.json().catch(() => ({}))
    const settings = body?.settings as { S: ScoreCfg; M: ScoreCfg; L: ScoreCfg; XL: ScoreCfg } | null

    if (!settings || !(['S','M','L','XL'] as Bucket[]).every(k=>settings[k]&&[settings[k].base,settings[k].minLast,settings[k].curvePercent].every(v=>typeof v==='number'&&Number.isFinite(v)))) {
      return NextResponse.json({ ok: false, error: 'settings missing' }, { status: 400, headers })
    }

    // Upsert delle 4 righe S/M/L/XL
    const rows = (['S','M','L','XL'] as Bucket[]).map(b => toRow(b, (settings as any)[b]))

    const { error: upErr } = await getSupabaseAdmin(true)
      .rpc('mattabel_save_rank_curve', { p_settings: rows })

    if (upErr) {
      return NextResponse.json({ ok: false, error: upErr.message }, { status: 500, headers })
    }

    return NextResponse.json({ ok: true }, { headers })
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || 'PUT failed' }, { status: 500, headers })
  }
}
