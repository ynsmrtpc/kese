import { useSyncExternalStore } from 'react'

/*
 * Uygulamanın adı (Ayarlar → Uygulama adı). Kilit ekranında sunucunun /api/kasa cevabından,
 * kilit açılınca ayarlardan gelir. Son bilinen ad tarayıcıda da tutulur: ilk boyamada "Kese" görünüp değişmesin.
 */
export const VARSAYILAN_AD = 'Kese'
const ANAHTAR = 'kese-ad'
let ad = localStorage.getItem(ANAHTAR) || VARSAYILAN_AD
const dinleyenler = new Set<() => void>()

export function adAyarla(yeni: string | undefined | null) {
  const s = (yeni ?? '').trim() || VARSAYILAN_AD
  if (s === ad) return
  ad = s
  localStorage.setItem(ANAHTAR, s)
  dinleyenler.forEach((f) => f())
}

export const useAd = () => useSyncExternalStore((f) => { dinleyenler.add(f); return () => dinleyenler.delete(f) }, () => ad)
