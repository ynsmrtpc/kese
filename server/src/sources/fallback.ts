import type { Quote } from '../types.ts'

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126 Safari/537.36'

// Truncgil: Harem koparsa döviz/altın için yedek kaynak (PLAN.md).
const TRUNC_MAP: Record<string, string> = {
  USDTRY: 'USD', EURTRY: 'EUR', GBPTRY: 'GBP', CHFTRY: 'CHF',
  ALTIN: 'GRA', CEYREK_YENI: 'CEYREKALTIN', YARIM_YENI: 'YARIMALTIN', TEK_YENI: 'TAMALTIN', ATA_YENI: 'ATAALTIN',
}
let truncCache: { at: number; data: any } | null = null

async function trunc() {
  if (truncCache && Date.now() - truncCache.at < 5 * 60_000) return truncCache.data
  const r = await fetch('https://finans.truncgil.com/v4/today.json', { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(10000) })
  const data = await r.json()
  truncCache = { at: Date.now(), data }
  return data
}

export async function getTruncgil(haremCode: string): Promise<Quote | null> {
  const key = TRUNC_MAP[haremCode]
  if (!key) return null
  const d = (await trunc())?.[key]
  const bid = Number(d?.Buying)
  if (!Number.isFinite(bid) || bid <= 0) return null
  const ask = Number(d?.Selling)
  const ch = Number(d?.Change) // yüzde
  return { bid, ask: Number.isFinite(ask) ? ask : null, prevClose: Number.isFinite(ch) ? bid / (1 + ch / 100) : null, fetchedAt: Date.now() }
}
