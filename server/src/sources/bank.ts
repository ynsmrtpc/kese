import * as cheerio from 'cheerio'
import type { Quote } from '../types.ts'
import { parseTr } from './num.ts'

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126 Safari/537.36'

export const BANKS: { slug: string; name: string }[] = [
  ['ziraat-bankasi', 'Ziraat Bankası'], ['isbankasi', 'İş Bankası'], ['garanti-bbva', 'Garanti BBVA'], ['akbank', 'Akbank'],
  ['yapikredi', 'Yapı Kredi'], ['halkbank', 'Halkbank'], ['vakifbank', 'VakıfBank'], ['denizbank', 'DenizBank'],
  ['qnb-finansbank', 'QNB'], ['ing-bank', 'ING'], ['enpara', 'Enpara'], ['kuveyt-turk', 'Kuveyt Türk'],
  ['albaraka-turk', 'Albaraka Türk'], ['turkiye-finans', 'Türkiye Finans'], ['vakif-katilim', 'Vakıf Katılım'],
  ['ziraat-katilim', 'Ziraat Katılım'], ['emlak-katilim', 'Emlak Katılım'], ['odeabank', 'Odeabank'], ['sekerbank', 'Şekerbank'],
  ['fibabanka', 'Fibabanka'], ['anadolubank', 'Anadolubank'], ['hsbc', 'HSBC'], ['alternatif-bank', 'Alternatif Bank'],
  ['altinkaynak', 'Altınkaynak'], ['kapalicarsi', 'Kapalıçarşı'],
].map(([slug, name]) => ({ slug, name }))

// Harem kodu -> doviz.com altın anahtarı
const GOLD_KEYS: Record<string, string> = { ALTIN: 'gram-altin', CEYREK_YENI: 'ceyrek-altin', GUMUSTRY: 'gumus', PLATIN: 'gram-platin' }

export function parseFxPage(html: string, now = Date.now()): Map<string, Quote> {
  const $ = cheerio.load(html)
  const out = new Map<string, Quote>()
  $('tr').each((_, tr) => {
    const code = $(tr).find('td').first().text().trim().match(/\b[A-Z]{3}\b/)?.[0]
    const rates = $(tr).find('td.rate-val').map((_, td) => parseTr($(td).text())).get()
    if (code && rates[0]) out.set(code, { bid: rates[0], ask: rates[1] ?? null, prevClose: null, fetchedAt: now })
  })
  return out
}

export function parseGoldPage(html: string, now = Date.now()): Map<string, Quote> {
  const $ = cheerio.load(html)
  const out = new Map<string, Quote>()
  const change = new Map<string, number>() // günlük değişim yüzdesi ("%0,39")
  $('td[data-socket-key]').each((_, td) => {
    const m = $(td).attr('data-socket-key')?.match(/^\d+-(.+)$/)
    const attr = $(td).attr('data-socket-attr')
    const v = parseTr($(td).text())
    if (!m || v == null) return
    if (attr === 'c') { change.set(m[1], v); return }
    if (!v || (attr !== 'bid' && attr !== 'ask')) return
    const q = out.get(m[1]) ?? { bid: 0, ask: null, prevClose: null, fetchedAt: now }
    if (attr === 'bid') q.bid = v
    else q.ask = v
    out.set(m[1], q)
  })
  for (const [k, q] of out) {
    if (!q.bid) { out.delete(k); continue }
    // doviz.com önceki kapanışı vermiyor; günlük yüzdeden geri hesaplanır (Truncgil'deki gibi).
    const c = change.get(k)
    if (c != null && c > -100) q.prevClose = q.bid / (1 + c / 100)
  }
  return out
}

const cache = new Map<string, { at: number; data: Map<string, Quote> }>()

async function page(url: string, parse: (h: string) => Map<string, Quote>) {
  const hit = cache.get(url)
  if (hit && Date.now() - hit.at < 60_000) return hit.data
  const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'tr-TR' }, signal: AbortSignal.timeout(12000) })
  if (!r.ok) throw new Error(`${url} ${r.status}`)
  const data = parse(await r.text())
  if (!data.size) throw new Error(`${url} veri yok`)
  cache.set(url, { at: Date.now(), data })
  return data
}

export async function getBank(slug: string, type: string, code: string): Promise<Quote | null> {
  if (!/^[a-z0-9-]+$/.test(slug)) return null
  if (type === 'gold') {
    const key = GOLD_KEYS[code]
    return key ? (await page(`https://altin.doviz.com/${slug}`, parseGoldPage)).get(key) ?? null : null
  }
  return (await page(`https://kur.doviz.com/${slug}`, parseFxPage)).get(code.replace('TRY', '')) ?? null
}
