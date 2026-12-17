import { db, dbAcik } from '../db.ts'
import type { Quote } from '../types.ts'
import { gunTR } from '../tarih.ts'
import { haremGetir } from '../sources/harem.ts'
import { getTruncgil } from '../sources/fallback.ts'
import { getBank } from '../sources/bank.ts'
import { getYahoo } from '../sources/yahoo.ts'
import { getTefas } from '../sources/tefas.ts'

export interface Priced { quote: Quote | null; stale: boolean }
export interface AssetKey { type: string; code: string; price_source: string }

export const haremCode = (type: string, code: string) => (type === 'fx' ? `${code}TRY` : code)

function saveCache(source: string, code: string, q: Quote) {
  if (!dbAcik()) return // kasa kapandıysa önbelleğe yazma
  db.prepare(`INSERT INTO price_cache (source, code, bid, ask, prev_close, fetched_at) VALUES (?,?,?,?,?,?)
    ON CONFLICT(source, code) DO UPDATE SET bid=excluded.bid, ask=excluded.ask, prev_close=excluded.prev_close, fetched_at=excluded.fetched_at`)
    .run(source, code, q.bid, q.ask, q.prevClose, q.fetchedAt)
}

function readCache(source: string, code: string): Quote | null {
  if (!dbAcik()) return null
  const r = db.prepare('SELECT * FROM price_cache WHERE source=? AND code=?').get(source, code) as any
  return r ? { bid: r.bid, ask: r.ask, prevClose: r.prev_close, fetchedAt: r.fetched_at } : null
}

async function live(a: AssetKey): Promise<Quote | null> {
  const { type, code, price_source: src } = a
  if (type === 'cash') return { bid: 1, ask: 1, prevClose: 1, fetchedAt: Date.now() }
  if (src === 'yahoo') return getYahoo(code)
  if (src.startsWith('bank:')) return getBank(src.slice(5), type, code)
  if (src === 'tefas') return null // fon fiyatı yalnızca önbellekten okunur, arka planda yenilenir
  // Harem cevap vermezse (ya da kodu tanımazsa) Truncgil.
  return (await haremFiyat(type, code)) ?? getTruncgil(haremCode(type, code))
}

/** Harem fiyatı, yedeğe düşmeden. taze: önbelleği atla (kaynak testi). */
export function haremFiyat(type: string, code: string, taze = false) {
  const hc = haremCode(type, code)
  return hc === 'PLATIN' ? platinGram(taze) : haremGetir(hc, gunTR(), taze)
}

const FRESH_MS = 90_000
export async function resolvePrice(a: AssetKey): Promise<Priced> {
  const key = a.type === 'cash' ? 'cash' : a.price_source
  const cached = readCache(key, a.code)
  if (a.price_source !== 'harem' && cached && Date.now() - cached.fetchedAt < FRESH_MS) return { quote: cached, stale: false }
  try {
    let q = await live(a)
    // Günlük değişimin dayanağı gün içinde sabit kalsın: kaynak kapanışı vermediyse aynı günün kaydını kullan.
    if (q && q.prevClose == null && cached?.prevClose != null && gunTR(cached.fetchedAt) === gunTR())
      q = { ...q, prevClose: cached.prevClose }
    if (q) {
      saveCache(key, a.code, q)
      return { quote: q, stale: false }
    }
  } catch (e) {
    console.warn(`fiyat alınamadı ${key}/${a.code}:`, (e as Error).message)
  }
  if (!cached) return { quote: null, stale: true }
  const maxAge = a.price_source === 'tefas' ? 36 * 3600_000 : 5 * 60_000
  return { quote: cached, stale: Date.now() - cached.fetchedAt > maxAge }
}

// Fon fiyatları: TEFAS kuyruğu yavaş (≈10 sn/istek), bu yüzden arka planda tek tek yenilenir.
export async function refreshFund(code: string) {
  const q = await getTefas(code)
  if (q) saveCache('tefas', code.toUpperCase(), q)
  return q
}

export async function refreshAllFunds() {
  const rows = db.prepare(`SELECT DISTINCT code FROM assets WHERE type='fund'`).all() as { code: string }[]
  for (const { code } of rows) {
    try { await refreshFund(code) } catch (e) { console.warn('TEFAS', code, (e as Error).message) }
  }
}

export function fundCacheAge(code: string) {
  const c = readCache('tefas', code)
  return c ? Date.now() - c.fetchedAt : Infinity
}

// Harem "PLATIN" kilogram başına USD veriyor; defter gram başına TL ister.
async function platinGram(taze = false): Promise<Quote | null> {
  const p = await haremGetir('PLATIN', gunTR(), taze), u = await haremGetir('USDTRY', gunTR())
  if (!p || !u) return null
  const g = (usdKg: number | null, kur: number | null) => (usdKg != null && kur != null ? (usdKg / 1000) * kur : null)
  return { bid: g(p.bid, u.bid)!, ask: g(p.ask, u.ask ?? u.bid), prevClose: g(p.prevClose, u.prevClose), fetchedAt: Math.max(p.fetchedAt, u.fetchedAt) }
}
