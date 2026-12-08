import type { Quote } from '../types.ts'

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126 Safari/537.36'

export function parseYahoo(json: any, now = Date.now()): (Quote & { name: string }) | null {
  const res = json?.chart?.result?.[0]
  const meta = res?.meta
  const price = meta?.regularMarketPrice
  if (typeof price !== 'number') return null
  // Günlük değişim: kapanış dizisinde sondan bir önceki değer (5 günlük aralık)
  const closes: unknown[] = res.indicators?.quote?.[0]?.close ?? []
  const valid = closes.filter((c): c is number => typeof c === 'number')
  const prev = valid.length >= 2 ? valid[valid.length - 2] : (meta.chartPreviousClose ?? null)
  return { bid: price, ask: null, prevClose: prev, fetchedAt: now, name: meta.longName ?? meta.shortName ?? meta.symbol }
}

export async function getYahoo(code: string) {
  const sym = encodeURIComponent(`${code.toUpperCase()}.IS`)
  const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${sym}?range=5d&interval=1d`, {
    headers: { 'User-Agent': UA },
    signal: AbortSignal.timeout(10000),
  })
  if (!r.ok) return null
  return parseYahoo(await r.json())
}
