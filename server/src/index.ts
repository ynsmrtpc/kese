import Fastify from 'fastify'
import fastifyStatic from '@fastify/static'
import cron from 'node-cron'
import { existsSync, readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { VARSAYILAN_AD, uygulamaAdi } from './ad.ts'
import { resolve } from 'node:path'
import { ZodError, z } from 'zod'
import { startHarem } from './sources/harem.ts'
import { routes } from './routes/api.ts'
import { takeSnapshot } from './services/summary.ts'
import { refreshAllFunds } from './services/prices.ts'
import { dbAcik } from './db.ts'
import {
  KILIT_DK, KasaHatasi, bekleSn, gerekirseKaydet, kapanirken, kasaAcik, kilidiAc, kilitle,
  oturumGecerli, pinKurulu, suresiDolanlariKapat, yedekAl,
} from './kasa.ts'

// Kasa, node:sqlite'ın serialize/deserialize özelliğini kullanır (Node 26.1+).
if (typeof (DatabaseSync.prototype as { serialize?: unknown }).serialize !== 'function') {
  console.error(`Kese Node 26.1 ya da üstünü ister; bu sunucuda Node ${process.version} var. Node sürümünü yükseltip yeniden başlat.`)
  process.exit(1)
}

// Port: --port 2856 parametresi ya da .env PORT (varsayılan 5174).
const portArg = process.argv.indexOf('--port')
const PORT = Number((portArg > -1 ? process.argv[portArg + 1] : undefined) ?? process.env.PORT ?? 5174)
// Telefondan aynı ağ üzerinden açmak için .env'de HOST=0.0.0.0
const HOST = process.env.HOST ?? '127.0.0.1'
// Önündeki nginx'e güven: yalnızca aynı makineden gelen X-Forwarded-For / -Proto okunur, dışarıdan
// gelen istek bu başlıklarla IP'sini ya da HTTPS'i taklit edemez. Proxy başka makinedeyse: TRUST_PROXY=10.0.0.5
const TRUST_PROXY = (process.env.TRUST_PROXY || '127.0.0.1,::1').split(',').map((s) => s.trim()).filter(Boolean)
const app = Fastify({ logger: { level: 'warn' }, bodyLimit: 10 * 1024 * 1024, trustProxy: TRUST_PROXY })

app.setErrorHandler((err: any, _req, reply) => {
  if (err instanceof KasaHatasi) return reply.code(err.kod).send({ error: err.message, ...err.ek })
  if (err instanceof ZodError) return reply.code(400).send({ error: err.issues.find((i) => i.code === 'custom')?.message ?? 'Geçersiz veri', details: err.issues })
  app.log.error(err)
  reply.code(err.statusCode ?? 500).send({ error: err.message })
})

// --- Kasa: parola girilmeden hiçbir veri ucuna erişilmez
const CEREZ = 'kese_oturum'
const jetonu = (cookie?: string) => cookie?.split(/;\s*/).find((c) => c.startsWith(`${CEREZ}=`))?.slice(CEREZ.length + 1)
const ACIK_UCLAR = ['/api/kasa', '/api/health']
// HTTPS üzerinden gelindiyse çerez yalnızca şifreli bağlantıda gönderilsin.
const cerezEki = (req: { protocol: string }) => `; HttpOnly; SameSite=Strict; Path=/${req.protocol === 'https' ? '; Secure' : ''}`

app.addHook('onRequest', async (req, reply) => {
  if (!req.url.startsWith('/api/') || ACIK_UCLAR.some((u) => req.url === u || req.url.startsWith(`${u}/`) || req.url.startsWith(`${u}?`))) return
  if (!oturumGecerli(jetonu(req.headers.cookie)) || !dbAcik()) return reply.code(401).send({ error: 'Kasa kilitli.', kilitli: true })
})
// Yazan her istekten sonra kasayı hemen diske yaz.
app.addHook('onResponse', async (req) => {
  if (req.method !== 'GET' && req.url.startsWith('/api/') && !req.url.startsWith('/api/kasa')) gerekirseKaydet()
})

app.get('/api/kasa', async (req) => ({
  kurulu: pinKurulu(), acik: oturumGecerli(jetonu(req.headers.cookie), false), kilitDk: KILIT_DK, bekle: bekleSn(req.ip), ad: uygulamaAdi(),
}))
app.post('/api/kasa/ac', async (req, reply) => {
  const { pin } = z.object({ pin: z.string().max(12) }).parse(req.body)
  const jeton = await kilidiAc(pin, req.ip)
  reply.header('Set-Cookie', `${CEREZ}=${jeton}${cerezEki(req)}`)
  // Kilit açılınca günün görüntüsünü al (kasa kapalıyken zamanlanmış iş çalışamaz).
  setTimeout(() => { if (dbAcik()) refreshAllFunds().then(() => dbAcik() && takeSnapshot()).catch(() => {}) }, 3000)
  return { ok: true }
})
app.post('/api/kasa/kilitle', async (req, reply) => {
  kilitle(jetonu(req.headers.cookie))
  reply.header('Set-Cookie', `${CEREZ}=${cerezEki(req)}; Max-Age=0`)
  return { ok: true }
})

await app.register(routes)

const dist = resolve(import.meta.dirname, '../../web/dist')
if (existsSync(dist)) {
  // Yüklenen uygulamanın adı Ayarlar'daki addan gelir.
  const manifest = JSON.parse(readFileSync(resolve(dist, 'manifest.webmanifest'), 'utf8'))
  app.get('/manifest.webmanifest', async (_req, reply) => {
    const ad = uygulamaAdi()
    reply.header('Content-Type', 'application/manifest+json').header('Cache-Control', 'no-cache')
    return ad === VARSAYILAN_AD ? manifest : { ...manifest, name: ad, short_name: ad }
  })
  await app.register(fastifyStatic, {
    root: dist,
    // Servis çalışanı ve manifest her zaman tazelensin.
    setHeaders: (res, path) => { if (/(sw\.js|\.webmanifest)$/.test(path)) res.setHeader('Cache-Control', 'no-cache') },
  })
  // Uygulamanın tanıdığı adresler 200, geri kalanı 404 durum koduyla aynı sayfayı döner (sayfa içinde "bulunamadı").
  const SAYFALAR = new Set(['/', '/defter', '/piyasa', '/ayarlar'])
  app.setNotFoundHandler((req, reply) => {
    if (req.url.startsWith('/api')) return reply.code(404).send({ error: 'Bulunamadı' })
    return reply.code(SAYFALAR.has(req.url.split('?')[0].replace(/\/$/, '') || '/') ? 200 : 404).sendFile('index.html')
  })
}

if (!pinKurulu()) console.warn('Uyarı: .env dosyasında 6 haneli KESE_PIN yok; kasa açılamaz. Örnek: .env.example')

startHarem()
yedekAl() // kasa kilitliyken de alınabilir: dosya zaten şifreli
await app.listen({ host: HOST, port: PORT })
console.log(`Kese http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}  (kasa kilitli, parola bekleniyor)`)

// Fiyat önbelleği ve anlık görüntüler de kasada; değiştiyse birkaç saniyede bir yaz.
setInterval(() => { try { gerekirseKaydet() } catch (e) { console.error('Kasa yazılamadı:', e) } }, 5000)
setInterval(suresiDolanlariKapat, 30_000)
cron.schedule('30 18 * * *', () => { if (kasaAcik()) takeSnapshot().catch(() => {}) })
cron.schedule('15 9 * * 1-5', () => { if (kasaAcik()) refreshAllFunds().catch(() => {}) })

for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const)
  process.on(s, () => { try { kapanirken() } finally { process.exit(0) } })
