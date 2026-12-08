import { buildPortfolio } from './summary.ts'
import { getTefasRange } from '../sources/tefas.ts'
import { gunTR } from '../tarih.ts'

/*
 * Dönem getirisi: son N günde her varlık ne kazandırdı/kaybettirdi.
 *
 *   değişim = bugünkü değer − dönem başındaki değer − dönem içindeki net giriş
 *   net giriş: alış (tutar + komisyon) − satış (tutar − komisyon)
 *
 * Yani dönem içinde para koyup almak kâr sayılmaz. Hediye/miras partileri maliyetsizdir ve hesaba
 * hiç girmez: değerleri yalnızca toplam birikimde görünür.
 * Geçmiş fiyatlar: hisse ve döviz Yahoo, fon TEFAS. Harem/banka altını için geçmiş yok: ons × USD/TRY
 * serisi bugünkü fiyata oranlanır; bu yüzden altın satırları "yaklaşık" işaretlenir.
 */
type Nokta = { tarih: string; kapanis: number }
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126 Safari/537.36'
const ONS_GRAM = 31.1035

const gun = (d: string, n: number) => new Date(Date.parse(d) - n * 864e5).toISOString().slice(0, 10)
const bugun = () => gunTR()

/** Tarihte ya da öncesindeki son kapanış. */
function once(seri: Nokta[], tarih: string): number | null {
  let son: number | null = null
  for (const n of seri) { if (n.tarih > tarih) break; son = n.kapanis }
  return son
}

