/*
 * Takvim günü her zaman Türkiye saatine göre (sunucunun saat dilimi ne olursa olsun).
 * toISOString() UTC verir: gece 00:00-03:00 arası "bugün" dün sanılırdı.
 * Başka bir dilim gerekirse .env: KESE_SAAT_DILIMI=Europe/Berlin
 */
function bicim(dilim: string) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: dilim, year: 'numeric', month: '2-digit', day: '2-digit' })
}
let f: Intl.DateTimeFormat
try { f = bicim(process.env.KESE_SAAT_DILIMI || 'Europe/Istanbul') } catch {
  console.warn(`Geçersiz KESE_SAAT_DILIMI: ${process.env.KESE_SAAT_DILIMI}; Europe/Istanbul kullanılıyor.`)
  f = bicim('Europe/Istanbul')
}

/** YYYY-MM-DD, Türkiye saatine göre. */
export const gunTR = (an: Date | number = Date.now()) => f.format(an)
