import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { KASA_YOLU } from './db.ts'

/*
 * Uygulamanın adı (Ayarlar'dan değişir). Kilit ekranı ve yüklenen uygulamanın adı kasa açılmadan
 * görünmesi gerektiği için adın bir kopyası kasanın yanında düz metin durur; içinde yalnızca ad vardır.
 */
export const VARSAYILAN_AD = 'Kese'
const YOL = resolve(dirname(KASA_YOLU), 'uygulama-adi.txt')

export const adTemizle = (s: string) => s.replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 40)

export function uygulamaAdi() {
  try { return (existsSync(YOL) && adTemizle(readFileSync(YOL, 'utf8'))) || VARSAYILAN_AD } catch { return VARSAYILAN_AD }
}

export function adYaz(ad: string) {
  const temiz = adTemizle(ad)
  if (!temiz || temiz === VARSAYILAN_AD) rmSync(YOL, { force: true })
  else writeFileSync(YOL, temiz, 'utf8')
}