// --- Yahoo: tek istekte 2 yıllık günlük kapanış; 6 saat bellekte
const yahooOnbellek = new Map<string, { at: number; seri: Promise<Nokta[]> }>()
function yahoo(sembol: string): Promise<Nokta[]> {
  const c = yahooOnbellek.get(sembol)
  if (c && Date.now() - c.at < 6 * 3600_000) return c.seri
  const seri = (async () => {
    const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sembol)}?range=2y&interval=1d`,
      { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(12000) })
    if (!r.ok) throw new Error(`Yahoo ${sembol} ${r.status}`)
    const res = (await r.json())?.chart?.result?.[0]
    const t: number[] = res?.timestamp ?? []
    const k: (number | null)[] = res?.indicators?.quote?.[0]?.close ?? []
    return t.map((s, i) => ({ tarih: gunTR(s * 1000), kapanis: k[i] }))
      .filter((n): n is Nokta => typeof n.kapanis === 'number')
  })()
  seri.catch(() => yahooOnbellek.delete(sembol))
  yahooOnbellek.set(sembol, { at: Date.now(), seri })
  return seri
}

// --- TEFAS: 25 günlük sabit pencereler (aynı pencere bütün tarihlerde paylaşılır). Geçmiş pencereler
// değişmez, kalıcı bellekte; bugünü içeren pencere 6 saatte bir yenilenir.
const PENCERE = 25
const tefasOnbellek = new Map<string, Promise<Nokta[]>>()
function tefasFiyat(kod: string, tarih: string): Promise<number | null> {
  const gunNo = Math.floor(Date.parse(tarih) / 864e5)
  const sonGun = Math.ceil((gunNo + 1) / PENCERE) * PENCERE - 1
  const bit = [new Date(sonGun * 864e5).toISOString().slice(0, 10), bugun()].sort()[0]
  const anahtar = `${kod}|${bit}`
  let p = tefasOnbellek.get(anahtar)
  if (!p) {
    // Pencere başından birkaç gün önce: hafta sonu ve tatilde son iş gününün fiyatı bulunsun.
    p = getTefasRange(kod, gun(bit, PENCERE + 4), bit)
    p.catch(() => tefasOnbellek.delete(anahtar))
    tefasOnbellek.set(anahtar, p)
    if (bit === bugun()) setTimeout(() => tefasOnbellek.delete(anahtar), 6 * 3600_000)
  }
  return p.then((s) => once(s, tarih))
}

interface Fiyatci { at: (tarih: string) => Promise<number | null>; yaklasik: boolean }

const METAL: Record<string, string> = { GUMUSTRY: 'SI=F', PLATIN: 'PL=F' }

async function fiyatci(a: { type: string; code: string }, guncel: number | null): Promise<Fiyatci | null> {
  if (a.type === 'cash') return { at: async () => 1, yaklasik: false }
  if (a.type === 'fund') return { at: (t) => tefasFiyat(a.code, t), yaklasik: false }
  if (a.type === 'stock') {
    const s = await yahoo(`${a.code.toUpperCase()}.IS`)
    return { at: async (t) => once(s, t), yaklasik: false }
  }
  // Döviz ve altın: piyasa serisini bugünkü kendi fiyatına oranla (alış/satış farkı, ayar, işçilik).
  let taban: (t: string) => number | null
  if (a.type === 'fx') {
    const s = await yahoo(`${a.code}TRY=X`)
    taban = (t) => once(s, t)
  } else {
    const [m, usd] = await Promise.all([yahoo(METAL[a.code] ?? 'GC=F'), yahoo('USDTRY=X')])
    taban = (t) => { const x = once(m, t), y = once(usd, t); return x && y ? (x * y) / ONS_GRAM : null }
  }
  const simdi = taban(bugun())
  const oran = guncel && simdi ? guncel / simdi : null
  if (!oran) return null
  return { at: async (t) => { const v = taban(t); return v == null ? null : v * oran }, yaklasik: a.type === 'gold' }
}

export interface VarlikGetiri { id: number; degisim: number; yuzde: number | null; taban: number; yaklasik: boolean }

const sonuclar = new Map<number, { at: number; p: Promise<unknown> }>()
export function getiri(gunSayisi: number) {
  const c = sonuclar.get(gunSayisi)
  if (c && Date.now() - c.at < 60_000) return c.p
  const p = hesapla(gunSayisi)
  p.catch(() => sonuclar.delete(gunSayisi))
  sonuclar.set(gunSayisi, { at: Date.now(), p })
  return p
}

async function hesapla(gunSayisi: number) {
  const { positions } = await buildPortfolio()
  const baslangic = gun(bugun(), gunSayisi)
  let eksik = 0

  const varliklar = (await Promise.all(positions.map(async (p): Promise<VarlikGetiri | null> => {
    // Hediyeler kâr/zarara hiç katılmaz: yalnızca parası ödenen havuz izlenir.
    // Satış önce ödenen havuzdan düşer; hediye havuzundan satılan kısmın tutarı hesaba girmez.
    const txs = [...p.transactions].sort((x, y) => x.date.localeCompare(y.date) || x.id - y.id)
    let paid = 0, gift = 0, qBas = 0, basladi = false, donemdeOdenen = false
    let giris = 0, pozitifGiris = 0
    for (const t of txs) {
      if (!basladi && t.date > baslangic) { qBas = paid; basladi = true }
      const donemde = t.date > baslangic
      if (t.gift) { gift += t.quantity; continue }
      if (t.side === 'buy') {
        paid += t.quantity
        if (donemde) { const v = t.quantity * t.unit_price_try + t.fee_try; giris += v; pozitifGiris += v; donemdeOdenen = true }
        continue
      }
      const odenen = Math.min(paid, t.quantity)
      paid -= odenen
      gift = Math.max(0, gift - (t.quantity - odenen))
      if (donemde && odenen > 0) { giris -= odenen * t.unit_price_try - t.fee_try * (odenen / t.quantity); donemdeOdenen = true }
    }
    if (!basladi) qBas = paid
    if (qBas <= 1e-9 && !donemdeOdenen) return null
    if (p.paidQty > 0 && p.paidValue == null) { eksik++; return null }

    let f: Fiyatci | null = null
    try { f = await fiyatci(p.asset, p.price) } catch { /* kaynak cevap vermedi */ }
    const pBas = qBas > 1e-9 ? await f?.at(baslangic) ?? null : 0
    if (pBas == null) { eksik++; return null }

    const basDeger = qBas * pBas
    const degisim = (p.paidValue ?? 0) - basDeger - giris
    const taban = basDeger + pozitifGiris
    return { id: p.asset.id, degisim, yuzde: taban > 0 ? (degisim / taban) * 100 : null, taban, yaklasik: !!f?.yaklasik }
  }))).filter((v): v is VarlikGetiri => v != null)

  const toplam = varliklar.reduce((s, v) => s + v.degisim, 0)
  // Yüzde: dönem başındaki toplam değer + dönemde eklenen para/hediye üzerinden.
  const tabanToplam = varliklar.reduce((s, v) => s + v.taban, 0)
  return {
    gun: gunSayisi, baslangic, toplam,
    yuzde: tabanToplam > 0 ? (toplam / tabanToplam) * 100 : null,
    yaklasik: varliklar.some((v) => v.yaklasik && Math.abs(v.degisim) >= 1),
    eksik, varliklar,
  }
}

/*
 * Değer geçmişi: günlük kayıt yokken de grafik çizilsin diye partilerden ve geçmiş fiyatlardan
 * geriye doğru kurulur. Her noktada: parası ödenen miktar × o günkü fiyat ve o kısmın maliyeti.
 * Hediyeler grafiğe girmez; değer ile maliyet arasındaki açıklık doğrudan kâr/zarardır.
 */
const seriler = new Map<number, { at: number; p: Promise<{ date: string; value: number; cost: number }[]> }>()
export function degerGecmisi(gunSayisi: number) {
  const c = seriler.get(gunSayisi)
  if (c && Date.now() - c.at < 10 * 60_000) return c.p
  const p = seriKur(gunSayisi)
  p.catch(() => seriler.delete(gunSayisi))
  seriler.set(gunSayisi, { at: Date.now(), p })
  return p
}

async function seriKur(gunSayisi: number) {
  const { positions } = await buildPortfolio()
  const ilk = positions.flatMap((p) => p.transactions.map((t) => t.date)).sort()[0]
  if (!ilk) return []
  const bas = [gun(bugun(), gunSayisi), ilk].sort().at(-1)!
  const toplamGun = Math.max(1, Math.round((Date.parse(bugun()) - Date.parse(bas)) / 864e5))
  const adim = Math.max(1, Math.ceil(toplamGun / 90)) // en çok ~90 nokta
  const tarihler: string[] = []
  for (let i = toplamGun; i > 0; i -= adim) tarihler.push(gun(bugun(), i))
  tarihler.push(bugun())

  const fiyatcilar = await Promise.all(positions.map(async (p) => {
    try { return await fiyatci(p.asset, p.price) } catch { return null }
  }))
  return Promise.all(tarihler.map(async (d) => {
    let value = 0, cost = 0
    await Promise.all(positions.map(async (p, i) => {
      // O güne kadarki partilerle miktar ve ortalama maliyet (satış ödenen havuzdan düşer).
      let paid = 0, gift = 0, c = 0
      for (const t of [...p.transactions].sort((x, y) => x.date.localeCompare(y.date) || x.id - y.id)) {
        if (t.date > d) break
        if (t.gift) gift += t.quantity
        else if (t.side === 'buy') { paid += t.quantity; c += t.quantity * t.unit_price_try + t.fee_try }
        else {
          const ode = Math.min(paid, t.quantity)
          if (paid > 0) c -= (c / paid) * ode
          paid -= ode
          gift = Math.max(0, gift - (t.quantity - ode))
        }
      }
      // Grafik kâr/zararı gösterir: yalnızca parası ödenen kısım çizilir, hediyeler hariç.
      const q = paid
      if (q <= 1e-9) return
      const f = d === bugun() ? p.price : await fiyatcilar[i]?.at(d) ?? null
      value += q * (f ?? p.price ?? 0) // geçmiş fiyat yoksa bugünkü fiyatla düz devam
      cost += c
    }))
    return { date: d, value, cost }
  }))
}
