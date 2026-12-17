import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { db } from '../db.ts'
import { gunTR } from '../tarih.ts'
import { VARSAYILAN_AD, adTemizle, adYaz } from '../ad.ts'
import { degerGecmisi, getiri } from '../services/getiri.ts'
import { BANKS } from '../sources/bank.ts'
import { getYahoo } from '../sources/yahoo.ts'
import { haremStatus } from '../sources/harem.ts'
import { FX, GOLD, BANK_GOLD } from '../catalog.ts'
import { buildPortfolio, takeSnapshot } from '../services/summary.ts'
import { refreshFund, resolvePrice } from '../services/prices.ts'
import { kaynakTestiRoutes } from './kaynakTesti.ts'

const SOURCE = z.string().regex(/^(harem|yahoo|tefas|bank:[a-z0-9-]+)$/)
const AssetIn = z.object({
  type: z.enum(['gold', 'fx', 'stock', 'fund', 'cash']),
  code: z.string().trim().min(1).max(24).transform((s) => s.toUpperCase()),
  name: z.string().trim().min(1).max(120),
  price_source: SOURCE.default('harem'),
  account_label: z.string().trim().max(80).default(''),
  note: z.string().max(500).default(''),
})
const TxIn = z.object({
  asset_id: z.number().int(),
  // 'gift': hediye/miras partisi. Fiyat istenmez, maliyetsiz kaydedilir.
  side: z.enum(['buy', 'sell', 'gift']).default('buy'),
  quantity: z.number().positive(),
  unit_price_try: z.number().min(0).default(0),
  fee_try: z.number().min(0).default(0),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  note: z.string().max(500).default(''),
  gift: z.number().int().min(0).max(1).optional(),
})
  .transform((t) => {
    const gift = t.side === 'gift' || t.gift === 1
    return {
      ...t,
      side: gift ? ('buy' as const) : (t.side as 'buy' | 'sell'),
      gift: gift ? 1 : 0,
      unit_price_try: gift ? 0 : t.unit_price_try,
      fee_try: gift ? 0 : t.fee_try,
    }
  })
  .refine((t) => t.gift === 1 || t.unit_price_try > 0, { message: 'Birim fiyat girin ya da hediye olarak kaydedin.', path: ['unit_price_try'] })
  .refine((t) => t.date <= gunTR(Date.now() + 864e5), { message: 'İleri tarihli işlem girilemez.', path: ['date'] })
const SETTING_KEYS = ['default_source', 'display_currency', 'privacy', 'theme', 'market_banks', 'app_name']

const getSettings = (): Record<string, string> =>
  Object.fromEntries((db.prepare('SELECT key, value FROM settings').all() as any[]).map((r) => [r.key, r.value]))

