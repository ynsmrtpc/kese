// "6.148,85" / "50,6152" -> number
export function parseTr(s: string | undefined | null): number | null {
  if (!s) return null
  const t = s.replace(/[^\d.,-]/g, '')
  if (!t) return null
  const n = parseFloat(t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t)
  return Number.isFinite(n) ? n : null
}
