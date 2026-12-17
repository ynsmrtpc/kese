import type { FastifyInstance } from 'fastify'
import { db } from '../db.ts'
import type { Quote } from '../types.ts'
import { FX, GOLD, BANK_GOLD } from '../catalog.ts'
import { BANKS, getBank } from '../sources/bank.ts'
import { HAREM_URL, haremHata, haremStatus } from '../sources/harem.ts'
import { getTruncgil, trunc } from '../sources/fallback.ts'
import { haremCode, haremFiyat } from '../services/prices.ts'

// Kaynak testi: her fiyat kaynağını önbelleğe bakmadan dener, ürün ürün ne geldiğini döner.
// Uygulamanın değerleme yolu (resolvePrice) kullanılmaz; o yol yedeğe düştüğü için hangi kaynağın
// çalışmadığını gizler.

interface Deneme { ok: boolean; ms: number; hata: string | null }

async function olc<T>(fn: () => Promise<T>): Promise<{ sonuc: T | null } & Deneme> {
  const t0 = performance.now()
  try {
    const sonuc = await fn()
    return { sonuc, ok: true, ms: Math.round(performance.now() - t0), hata: null }
  } catch (e) {
    return { sonuc: null, ok: false, ms: Math.round(performance.now() - t0), hata: (e as Error).message }
  }
}

const URUNLER = [
  ...FX.map(([code, name]) => ({ type: 'fx', code, name })),
  ...GOLD.map(([code, name]) => ({ type: 'gold', code, name })),
]

export async function kaynakTestiRoutes(app: FastifyInstance) {
  app.get<{ Querystring: { banka?: string } }>('/api/kaynak-testi', async (req) => {
    const varsayilan = (db.prepare(`SELECT value FROM settings WHERE key='market_banks'`).get() as any)?.value?.split(',')[0]
    const banka = BANKS.find((b) => b.slug === (req.query.banka || varsayilan))?.slug ?? 'ziraat-bankasi'

    // Truncgil tek dosya: bir kez taze indir, ürünler aynı veriden okunur.
    const truncgil = await olc(() => trunc(true))

    // Harem: önbellek atlanır, kodlar sırayla istenir (ürün başına bir istek).
    const haremDeneme: Deneme = { ok: true, ms: 0, hata: null }
    const haremFiyatlari = new Map<string, Quote | null>()
    for (const u of URUNLER) {
      const d = await olc(() => haremFiyat(u.type, u.code, true))
      haremDeneme.ms += d.ms
      haremFiyatlari.set(u.code, d.sonuc)
    }
    if (haremHata().lastError) { haremDeneme.ok = false; haremDeneme.hata = haremHata().lastError }
    else if (![...haremFiyatlari.values()].some(Boolean)) { haremDeneme.ok = false; haremDeneme.hata = 'hiçbir üründe fiyat gelmedi' }

    // Banka: döviz ve altın ayrı sayfalar; ilk ürün sayfayı indirir, gerisi aynı sayfadan okur.
    const bankaDeneme: Deneme = { ok: true, ms: 0, hata: null }
    const satirlar = []
    for (const u of URUNLER) {
      const bankaVar = u.type === 'fx' || BANK_GOLD.includes(u.code)
      let bankaFiyat: Quote | null = null
      if (bankaVar) {
        const d = await olc(() => getBank(banka, u.type, haremCode(u.type, u.code)))
        bankaDeneme.ms += d.ms
        if (!d.ok) { bankaDeneme.ok = false; bankaDeneme.hata ??= d.hata }
        bankaFiyat = d.sonuc
      }
      satirlar.push({
        ...u,
        harem: haremFiyatlari.get(u.code) ?? null,
        truncgil: truncgil.ok ? await getTruncgil(haremCode(u.type, u.code)).catch(() => null) : null,
        banka: bankaVar ? bankaFiyat : undefined,
      })
    }

    const durum = haremStatus()
    return {
      zaman: Date.now(),
      banka,
      harem: { ...durum, ...haremHata(), url: HAREM_URL },
      kaynaklar: {
        harem: haremDeneme,
        truncgil: { ok: truncgil.ok, ms: truncgil.ms, hata: truncgil.hata },
        banka: bankaDeneme,
      },
      satirlar,
    }
  })
}