export async function routes(app: FastifyInstance) {
  app.get('/api/health', async () => ({ ok: true, harem: haremStatus() }))
  await app.register(kaynakTestiRoutes)
  app.get('/api/portfolio', buildPortfolio)
  // Dönem getirisi (hafta/ay/yıl). Gün, portföydeki önceki kapanıştan gelir.
  app.get<{ Querystring: { gun?: string } }>('/api/getiri', async (req) => {
    const g = Number(req.query.gun)
    if (![7, 30, 365].includes(g)) throw Object.assign(new Error('gun 7, 30 ya da 365 olmalı'), { statusCode: 400 })
    return getiri(g)
  })
  app.get('/api/catalog', async () => ({ gold: GOLD, fx: FX, bankGold: BANK_GOLD }))
  app.get('/api/banks', async () => BANKS)

  // --- varlıklar
  app.get('/api/assets', async () => db.prepare('SELECT * FROM assets ORDER BY type, name').all())
  app.post('/api/assets', async (req, reply) => {
    const a = AssetIn.parse(req.body)
    const dup = db.prepare('SELECT id FROM assets WHERE type=? AND code=? AND price_source=? AND account_label=?')
      .get(a.type, a.code, a.price_source, a.account_label) as any
    if (dup) return { id: Number(dup.id), existing: true }
    const r = db.prepare('INSERT INTO assets (type, code, name, price_source, account_label, note) VALUES (?,?,?,?,?,?)')
      .run(a.type, a.code, a.name, a.price_source, a.account_label, a.note)
    reply.code(201)
    return { id: Number(r.lastInsertRowid) }
  })
  app.patch<{ Params: { id: string } }>('/api/assets/:id', async (req, reply) => {
    const a = AssetIn.pick({ name: true, price_source: true, account_label: true, note: true }).partial().parse(req.body)
    const cur = db.prepare('SELECT * FROM assets WHERE id=?').get(Number(req.params.id)) as any
    if (!cur) return reply.code(404).send({ error: 'Varlık bulunamadı' })
    const n = { ...cur, ...a }
    db.prepare('UPDATE assets SET name=?, price_source=?, account_label=?, note=? WHERE id=?')
      .run(n.name, n.price_source, n.account_label, n.note, cur.id)
    return { ok: true }
  })
  app.delete<{ Params: { id: string } }>('/api/assets/:id', async (req) => {
    db.prepare('DELETE FROM assets WHERE id=?').run(Number(req.params.id))
    return { ok: true }
  })

  // --- işlemler
  app.post('/api/transactions', async (req, reply) => {
    const t = TxIn.parse(req.body)
    if (!db.prepare('SELECT 1 FROM assets WHERE id=?').get(t.asset_id)) return reply.code(404).send({ error: 'Varlık bulunamadı' })
    const r = db.prepare('INSERT INTO transactions (asset_id, side, quantity, unit_price_try, fee_try, date, note, gift) VALUES (?,?,?,?,?,?,?,?)')
      .run(t.asset_id, t.side, t.quantity, t.unit_price_try, t.fee_try, t.date, t.note, t.gift)
    reply.code(201)
    return { id: Number(r.lastInsertRowid) }
  })
  app.delete<{ Params: { id: string } }>('/api/transactions/:id', async (req) => {
    db.prepare('DELETE FROM transactions WHERE id=?').run(Number(req.params.id))
    return { ok: true }
  })

  // --- fiyatlar
  app.get<{ Querystring: { source?: string; type?: string; codes?: string } }>('/api/prices', async (req) => {
    const source = SOURCE.parse(req.query.source ?? 'harem')
    const type = z.enum(['gold', 'fx', 'stock', 'fund']).parse(req.query.type ?? 'gold')
    const codes = (req.query.codes ?? '').split(',').filter(Boolean).slice(0, 40)
    const out: Record<string, unknown> = {}
    await Promise.all(codes.map(async (code) => {
      out[code] = await resolvePrice({ type, code: code.toUpperCase(), price_source: source })
    }))
    return out
  })

  // Piyasa ekranı: Harem ve seçili bankalar yan yana
  app.get('/api/market', async () => {
    const banks = (getSettings().market_banks ?? 'ziraat-bankasi,kuveyt-turk').split(',').filter((b) => /^[a-z0-9-]+$/.test(b))
    const rows = [
      ...FX.slice(0, 3).map(([code, name]) => ({ type: 'fx', code, name })),
      ...GOLD.filter(([c]) => BANK_GOLD.includes(c)).map(([code, name]) => ({ type: 'gold', code, name })),
    ]
    const data = await Promise.all(rows.map(async (r) => ({
      ...r,
      harem: (await resolvePrice({ type: r.type, code: r.code, price_source: 'harem' })).quote,
      banks: Object.fromEntries(await Promise.all(banks.map(async (b) =>
        [b, (await resolvePrice({ type: r.type, code: r.code, price_source: `bank:${b}` })).quote]))),
    })))
    return { banks, rows: data, harem: haremStatus() }
  })

  // --- doğrulama
  app.get<{ Params: { kind: string; code: string } }>('/api/lookup/:kind/:code', async (req, reply) => {
    const code = req.params.code.toUpperCase()
    if (!/^[A-Z0-9]{2,10}$/.test(code)) return reply.code(400).send({ error: 'Geçersiz kod' })
    if (req.params.kind === 'stock') {
      const q = await getYahoo(code).catch(() => null)
      return q ? { code, name: q.name, price: q.bid } : reply.code(404).send({ error: 'Hisse bulunamadı' })
    }
    if (req.params.kind === 'fund') {
      const q = await refreshFund(code).catch(() => null)
      return q ? { code, name: q.name, price: q.bid } : reply.code(404).send({ error: 'Fon bulunamadı' })
    }
    return reply.code(400).send({ error: 'Geçersiz tür' })
  })

  // --- geçmiş
  app.get<{ Querystring: { range?: string } }>('/api/snapshots', async (req) => {
    const days = ({ '1H': 7, '1A': 31, '3A': 92, '1Y': 366 } as Record<string, number>)[req.query.range ?? ''] ?? 36500
    const since = gunTR(Date.now() - days * 864e5)
    // Grafik yalnızca ödenen kısmı çizer; hediyeyi de içeren eski kayıtlar (paid_value_try boş) alınmaz.
    const kayit = db.prepare('SELECT date, paid_value_try AS value, total_cost_try AS cost FROM snapshots WHERE date >= ? AND paid_value_try IS NOT NULL ORDER BY date').all(since) as { date: string; value: number; cost: number }[]
    // Günlük kayıtlar seyrekse partilerden ve geçmiş fiyatlardan kurulan seriyle tamamla; aynı gün kayıt varsa o geçerli.
    let kurulan: typeof kayit = []
    try { kurulan = await degerGecmisi(Math.min(days, 730)) } catch { /* kaynak cevap vermedi: yalnızca kayıtlar */ }
    const gunler = new Map(kurulan.map((n) => [n.date, n]))
    for (const n of kayit) gunler.set(n.date, n)
    return [...gunler.values()].sort((x, y) => x.date.localeCompare(y.date))
  })
  app.post('/api/snapshots', async () => { await takeSnapshot(); return { ok: true } })

  // --- ayarlar
  app.get('/api/settings', async () => getSettings())
  app.put('/api/settings', async (req) => {
    const body = z.record(z.string().max(500)).parse(req.body)
    for (let [k, v] of Object.entries(body)) {
      if (!SETTING_KEYS.includes(k)) continue
      if (k === 'app_name') { v = adTemizle(v) || VARSAYILAN_AD; adYaz(v) }
      db.prepare('INSERT INTO settings (key, value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(k, v)
    }
    return getSettings()
  })

  // --- yedek
  app.get('/api/export', async () => ({
    version: 1,
    assets: db.prepare('SELECT * FROM assets').all(),
    transactions: db.prepare('SELECT * FROM transactions').all(),
    settings: getSettings(),
  }))
  app.post('/api/import', async (req) => {
    const b = z.object({
      assets: z.array(AssetIn.and(z.object({ id: z.number().int() }))),
      transactions: z.array(TxIn),
    }).parse(req.body)
    db.exec('BEGIN')
    try {
      db.exec('DELETE FROM transactions; DELETE FROM assets;')
      const ia = db.prepare('INSERT INTO assets (id, type, code, name, price_source, account_label, note) VALUES (?,?,?,?,?,?,?)')
      for (const a of b.assets) ia.run(a.id, a.type, a.code, a.name, a.price_source, a.account_label, a.note)
      const it = db.prepare('INSERT INTO transactions (asset_id, side, quantity, unit_price_try, fee_try, date, note, gift) VALUES (?,?,?,?,?,?,?,?)')
      for (const t of b.transactions) it.run(t.asset_id, t.side, t.quantity, t.unit_price_try, t.fee_try, t.date, t.note, t.gift)
      db.exec('COMMIT')
    } catch (e) { db.exec('ROLLBACK'); throw e }
    return { ok: true, assets: b.assets.length, transactions: b.transactions.length }
  })
}
