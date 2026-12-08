import { db } from '../db.ts'
import { gunTR } from '../tarih.ts'
import { computePosition, valuePosition, type Tx } from './portfolio.ts'
import { resolvePrice, fundCacheAge, refreshFund } from './prices.ts'

export async function buildPortfolio() {
  const assets = db.prepare('SELECT * FROM assets ORDER BY type, name').all() as any[]
  const txs = db.prepare('SELECT * FROM transactions').all() as (Tx & { asset_id: number })[]
  const byAsset = new Map<number, Tx[]>()
  for (const t of txs) (byAsset.get(t.asset_id) ?? byAsset.set(t.asset_id, []).get(t.asset_id)!).push(t)

  const positions = await Promise.all(assets.map(async (a) => {
    const list = byAsset.get(a.id) ?? []
    const pos = computePosition(list)
    if (a.type === 'fund' && pos.qty > 0 && fundCacheAge(a.code) > 12 * 3600_000) refreshFund(a.code).catch(() => {})
    const { quote, stale } = pos.qty > 0 ? await resolvePrice(a) : { quote: null, stale: false }
    const v = valuePosition(pos, quote?.bid ?? null, quote?.prevClose ?? null)
    return {
      asset: a, ...pos, ...v,
      price: quote?.bid ?? null, ask: quote?.ask ?? null, fetchedAt: quote?.fetchedAt ?? null, stale: stale || (pos.qty > 0 && !quote),
      transactions: [...list].sort((x, y) => y.date.localeCompare(x.date) || y.id - x.id),
    }
  }))

  const open = positions.filter((p) => p.qty > 0)
  const sum = (f: (p: (typeof open)[number]) => number | null) => open.reduce((s, p) => s + (f(p) ?? 0), 0)
  const byType: Record<string, { value: number; cost: number }> = {}
  for (const p of open) {
    const t = (byType[p.asset.type] ??= { value: 0, cost: 0 })
    t.value += p.value ?? 0
    t.cost += p.cost
  }
  const value = sum((p) => p.value), cost = sum((p) => p.cost), dayChange = sum((p) => p.dayChange)
  // Kâr/zarar yalnızca parasını ödediğin kısım üzerinden; hediye/miras ayrı gösterilir.
  const paidValue = sum((p) => p.paidValue), giftValue = sum((p) => p.giftValue), pnl = sum((p) => p.pnl)
  // Günlük yüzde: ödenen kısmın dünkü değerine göre (hediyeler hariç).
  const prev = paidValue - dayChange
  return {
    positions,
    totals: {
      value, cost, dayChange, dayPct: prev > 0 ? (dayChange / prev) * 100 : 0,
      paidValue, giftValue, pnl, pnlPct: cost > 0 ? (pnl / cost) * 100 : 0,
      realized: positions.reduce((s, p) => s + p.realized, 0),
      byType, missing: open.filter((p) => p.value == null).length, openCount: open.length,
    },
  }
}

export async function takeSnapshot() {
  const { totals } = await buildPortfolio()
  if (!totals.value || totals.missing > 0) return
  const date = gunTR()
  db.prepare(`INSERT INTO snapshots (date, total_value_try, total_cost_try, by_type_json, paid_value_try) VALUES (?,?,?,?,?)
    ON CONFLICT(date) DO UPDATE SET total_value_try=excluded.total_value_try, total_cost_try=excluded.total_cost_try, by_type_json=excluded.by_type_json, paid_value_try=excluded.paid_value_try`)
    .run(date, totals.value, totals.cost, JSON.stringify(totals.byType), totals.paidValue)
}
