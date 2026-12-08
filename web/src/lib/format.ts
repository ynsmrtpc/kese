// Fiyatı ya da verisi olmayan alanlar
export const MISSING = 'yok'
const nf = (min: number, max: number) => new Intl.NumberFormat('tr-TR', { minimumFractionDigits: min, maximumFractionDigits: max })
const f0 = nf(0, 0), f2 = nf(2, 2)

export const tl = (n: number | null | undefined, digits = 2) => (n == null ? MISSING : `₺${(digits ? f2 : f0).format(n)}`)
export const num = (n: number | null | undefined, max = 4) => (n == null ? MISSING : nf(0, max).format(n))
export const price = (n: number | null | undefined) => (n == null ? MISSING : nf(2, n < 10 ? 4 : 2).format(n))
export const signed = (n: number | null | undefined, digits = 2) =>
  n == null ? MISSING : `${n > 0 ? '+' : n < 0 ? '−' : ''}₺${(digits ? f2 : f0).format(Math.abs(n))}`
export const pct = (n: number | null | undefined) =>
  n == null ? MISSING : `${n > 0 ? '+' : n < 0 ? '−' : ''}%${f2.format(Math.abs(n))}`
export const tone = (n: number | null | undefined) => (n == null || Math.abs(n) < 0.005 ? 'text-muted' : n > 0 ? 'text-up' : 'text-down')

export function ago(ms: number | null) {
  if (!ms) return 'veri yok'
  const m = Math.round((Date.now() - ms) / 60000)
  if (m < 1) return 'şimdi'
  if (m < 60) return `${m} dk önce`
  const h = Math.round(m / 60)
  return h < 36 ? `${h} sa önce` : `${Math.round(h / 24)} gün önce`
}

export const TYPE_LABEL: Record<string, string> = { gold: 'Altın', fx: 'Döviz', stock: 'Hisse', fund: 'Fon', cash: 'Nakit' }
export const TYPE_ORDER = ['fund', 'stock', 'gold', 'fx', 'cash']
// Dağılım çubuğu için: renk değil ton farkı, defter mürekkebi gibi. Altın kendi sarısında.
export const TYPE_COLOR: Record<string, string> = { gold: 'var(--gold)', fx: 'var(--accent)', stock: 'var(--ink)', fund: 'var(--muted)', cash: 'var(--line-strong)' }
export const today = () => new Date().toLocaleDateString('sv-SE')
export const daysAgo = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return d.toLocaleDateString('sv-SE') }
export const monthsAgo = (n: number) => { const d = new Date(); d.setMonth(d.getMonth() - n); return d.toLocaleDateString('sv-SE') }

const dateFmt = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' })
export const longDate = (iso: string) => dateFmt.format(new Date(`${iso}T12:00:00`))

// "3 aydır", "1 yıl 2 aydır": bir partinin ne kadar süredir elde olduğu
export function heldFor(iso: string | null) {
  if (!iso) return ''
  const from = new Date(`${iso}T12:00:00`), now = new Date()
  let months = (now.getFullYear() - from.getFullYear()) * 12 + now.getMonth() - from.getMonth()
  if (now.getDate() < from.getDate()) months--
  if (months < 1) {
    const days = Math.max(0, Math.round((now.getTime() - from.getTime()) / 864e5))
    return days < 1 ? 'bugün' : `${days} gündür`
  }
  const y = Math.floor(months / 12), m = months % 12
  return [y && `${y} yıl`, m && `${m} ay`].filter(Boolean).join(' ') + 'dır'
}
// Türkçe yazımı esas alır: nokta binlik, virgül ondalık ("5.600" = 5600, "5.600,5" = 5600.5).
// Tek nokta ve arkasında 3'ten farklı hane varsa ondalık sayılır ("1.25" = 1.25).
export function parseAmount(s: string) {
  const t = s.trim().replace(/[\s₺]/g, '')
  if (!t || !/^[\d.,]+$/.test(t)) return NaN
  if (t.includes(',')) return Number(t.replace(/\./g, '').replace(',', '.'))
  if (/^\d{1,3}(\.\d{3})+$/.test(t)) return Number(t.replace(/\./g, ''))
  return Number(t)
}
export const short = (n: number | null | undefined) => {
  if (n == null) return MISSING
  const a = Math.abs(n)
  return a >= 1e6 ? `₺${nf(0, 2).format(n / 1e6)} mn` : a >= 1e4 ? `₺${nf(0, 1).format(n / 1e3)} bin` : tl(n, 0)
}

// Varlığın miktar birimi: gram altın "gr", çeyrek "adet", dolar "USD", nakit "₺"
const GRAM_CODES = new Set(['ALTIN', 'AYAR22', 'AYAR14', 'GUMUSTRY', 'PLATIN'])
export function unitOf(a: { type: string; code: string }) {
  if (a.type === 'cash') return '₺'
  if (a.type === 'fx') return a.code
  if (a.type === 'gold') return GRAM_CODES.has(a.code) ? 'gr' : 'adet'
  return 'adet'
}
