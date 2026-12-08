import { useSyncExternalStore } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api, type Portfolio, type Position } from './api.ts'

/*
 * Özet ve defterde gösterilen kâr/zarar dönemi. Seçim tarayıcıda hatırlanır.
 * Gün: önceki kapanıştan (anlık). Hafta/ay/yıl: sunucu geçmiş fiyatlardan hesaplar (/api/getiri).
 * Tümü: ödediğin kısmın baştan beri kâr/zararı. Hediye/miras hiçbir dönemde kâr/zarara katılmaz.
 */
export type Donem = 'gun' | 'hafta' | 'ay' | 'yil' | 'tumu'
// satir: telefonda her satırdaki rakamın önüne yazılan kısa ad
export const DONEMLER: { k: Donem; kisa: string; uzun: string; satir: string; gun?: number }[] = [
  { k: 'gun', kisa: 'Gün', uzun: 'Bugün', satir: 'bugün' },
  { k: 'hafta', kisa: 'Hafta', uzun: 'Son 7 gün', satir: '7 gün', gun: 7 },
  { k: 'ay', kisa: 'Ay', uzun: 'Son 30 gün', satir: '30 gün', gun: 30 },
  { k: 'yil', kisa: 'Yıl', uzun: 'Son 1 yıl', satir: '1 yıl', gun: 365 },
  { k: 'tumu', kisa: 'Tümü', uzun: 'Başından beri', satir: 'toplam' },
]

const ANAHTAR = 'kese-donem'
let secili: Donem = (DONEMLER.some((d) => d.k === localStorage.getItem(ANAHTAR)) ? localStorage.getItem(ANAHTAR) : 'gun') as Donem
const dinleyenler = new Set<() => void>()
export function donemSec(d: Donem) {
  secili = d
  localStorage.setItem(ANAHTAR, d)
  dinleyenler.forEach((f) => f())
}
const abone = (f: () => void) => { dinleyenler.add(f); return () => dinleyenler.delete(f) }

export interface Getiri { gun: number; baslangic: string; toplam: number; yuzde: number | null; yaklasik: boolean; eksik: number; varliklar: { id: number; degisim: number; yuzde: number | null; taban: number; yaklasik: boolean }[] }
// taban: yüzdenin paydası (dönem başı değer + eklenen para); grup toplamlarında yüzde için.
export interface Deger { degisim: number | null; yuzde: number | null; taban?: number; yaklasik?: boolean; maliyetsiz?: boolean }

export function useDonem(pf: Portfolio | undefined) {
  const donem = useSyncExternalStore(abone, () => secili)
  const tanim = DONEMLER.find((d) => d.k === donem)!
  const q = useQuery({
    queryKey: ['getiri', tanim.gun],
    queryFn: () => api<Getiri>(`/getiri?gun=${tanim.gun}`),
    enabled: !!tanim.gun && !!pf,
    staleTime: 60_000,
    refetchInterval: 5 * 60_000,
  })
  const harita = new Map(q.data?.varliklar.map((v) => [v.id, v]))

  // Yalnızca hediye/mirastan oluşan varlıkta kâr/zarar yoktur (maliyetsiz).
  const yalnizHediye = (p: Position) => p.paidQty <= 0 && p.giftQty > 0
  const gunluk = (p: Position): Deger => (yalnizHediye(p) ? { degisim: null, yuzde: null, maliyetsiz: true } : { degisim: p.dayChange, yuzde: p.dayPct, taban: (p.paidValue ?? 0) - (p.dayChange ?? 0) })
  const deger = (p: Position): Deger | null => {
    if (yalnizHediye(p)) return { degisim: null, yuzde: null, maliyetsiz: true }
    if (donem === 'gun') return gunluk(p)
    if (donem === 'tumu') return p.pnl == null ? { degisim: null, yuzde: null, maliyetsiz: p.giftQty > 0 } : { degisim: p.pnl, yuzde: p.pnlPct, taban: p.cost }
    if (!q.data) return null
    const v = harita.get(p.asset.id)
    return v ? { degisim: v.degisim, yuzde: v.yuzde, taban: v.taban, yaklasik: v.yaklasik } : { degisim: null, yuzde: null }
  }
  const t = pf?.totals
  const toplam: Deger | null =
    donem === 'gun' ? { degisim: t?.dayChange ?? null, yuzde: t?.dayPct ?? null }
    : donem === 'tumu' ? { degisim: t?.pnl ?? null, yuzde: t?.pnlPct ?? null }
    : q.data ? { degisim: q.data.toplam, yuzde: q.data.yuzde, yaklasik: q.data.yaklasik } : null

  // Satırdaki dönem sütunu: "Tümü" seçiliyken toplam kâr/zarar zaten yanında, orada bugünü göster.
  const orta = (p: Position): Deger | null => (donem === 'tumu' ? gunluk(p) : deger(p))
  const ortaEtiket = donem === 'tumu' ? 'Bugün' : tanim.uzun

  /** Bir satır grubunun seçili dönemdeki toplamı (defterdeki tür başlıkları). null = hesaplanıyor. */
  const grup = (ps: Position[]): Deger | null => {
    const d = ps.map(deger)
    if (d.some((x) => x == null)) return null
    const say = d.filter((x): x is Deger => x != null && x.degisim != null)
    if (!say.length) return { degisim: null, yuzde: null, maliyetsiz: d.some((x) => x?.maliyetsiz) }
    const degisim = say.reduce((t, x) => t + x.degisim!, 0), taban = say.reduce((t, x) => t + (x.taban ?? 0), 0)
    return { degisim, yuzde: taban > 0 ? (degisim / taban) * 100 : null, taban, yaklasik: say.some((x) => x.yaklasik) }
  }

  return { donem, tanim, deger, grup, toplam, orta, ortaEtiket, yukleniyor: !!tanim.gun && q.isLoading, hata: q.isError, eksik: q.data?.eksik ?? 0 }
}
