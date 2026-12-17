import type { Quote } from '../types.ts'

// Harem Altın: sitenin "kur değişim" hesaplayıcısının kullandığı uç (POST, form gövdesi).
// Canlı soket (hrmsocketonly) 15.12.2026'dan beri tarayıcı doğrulaması (Turnstile) istiyor; sunucudan 403 döner.
// Uç tek istekte tek kod verir. tarih1 = tarih2 = bugün, gun_sonu=1 ile iki kayıt gelir:
// [0] dünün gün sonu (23:59), [1] son fiyat (dakikalık).
// Harem'e yük olmamak için: kod başına 60 sn önbellek, istekler sırayla ve aralıklı, eşzamanlı istekler tek çağrıda.
export const HAREM_URL = 'https://www.haremaltin.com/ajax/kur_degisim'
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36'
const TTL_MS = 60_000
const ARALIK_MS = 250 // iki istek arası en az
const ESKI_MS = 10 * 60_000 // uç cevap vermezse önbellekteki fiyat bu süre geçerli; sonra yedek kaynağa düşülür

const store = new Map<string, Quote>()
const alindi = new Map<string, number>() // kodun en son ne zaman istendiği (önbellek süresi buna göre)
const suruyor = new Map<string, Promise<Quote | null>>()
let sonBasari = 0
let lastError: string | null = null
let lastErrorAt = 0

const num = (v: unknown) => {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(',', '.'))
  return Number.isFinite(n) ? n : null
}
// "2026-12-17 14:49:01" Türkiye saati (UTC+3, yaz saati yok)
const zaman = (s: unknown) => {
  const t = Date.parse(`${String(s ?? '').replace(' ', 'T')}+03:00`)
  return Number.isFinite(t) ? t : null
}

export function parseKurDegisim(json: any, now = Date.now()): Quote | null {
  if (json?.error) throw new Error(`Harem: ${json.message || 'hata'}`)
  const kayitlar: any[] = json?.data?.data ?? []
  const son = kayitlar.at(-1)
  const bid = num(son?.alis)
  if (bid == null || bid <= 0) return null
  const once = kayitlar.length > 1 ? kayitlar[0] : null
  const prevClose = once ? num(once.alis) : null
  return { bid, ask: num(son.satis), prevClose: prevClose && prevClose > 0 ? prevClose : null, fetchedAt: zaman(son.kayit_tarihi) ?? now }
}

// İstekler tek sıra: bir önceki bitmeden ve ARALIK_MS geçmeden yenisi gitmez.
let sira: Promise<unknown> = Promise.resolve()
function sirayla<T>(is: () => Promise<T>): Promise<T> {
  const p = sira.then(is)
  sira = p.catch(() => {}).then(() => new Promise((r) => setTimeout(r, ARALIK_MS)))
  return p
}

async function iste(code: string, bugun: string): Promise<Quote | null> {
  const r = await fetch(HAREM_URL, {
    method: 'POST',
    headers: {
      'User-Agent': UA,
      'X-Requested-With': 'XMLHttpRequest',
      Referer: 'https://www.haremaltin.com/',
      'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
    },
    body: new URLSearchParams({ tarih1: bugun, tarih2: bugun, miktar: '1', kod: code, gun_sonu: '1' }),
    signal: AbortSignal.timeout(10000),
  })
  if (!r.ok) throw new Error(`Harem HTTP ${r.status}`)
  return parseKurDegisim(await r.json())
}

/** Kodun fiyatı. taze: önbelleği atla (kaynak testi). Uç cevap vermezse son 10 dakikanın fiyatı, yoksa null. */
export async function haremGetir(code: string, bugun: string, taze = false): Promise<Quote | null> {
  const a = alindi.get(code)
  if (!taze && a && Date.now() - a < TTL_MS) return store.get(code) ?? null
  let p = suruyor.get(code)
  if (!p) {
    p = sirayla(() => iste(code, bugun))
      .then((q) => {
        alindi.set(code, Date.now())
        if (q) store.set(code, q)
        else store.delete(code)
        sonBasari = Date.now()
        lastError = null
        return q
      })
      .catch((e) => {
        lastError = (e as Error).message
        lastErrorAt = Date.now()
        const eski = store.get(code)
        return eski && a && Date.now() - a < ESKI_MS ? eski : null
      })
      .finally(() => suruyor.delete(code))
    suruyor.set(code, p)
  }
  return p
}

// "connected": son istek başarılıydı ve 10 dakikadan yeni. Fiyat istenmedikçe istek atılmaz.
export const haremStatus = () => ({ connected: lastError == null && sonBasari > 0 && Date.now() - sonBasari < ESKI_MS, codes: store.size, lastMessage: sonBasari })
export const haremHata = () => ({ lastError, lastErrorAt })
