import { createCipheriv, createDecipheriv, createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname, resolve } from 'node:path'
import { gunTR } from './tarih.ts'
import { DatabaseSync } from 'node:sqlite'
import { DUZ_YOL, KASA_YOLU, db, dbAc, dbAcik, dbKapat, degisiklik } from './db.ts'

/*
 * Kasa: veritabanının tamamı diskte AES-256-GCM ile şifreli durur.
 * Anahtar, .env'deki 6 haneli KESE_PIN'den scrypt ile türetilir ve yalnızca bellekte tutulur.
 * Parola girilene kadar hiçbir şey çözülmez; son oturum kapanınca kasa kaydedilip kapanır
 * ve anahtar bellekten silinir.
 *
 * Dosya: "KESE1" | tuz (16) | iv (12) | etiket (16) | şifreli SQLite görüntüsü
 */
const BASLIK = Buffer.from('KESE1')
const PIN = /^\d{6}$/
export const KILIT_DK = Math.max(1, Number(process.env.KESE_KILIT_DK ?? 10))

export const pinKurulu = () => PIN.test(process.env.KESE_PIN ?? '')

const anahtar = (pin: string, tuz: Buffer) => new Promise<Buffer>((ok, hata) =>
  // N=2^17: tek deneme ~0,3 sn; çalınan dosyaya karşı 1 milyon olası PIN'i aylara yayar.
  scrypt(pin, tuz, 32, { N: 2 ** 17, r: 8, p: 1, maxmem: 256 * 1024 * 1024 }, (e, k) => (e ? hata(e) : ok(k))))

function sifrele(veri: Uint8Array, key: Buffer, tuz: Buffer) {
  const iv = randomBytes(12)
  const c = createCipheriv('aes-256-gcm', key, iv).setAAD(BASLIK)
  const govde = Buffer.concat([c.update(veri), c.final()])
  return Buffer.concat([BASLIK, tuz, iv, c.getAuthTag(), govde])
}

function coz(dosya: Buffer, key: Buffer) {
  if (!dosya.subarray(0, 5).equals(BASLIK)) throw new Error('Kasa dosyası tanınmadı.')
  const d = createDecipheriv('aes-256-gcm', key, dosya.subarray(21, 33)).setAAD(BASLIK)
  d.setAuthTag(dosya.subarray(33, 49))
  return Buffer.concat([d.update(dosya.subarray(49)), d.final()]) // yanlış anahtarda hata atar
}

let acik: { key: Buffer; tuz: Buffer; kayitli: number } | null = null

/*
 * Günlük yedek: o günün ilk kaydından önce kasa dosyası olduğu gibi (şifreli) data/yedek/ altına
 * kopyalanır; yedek, günün değişikliklerinden önceki durumu tutar. Son KESE_YEDEK_GUN (14) kopya kalır.
 * Yedekler alındıkları günkü parolayla açılır.
 */
const YEDEK_GUN = Math.max(0, Number(process.env.KESE_YEDEK_GUN ?? 14))
const YEDEK_DIZIN = resolve(dirname(KASA_YOLU), 'yedek')
export function yedekAl() {
  if (!YEDEK_GUN || !existsSync(KASA_YOLU)) return
  try {
    const ad = basename(KASA_YOLU).replace(/\.kese$/, '')
    const hedef = resolve(YEDEK_DIZIN, `${ad}-${gunTR()}.kese`)
    if (existsSync(hedef)) return
    mkdirSync(YEDEK_DIZIN, { recursive: true })
    copyFileSync(KASA_YOLU, hedef)
    const eski = readdirSync(YEDEK_DIZIN).filter((f) => f.startsWith(`${ad}-`) && f.endsWith('.kese')).sort().slice(0, -YEDEK_GUN)
    for (const f of eski) rmSync(resolve(YEDEK_DIZIN, f), { force: true })
  } catch (e) { console.error('Günlük yedek alınamadı:', (e as Error).message) }
}

