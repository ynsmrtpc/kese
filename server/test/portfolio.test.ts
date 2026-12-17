import { test } from 'node:test'
import assert from 'node:assert/strict'
import { computePosition, valuePosition } from '../src/services/portfolio.ts'
import { parseTr } from '../src/sources/num.ts'
import { parseFxPage, parseGoldPage } from '../src/sources/bank.ts'
import { parseYahoo } from '../src/sources/yahoo.ts'
import { parseTefas } from '../src/sources/tefas.ts'
import { parseKurDegisim } from '../src/sources/harem.ts'

const tx = (id: number, side: 'buy' | 'sell', quantity: number, p: number, date = '2026-01-01', fee = 0) =>
  ({ id, side, quantity, unit_price_try: p, fee_try: fee, date })

test('ağırlıklı ortalama maliyet', () => {
  const p = computePosition([tx(1, 'buy', 10, 100), tx(2, 'buy', 10, 200)])
  assert.equal(p.qty, 20); assert.equal(p.avgCost, 150); assert.equal(p.cost, 3000)
})
test('satış ortalamayı değiştirmez, gerçekleşen K/Z üretir', () => {
  const p = computePosition([tx(1, 'buy', 10, 100), tx(2, 'sell', 4, 150, '2026-02-01')])
  assert.equal(p.qty, 6); assert.equal(p.avgCost, 100); assert.equal(p.realized, 200)
})
test('komisyon maliyete eklenir; tamamen satılınca sıfırlanır', () => {
  assert.equal(computePosition([tx(1, 'buy', 10, 100, '2026-01-01', 10)]).cost, 1010)
  const p = computePosition([tx(1, 'buy', 5, 10), tx(2, 'sell', 5, 12, '2026-01-02')])
  assert.equal(p.qty, 0); assert.equal(p.cost, 0); assert.equal(p.realized, 10)
})
test('değerleme ve günlük değişim', () => {
  const pos = { qty: 2, paidQty: 2, giftQty: 0, cost: 200, avgCost: 100, realized: 0, since: null }
  const v = valuePosition(pos, 120, 110)
  assert.equal(v.value, 240); assert.equal(v.pnl, 40); assert.equal(v.dayChange, 20); assert.equal(v.pnlPct, 20)
  assert.equal(valuePosition(pos, null, null).value, null)
})
test('TR sayı biçimi', () => {
  assert.equal(parseTr('6.148,85'), 6148.85); assert.equal(parseTr('50,6152'), 50.6152); assert.equal(parseTr(''), null)
})
test('doviz.com parser', () => {
  const fx = parseFxPage('<table><tr><td>USD</td><td class="rate-val">50,6152</td><td class="rate-val">51,6391</td></tr></table>')
  assert.equal(fx.get('USD')?.bid, 50.6152); assert.equal(fx.get('USD')?.ask, 51.6391)
  const g = parseGoldPage('<table><tr><td data-socket-key="5-gram-altin" data-socket-attr="bid">6.148,85</td><td data-socket-key="5-gram-altin" data-socket-attr="ask">6.273,01</td></tr></table>')
  assert.equal(g.get('gram-altin')?.bid, 6148.85); assert.equal(g.get('gram-altin')?.ask, 6273.01)
  assert.equal(g.get('gram-altin')?.prevClose, null)
  const gc = parseGoldPage('<table><tr><td data-socket-key="5-gram-altin" data-socket-attr="bid">6.300,00</td><td data-socket-key="5-gram-altin" data-socket-attr="c">%5,00</td><td data-socket-key="5-gumus" data-socket-attr="bid">80,00</td><td data-socket-key="5-gumus" data-socket-attr="c">%-20,00</td></tr></table>')
  assert.equal(gc.get('gram-altin')?.prevClose, 6000); assert.equal(gc.get('gumus')?.prevClose, 100)
})
test('yahoo / tefas / harem parser', () => {
  const y = parseYahoo({ chart: { result: [{ meta: { regularMarketPrice: 310.5, symbol: 'THYAO.IS' }, indicators: { quote: [{ close: [300, 305, 310.5] }] } }] } })
  assert.equal(y?.bid, 310.5); assert.equal(y?.prevClose, 305)
  const t = parseTefas({ resultList: [{ tarih: '2026-12-07', fiyat: 0.915251, fonUnvan: 'X' }, { tarih: '2026-12-08', fiyat: 0.895057, fonUnvan: 'X' }] })
  assert.equal(t?.bid, 0.895057); assert.equal(t?.prevClose, 0.915251)
  // kur_degisim: [0] dünün gün sonu, [1] son fiyat; kayıt saati Türkiye saati
  const h = parseKurDegisim({ error: false, data: { data: [
    { alis: '51.2430', satis: '51.3040', kayit_tarihi: '2026-12-16 23:59:01' },
    { alis: '51.2480', satis: '51.2970', kayit_tarihi: '2026-12-17 14:49:01' },
  ] } })!
  assert.equal(h.bid, 51.248); assert.equal(h.ask, 51.297); assert.equal(h.prevClose, 51.243)
  assert.equal(h.fetchedAt, Date.parse('2026-12-17T11:49:01Z'))
  // Tek kayıt: önceki kapanış yok; boş veri: fiyat yok; error: true: hata
  assert.equal(parseKurDegisim({ data: { data: [{ alis: 6112.4, satis: 6132.67, kayit_tarihi: '2026-12-17 14:49:01' }] } })?.prevClose, null)
  assert.equal(parseKurDegisim({ data: { data: [] } }), null)
  assert.throws(() => parseKurDegisim({ error: true, message: 'geçersiz kod' }), /geçersiz kod/)
})

