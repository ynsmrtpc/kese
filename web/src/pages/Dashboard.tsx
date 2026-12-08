import { lazy, Suspense, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Gift, Plus } from 'lucide-react'
import { usePortfolio, type Position } from '../lib/api.ts'
import { useDonem } from '../lib/donem.ts'
import { DonemSecici } from '../components/DonemSecici.tsx'
import { pct, short, signed, tl, tone, TYPE_COLOR, TYPE_LABEL, TYPE_ORDER } from '../lib/format.ts'

// Grafik kütüphanesi büyük; özetin üst bandı onu beklemeden çizilir.
const History = lazy(() => import('../components/History.tsx'))
import { useAdd } from '../App.tsx'
import { Delta, Empty, Money, Ticker } from '../components/ui.tsx'
import { AssetSheet, HoldingHead, HoldingRow } from '../components/Holdings.tsx'

export default function Dashboard() {
  const add = useAdd()
  const { data, isLoading, error } = usePortfolio()
  const [openId, setOpenId] = useState<number | null>(null)
  const dn = useDonem(data)

  if (isLoading) return <p className="text-muted">Defter açılıyor…</p>
  if (error || !data) return <Empty title="Sunucuya ulaşılamadı">Uygulamayı <code>npm run dev</code> ya da <code>npm start</code> ile başlattığından emin ol.</Empty>
  const t = data.totals
  const open = data.positions.filter((p) => p.qty > 0)
  const selected = data.positions.find((p) => p.asset.id === openId)

  if (!open.length)
    return (
      <>
        <h1 className="sr-only">Özet</h1>
        <Empty title="Defterin boş. İlk satırı yaz."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <button className="btn btn-primary h-11" onClick={() => add(undefined, 'buy')}><Plus size={17} className="i-plus" />Satın aldığım bir şey</button>
              <button className="btn h-11" onClick={() => add(undefined, 'gift')}><Gift size={17} />Hediye ya da miras</button>
            </div>
          }>
          Altın, döviz, hisse ve fonlarını ekle. Geçmişte aldıklarını alış tarihi ve fiyatıyla, düğün takısı gibi hediyeleri yalnızca miktarıyla gir.
        </Empty>
      </>
    )

  const paidShare = t.value > 0 ? (t.paidValue / t.value) * 100 : 0
  const top = [...open].sort((a, b) => (b.value ?? 0) - (a.value ?? 0))

  return (
    <div className="space-y-7 sm:space-y-10">
      {/* Bant: toplam, bugün, ödenen/hediye ayrımı */}
      <section aria-labelledby="toplam">
        <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-1.5 sm:gap-y-4">
          <div>
            <h1 id="toplam" className="text-[15px] font-semibold text-muted">Toplam birikim</h1>
            <div className="mt-1 sm:mt-2"><Ticker text={tl(t.value)} className="hero-figure" /></div>
          </div>
          <div className="w-full sm:w-auto sm:pb-1 sm:text-right">
            <DonemSecici secili={dn.donem} className="w-full sm:w-auto" />
            <div className="mt-2.5 flex flex-wrap items-baseline gap-x-2 sm:block" aria-live="polite">
              <div className="text-[13px] font-semibold text-muted">{dn.donem === 'tumu' ? 'Başından beri, ödediğin kısım' : dn.tanim.uzun}</div>
              {dn.toplam ? (
                <>
                  <Delta value={dn.toplam.degisim} className="text-lg font-bold tracking-tight sm:block sm:text-2xl">{dn.toplam.yaklasik ? '≈ ' : ''}{signed(dn.toplam.degisim, 0)}</Delta>
                  <Delta value={dn.toplam.yuzde} className="text-sm font-semibold">{pct(dn.toplam.yuzde)}</Delta>
                </>
              ) : <span className="text-[15px] font-semibold text-muted sm:block sm:pt-1">{dn.hata ? 'hesaplanamadı' : 'hesaplanıyor…'}</span>}
            </div>
          </div>
        </div>

        <div className="mt-5 sm:mt-7">
          <div className="gizli-cubuk flex h-2.5 overflow-hidden sm:h-3 rounded-full bg-hover" role="img"
            aria-label={`Birikimin yüzde ${Math.round(paidShare)} kadarı parasını ödediğin varlıklar, kalanı hediye ve miras.`}>
            <div className="bg-accent transition-[width] duration-500" style={{ width: `${paidShare}%` }} />
            {t.giftValue > 0 && <div className="grow bg-gold" />}
          </div>
          <dl className="mt-3 grid grid-cols-3 gap-x-3 gap-y-3 sm:gap-x-10 lg:grid-cols-[auto_auto_1fr]">
            <div>
              <dt className="flex items-center gap-1.5 text-[12px] font-semibold text-muted sm:gap-2 sm:text-[13px]"><span className="size-2 shrink-0 rounded-full bg-accent sm:size-2.5" aria-hidden="true" /><span>Ödediğin<span className="hidden sm:inline"> kısım</span></span></dt>
              <dd className="mt-0.5"><Money className="text-[15px] font-bold sm:text-lg">{tl(t.paidValue, 0)}</Money>
                <span className="block text-[12px] text-muted sm:ml-2 sm:inline sm:text-sm">maliyet <Money>{tl(t.cost, 0)}</Money></span></dd>
            </div>
            <div>
              <dt className="text-[12px] font-semibold text-muted sm:text-[13px]">Kâr / zarar</dt>
              <dd className="mt-0.5"><Delta value={t.pnl} className="text-[15px] font-bold sm:text-lg">{signed(t.pnl, 0)}</Delta>
                <Delta value={t.pnlPct} className="block text-[12px] font-semibold sm:ml-2 sm:inline sm:text-sm">{pct(t.pnlPct)}</Delta></dd>
            </div>
            {t.giftValue > 0 && (
              <div className="text-right lg:justify-self-end">
                <dt className="flex items-center justify-end gap-1.5 text-[12px] font-semibold text-muted sm:gap-2 sm:text-[13px]"><span className="size-2 shrink-0 rounded-full bg-gold sm:size-2.5" aria-hidden="true" /><span>Hediye<span className="hidden sm:inline"> ve miras</span></span></dt>
                <dd className="mt-0.5"><Money className="text-[15px] font-bold sm:text-lg">{tl(t.giftValue, 0)}</Money><span className="block text-[12px] text-gold sm:ml-2 sm:inline sm:text-sm">maliyetsiz</span></dd>
              </div>
            )}
          </dl>
          {t.missing > 0 && <p className="mt-3 text-sm font-semibold text-gold">{t.missing} varlığın güncel fiyatı alınamadı; toplamda son bilinen fiyat ya da hiç yer almıyor.</p>}
        </div>
      </section>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <section aria-labelledby="defter-ozet" className="page overflow-hidden pt-4">
          <div className="mb-3 flex items-center justify-between px-4 sm:px-5">
            <h2 id="defter-ozet" className="text-[19px] font-bold tracking-tight">Defter</h2>
            <Link to="/defter" className="btn btn-ghost h-9 text-sm">Tümü ve partiler<ArrowRight size={15} className="i-arrow" /></Link>
          </div>
          <HoldingHead orta={dn.ortaEtiket} />
          <ul className="divide-y divide-line">
            {top.slice(0, 8).map((p) => <HoldingRow key={p.asset.id} p={p} orta={dn.orta(p)} mobil={dn.deger(p)} etiket={dn.tanim.satir} onOpen={() => setOpenId(p.asset.id)} />)}
          </ul>
          {top.length > 8 && <Link to="/defter" className="block border-t border-line px-5 py-3 text-sm font-semibold text-accent underline underline-offset-2">{top.length - 8} varlık daha</Link>}
        </section>

        <div className="min-w-0 space-y-4 sm:space-y-6">
          <Allocation byType={t.byType} total={t.value} />
          <Kaynak positions={data.positions} dn={dn} onOpen={setOpenId} />
        </div>
      </div>

      <Suspense fallback={<div className="page h-[340px]" aria-hidden="true" />}><History /></Suspense>
      {selected && <AssetSheet p={selected} onClose={() => setOpenId(null)} />}
    </div>
  )
}