export function kaydet() {
  if (!acik || !dbAcik()) return
  yedekAl()
  const n = degisiklik()
  const gecici = `${KASA_YOLU}.yaziliyor`
  writeFileSync(gecici, sifrele(db.serialize(), acik.key, acik.tuz), { mode: 0o600 })
  renameSync(gecici, KASA_YOLU) // yarım yazılmış kasa kalmasın
  acik.kayitli = n
}

export function gerekirseKaydet() {
  if (acik && dbAcik() && degisiklik() !== acik.kayitli) kaydet()
}

async function kasayiAc(pin: string) {
  mkdirSync(dirname(KASA_YOLU), { recursive: true })
  if (existsSync(KASA_YOLU)) {
    const dosya = readFileSync(KASA_YOLU)
    let tuz = Buffer.from(dosya.subarray(5, 21))
    let key = await anahtar(pin, tuz)
    let veri: Buffer
    let yenidenSifrele = false
    try { veri = coz(dosya, key) } catch {
      // .env'de parola değiştiyse eski parolayla açıp yenisiyle şifrele.
      const eski = process.env.KESE_ESKI_PIN
      if (!eski || !PIN.test(eski)) throw new KasaHatasi('Kasa bu parolayla açılmıyor. Parolayı değiştirdiysen .env dosyasına KESE_ESKI_PIN olarak eski parolayı da yaz.', 409)
      try { veri = coz(dosya, await anahtar(eski, tuz)) } catch { throw new KasaHatasi('Kasa ne yeni ne de eski parolayla açılıyor.', 409) }
      tuz = randomBytes(16)
      key = await anahtar(pin, tuz)
      yenidenSifrele = true
    }
    dbAc(veri)
    acik = { key, tuz, kayitli: degisiklik() }
    if (yenidenSifrele) { kaydet(); console.log('Kasa yeni parolayla şifrelendi; KESE_ESKI_PIN satırını .env dosyasından silebilirsin.') }
    return
  }

  // İlk açılış: eski şifresiz veritabanı varsa içeri al.
  let icerik: Uint8Array | undefined
  if (existsSync(DUZ_YOL)) {
    const eski = new DatabaseSync(DUZ_YOL)
    eski.exec('PRAGMA wal_checkpoint(TRUNCATE); PRAGMA journal_mode = DELETE;')
    icerik = eski.serialize()
    eski.close()
  }
  const tuz = randomBytes(16)
  const key = await anahtar(pin, tuz)
  dbAc(icerik)
  acik = { key, tuz, kayitli: -1 }
  kaydet()
  // Şifreli kopya geri açılabiliyorsa şifresiz dosyayı kaldır.
  coz(readFileSync(KASA_YOLU), key)
  if (icerik) {
    for (const f of [DUZ_YOL, `${DUZ_YOL}-wal`, `${DUZ_YOL}-shm`]) rmSync(f, { force: true })
    console.log(`Şifresiz veritabanı kasaya taşındı: ${KASA_YOLU}`)
  }
}

function kasayiKapat() {
  if (!acik) return
  try { kaydet() } finally {
    dbKapat()
    acik.key.fill(0)
    acik = null
  }
}

// --- Oturumlar ve deneme sınırı
export class KasaHatasi extends Error {
  kod: number
  ek: Record<string, unknown>
  constructor(message: string, kod = 401, ek: Record<string, unknown> = {}) { super(message); this.kod = kod; this.ek = ek }
}

const oturumlar = new Map<string, number>() // jeton -> son istek zamanı
const HAK = 5

/*
 * Deneme sınırı iki katmanlı:
 *  - IP başına: 5 hatadan sonra 30 sn, sonra her hatada iki katı (en çok 15 dk). Dışarıdan biri
 *    yanlış parola denediğinde senin cihazın kilitlenmez.
 *  - Genel: bütün IP'lerden son 1 saatte 20 hata olursa (çok adresten tahmin denemesi) kasa
 *    herkese 15 dk kapanır. Açık oturumlar etkilenmez.
 */
