import type { Quote } from '../types.ts'
import { gunTR } from '../tarih.ts'

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126 Safari/537.36'
const TYPES = ['YAT', 'EMK', 'BYF'] as const
const fundType = new Map<string, string>()

const ymd = (daysAgo: number) => gunTR(Date.now() - daysAgo * 864e5).replace(/-/g, '')

// TEFAS ~6 istek/dk kabul ediyor: istekler sıralı ve aralıklı gönderilir.
let chain: Promise<unknown> = Promise.resolve()
let lastCall = 0
function queued<T>(fn: () => Promise<T>): Promise<T> {
  const run = chain.then(async () => {
    const wait = lastCall + 10_500 - Date.now()
    if (wait > 0) await new Promise((r) => setTimeout(r, wait))
    try { return await fn() } finally { lastCall = Date.now() }
  })
  chain = run.catch(() => {})
  return run
}

async function request(type: string, code: string, bas = ymd(10), bit = ymd(0)) {
  const r = await fetch('https://www.tefas.gov.tr/api/funds/fonGnlBlgSiraliGetir', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: 'https://www.tefas.gov.tr',
      Referer: 'https://www.tefas.gov.tr/tr/fon-verileri',
      'User-Agent': UA,
    },
    body: JSON.stringify({ fonTipi: type, fonKodu: code, basTarih: bas, bitTarih: bit, basSira: 1, bitSira: 100000, dil: 'TR' }),
    signal: AbortSignal.timeout(15000),
  })
  if (!r.ok) throw new Error(`TEFAS ${r.status}`)
  return r.json() as Promise<any>
}

export function parseTefas(json: any, now = Date.now()): (Quote & { name: string; date: string }) | null {
  const rows: any[] = (json?.resultList ?? []).filter((x: any) => typeof x?.fiyat === 'number')
  if (!rows.length) return null
  rows.sort((a, b) => String(b.tarih).localeCompare(String(a.tarih)))
  return { bid: rows[0].fiyat, ask: null, prevClose: rows[1]?.fiyat ?? null, fetchedAt: now, name: rows[0].fonUnvan, date: rows[0].tarih }
}

export function getTefas(code: string) {
  code = code.toUpperCase()
  return queued(async () => {
    const known = fundType.get(code)
    for (const t of known ? [known] : TYPES) {
      const q = parseTefas(await request(t, code))
      if (q) { fundType.set(code, t); return q }
    }
    return null
  })
}

/** Bir tarih aralığındaki günlük fiyatlar (TEFAS en çok 1 aylık aralık kabul ediyor). */
export function getTefasRange(code: string, bas: string, bit: string) {
  code = code.toUpperCase()
  const f = (d: string) => d.replace(/-/g, '')
  return queued(async () => {
    const known = fundType.get(code)
    for (const t of known ? [known] : TYPES) {
      const rows: any[] = ((await request(t, code, f(bas), f(bit)))?.resultList ?? []).filter((x: any) => typeof x?.fiyat === 'number')
      if (rows.length) {
        fundType.set(code, t)
        return rows.map((x) => ({ tarih: tefasTarih(x.tarih), kapanis: x.fiyat as number })).sort((a, b) => a.tarih.localeCompare(b.tarih))
      }
    }
    return []
  })
}
// TEFAS tarihi "1733097600000" (ms) ya da "2026-12-08" biçiminde gelebiliyor.
const tefasTarih = (v: unknown) => /^\d{10,}$/.test(String(v)) ? gunTR(Number(v)) : String(v).slice(0, 10)