function Allocation({ byType, total }: { byType: Record<string, { value: number }>; total: number }) {
  const types = TYPE_ORDER.filter((k) => byType[k]?.value > 0).sort((a, b) => byType[b].value - byType[a].value)
  return (
    <section aria-labelledby="dagilim" className="page min-w-0 p-4 sm:p-5">
      <h2 id="dagilim" className="text-[17px] font-bold tracking-tight">Dağılım</h2>
      <div className="gizli-cubuk mt-4 flex h-2.5 gap-0.5 overflow-hidden rounded-full" aria-hidden="true">
        {types.map((k) => <div key={k} style={{ width: `${(byType[k].value / total) * 100}%`, background: TYPE_COLOR[k] }} />)}
      </div>
      <ul className="mt-4 space-y-2">
        {types.map((k) => (
          <li key={k} className="flex items-center gap-2.5 text-[15px]">
            <span className="size-2.5 shrink-0 rounded-full" style={{ background: TYPE_COLOR[k] }} aria-hidden="true" />
            <span className="min-w-0 truncate font-semibold">{TYPE_LABEL[k]}</span>
            <Money className="ml-auto shrink-0 text-sm text-muted">%{((byType[k].value / total) * 100).toFixed(1).replace('.', ',')}</Money>
            <Money className="w-20 shrink-0 text-right font-semibold sm:w-24">{short(byType[k].value)}</Money>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** Seçili dönemde kâr/zarar hangi varlıktan geldi: kazandıranlar üstte, kaybettirenler altta. */
function Kaynak({ positions, dn, onOpen }: { positions: Position[]; dn: ReturnType<typeof useDonem>; onOpen: (id: number) => void }) {
  const [hepsi, setHepsi] = useState(false)
  const satirlar = positions
    .map((p) => ({ p, d: dn.deger(p) }))
    .filter((x): x is { p: Position; d: { degisim: number; yuzde: number | null; yaklasik?: boolean } } => x.d?.degisim != null && Math.abs(x.d.degisim) >= 1)
    .sort((a, b) => b.d.degisim - a.d.degisim)
  const enBuyuk = Math.max(1, ...satirlar.map((x) => Math.abs(x.d.degisim)))
  const gorunen = hepsi ? satirlar : satirlar.slice(0, 6)
  return (
    <section aria-labelledby="kaynak" className="page min-w-0 p-4 sm:p-5">
      <h2 id="kaynak" className="text-[17px] font-bold tracking-tight">Kâr/zarar nereden geldi</h2>
      <p className="mt-0.5 text-[13px] text-muted">{dn.donem === 'tumu' ? 'Başından beri, ödediğin kısım' : dn.tanim.uzun}{satirlar.some((x) => x.d.yaklasik) ? ' · ≈ altın yaklaşık' : ''}</p>
      {dn.yukleniyor ? <p className="mt-3 text-sm text-muted">Geçmiş fiyatlar alınıyor. Fon varsa TEFAS yüzünden bir dakika sürebilir.</p>
        : dn.hata ? <p className="mt-3 text-sm text-muted">Geçmiş fiyatlar alınamadı.</p>
        : !satirlar.length ? <p className="mt-3 text-sm text-muted">Bu dönemde değişim yok.</p> : (
          <ul className="mt-3 space-y-1">
            {gorunen.map(({ p, d }) => (
              <li key={p.asset.id}>
                <button type="button" onClick={() => onOpen(p.asset.id)} className="ledger-row -mx-2 block w-[calc(100%+1rem)] cursor-pointer rounded-[var(--r-ctl)] px-2 py-2 text-left">
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0 truncate text-[15px] font-semibold" title={p.asset.name}>{p.asset.name}</span>
                    <Delta value={d.degisim} className="shrink-0 text-sm font-bold">{d.yaklasik ? '≈ ' : ''}{signed(d.degisim, 0)}</Delta>
                  </span>
                  <span className="gizli-cubuk mt-1.5 block h-1.5 overflow-hidden rounded-full bg-hover" aria-hidden="true">
                    <span className={`block h-full rounded-full ${d.degisim >= 0 ? 'bg-up' : 'bg-down'}`} style={{ width: `${Math.max(2, (Math.abs(d.degisim) / enBuyuk) * 100)}%` }} />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      {satirlar.length > 6 && <button type="button" className="mt-2 text-sm font-semibold text-accent underline underline-offset-2" onClick={() => setHepsi(!hepsi)}>{hepsi ? 'Daha az göster' : `Tümünü göster (${satirlar.length})`}</button>}
      {dn.eksik > 0 && <p className="mt-2 text-[13px] text-gold">{dn.eksik} varlığın geçmiş fiyatı bulunamadı, toplama katılmadı.</p>}
    </section>
  )
}