const gift = (id: number, quantity: number, date = '2025-06-01') =>
  ({ id, side: 'buy' as const, quantity, unit_price_try: 0, fee_try: 0, date, gift: 1 })

test('hediye partisi maliyetsiz tutulur, kâr/zarara katılmaz', () => {
  // Düğünde 10 çeyrek takıldı, sonra 5600 TL'den 2 çeyrek alındı.
  const p = computePosition([gift(1, 10), tx(2, 'buy', 2, 5600, '2025-12-01')])
  assert.equal(p.qty, 12); assert.equal(p.giftQty, 10); assert.equal(p.paidQty, 2)
  assert.equal(p.cost, 11200); assert.equal(p.avgCost, 5600); assert.equal(p.since, '2025-06-01')
  const v = valuePosition(p, 6000, 5900)
  assert.equal(v.value, 72000); assert.equal(v.giftValue, 60000); assert.equal(v.paidValue, 12000)
  // Günlük değişim yalnızca ödenen 2 çeyrekten: 2 × (6000 − 5900)
  assert.equal(v.pnl, 800); assert.equal(v.dayChange, 200)
})
test('yalnızca hediye: kâr/zarar yok, değer var', () => {
  const v = valuePosition(computePosition([gift(1, 3)]), 6000, 5900)
  assert.equal(v.value, 18000); assert.equal(v.pnl, null); assert.equal(v.pnlPct, null); assert.equal(v.dayChange, null)
})
test('satış önce ödenen partiden düşer, hediyeden satılan kısım kâr sayılmaz', () => {
  const p = computePosition([gift(1, 5), tx(2, 'buy', 2, 100, '2025-07-01'), tx(3, 'sell', 3, 150, '2025-08-01')])
  assert.equal(p.paidQty, 0); assert.equal(p.giftQty, 4); assert.equal(p.realized, 100)
})

test('"bugün" Türkiye saatine göre: UTC 22:30 Türkiye\'de ertesi gün', async () => {
  const { gunTR } = await import('../src/tarih.ts')
  assert.equal(gunTR(Date.UTC(2026, 11, 7, 22, 30)), '2026-12-08')
  assert.equal(gunTR(Date.UTC(2026, 11, 7, 20, 59)), '2026-12-07')
})
