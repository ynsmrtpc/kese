export interface Tx {
  side: 'buy' | 'sell'
  quantity: number
  unit_price_try: number
  fee_try: number
  date: string
  id: number
  // 1: hediye/miras partisi (düğün takısı gibi). Maliyeti yoktur, kâr/zarara katılmaz.
  gift?: number
}

export interface Position {
  qty: number
  // Parasını ödediğin kısım ve maliyeti (ağırlıklı ortalama)
  paidQty: number
  cost: number
  avgCost: number
  // Hediye/miras olarak gelen, maliyetsiz kısım
  giftQty: number
  realized: number
  since: string | null
}

// İki havuz: ödenen partiler ağırlıklı ortalama maliyetle, hediyeler maliyetsiz tutulur.
// Satış önce ödenen havuzdan düşer ve yalnızca o kısım gerçekleşen K/Z üretir; hediye
// havuzundan satılan kısım kâr sayılmaz (zaten maliyeti yoktu).
export function computePosition(txs: Tx[]): Position {
  let paidQty = 0, cost = 0, giftQty = 0, realized = 0
  let since: string | null = null
  const sorted = [...txs].sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id)
  for (const t of sorted) {
    if (t.side === 'buy') {
      if (paidQty + giftQty < 1e-9) since = t.date
      if (t.gift) giftQty += t.quantity
      else {
        paidQty += t.quantity
        cost += t.quantity * t.unit_price_try + t.fee_try
      }
      continue
    }
    const fromPaid = Math.min(t.quantity, paidQty)
    const avg = paidQty > 0 ? cost / paidQty : 0
    realized += fromPaid * (t.unit_price_try - avg) - t.fee_try
    paidQty -= fromPaid
    cost -= fromPaid * avg
    giftQty -= Math.min(t.quantity - fromPaid, giftQty)
  }
  if (paidQty < 1e-9) { paidQty = 0; cost = 0 }
  if (giftQty < 1e-9) giftQty = 0
  const qty = paidQty + giftQty
  return { qty, paidQty, cost, avgCost: paidQty > 0 ? cost / paidQty : 0, giftQty, realized, since: qty > 0 ? since : null }
}

export interface Valued {
  value: number | null
  // Ödenen kısmın bugünkü değeri ve onun kâr/zararı; hediyeler burada yok.
  paidValue: number | null
  giftValue: number | null
  dayChange: number | null
  pnl: number | null
  pnlPct: number | null
  dayPct: number | null
}

export function valuePosition(p: Position, bid: number | null, prevClose: number | null): Valued {
  if (bid == null) return { value: null, paidValue: null, giftValue: null, dayChange: null, pnl: null, pnlPct: null, dayPct: null }
  const paidValue = p.paidQty * bid
  const giftValue = p.giftQty * bid
  const pnl = p.paidQty > 0 ? paidValue - p.cost : null
  // Hediyeler kâr/zarara hiç katılmaz: günlük değişim de yalnızca ödenen kısım üzerinden.
  const dayChange = prevClose != null && prevClose > 0 && p.paidQty > 0 ? p.paidQty * (bid - prevClose) : null
  return {
    value: paidValue + giftValue, paidValue, giftValue, pnl, dayChange,
    pnlPct: pnl != null && p.cost > 0 ? (pnl / p.cost) * 100 : null,
    dayPct: prevClose != null && prevClose > 0 ? ((bid - prevClose) / prevClose) * 100 : null,
  }
}