const denemeler = new Map<string, { hatali: number; bitis: number; son: number }>()
const GENEL_SINIR = 20, GENEL_PENCERE = 3600_000, EN_COK = 15 * 60_000
let genelHatalar: number[] = []
let genelBitis = 0

export const bekleSn = (ip = '') => {
  const bitis = Math.max(genelBitis, denemeler.get(ip)?.bitis ?? 0)
  return Math.max(0, Math.ceil((bitis - Date.now()) / 1000))
}

const ozet = (s: string) => createHash('sha256').update(s).digest()

function hataSay(ip: string): KasaHatasi {
  const simdi = Date.now()
  const d = denemeler.get(ip) ?? { hatali: 0, bitis: 0, son: 0 }
  d.hatali++; d.son = simdi
  denemeler.set(ip, d)
  genelHatalar = genelHatalar.filter((t) => simdi - t < GENEL_PENCERE)
  genelHatalar.push(simdi)
  console.warn(`Hatalı parola denemesi (${ip || 'bilinmeyen adres'}), bu adresten ${d.hatali}. hata`)
  if (genelHatalar.length >= GENEL_SINIR && genelBitis < simdi) {
    genelBitis = simdi + EN_COK
    console.warn(`Son 1 saatte ${genelHatalar.length} hatalı deneme: kasa 15 dakika yeni girişlere kapatıldı.`)
  }
  const kalan = HAK - d.hatali
  if (kalan > 0 && !bekleSn(ip)) return new KasaHatasi(`Parola yanlış. ${kalan} deneme hakkın kaldı.`, 401, { kalan })
  if (kalan <= 0) d.bitis = simdi + Math.min(EN_COK, 30_000 * 2 ** (d.hatali - HAK))
  return new KasaHatasi(`Parola yanlış. ${bekleSn(ip)} saniye beklemen gerekiyor.`, 429, { bekle: bekleSn(ip) })
}

export async function kilidiAc(pin: string, ip = '') {
  if (!pinKurulu()) throw new KasaHatasi('.env dosyasında KESE_PIN tanımlı değil.', 503)
  if (bekleSn(ip)) throw new KasaHatasi(`Çok fazla hatalı deneme. ${bekleSn(ip)} saniye sonra tekrar dene.`, 429, { bekle: bekleSn(ip) })
  if (!PIN.test(pin) || !timingSafeEqual(ozet(pin), ozet(process.env.KESE_PIN!))) throw hataSay(ip)
  if (!acik) await kasayiAc(pin)
  denemeler.delete(ip)
  const jeton = randomBytes(32).toString('base64url')
  oturumlar.set(jeton, Date.now())
  return jeton
}

export function oturumGecerli(jeton: string | undefined, dokun = true) {
  if (!jeton || !acik) return false
  const son = oturumlar.get(jeton)
  if (son == null || Date.now() - son > KILIT_DK * 60_000) return false
  if (dokun) oturumlar.set(jeton, Date.now())
  return true
}

export function kilitle(jeton?: string) {
  if (jeton) oturumlar.delete(jeton)
  if (oturumlar.size === 0) kasayiKapat()
}

/** Süresi dolan oturumları düşürür; kimse kalmadıysa kasayı kapatır. */
export function suresiDolanlariKapat() {
  for (const [j, son] of oturumlar) if (Date.now() - son > KILIT_DK * 60_000) oturumlar.delete(j)
  // Bir gündür hata yapmayan adresleri unut (bellek şişmesin).
  for (const [ip, d] of denemeler) if (Date.now() - d.son > 864e5 && d.bitis < Date.now()) denemeler.delete(ip)
  if (oturumlar.size === 0 && acik) kasayiKapat()
}

/** Süreç kapanırken: son değişiklikleri yaz, anahtarı sil. */
export function kapanirken() {
  oturumlar.clear()
  kasayiKapat()
}

export const kasaAcik = () => acik != null
