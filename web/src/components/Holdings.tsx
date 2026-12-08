import { ArrowRight, Gift, Plus, Trash2 } from 'lucide-react'
import { api, useApiMutation, useBanks, usePortfolio, type Position } from '../lib/api.ts'
import { ago, heldFor, longDate, num, pct, price, signed, tl, tone, unitOf } from '../lib/format.ts'
import { useAdd } from '../App.tsx'
import { Delta, Money, Sheet, SourceName, Stale } from './ui.tsx'
import { useDonem, type Deger } from '../lib/donem.ts'

// Satırın alt bilgisi: "12 gr · 10 hediye, 2 alış · Ziraat"
function meta(p: Position, bank?: string) {
  const u = unitOf(p.asset)
  const parts = [`${num(p.qty)} ${u}`]
  if (p.giftQty > 0 && p.paidQty > 0) parts.push(`${num(p.giftQty)} hediye, ${num(p.paidQty)} alış`)
  else if (p.giftQty > 0) parts.push('hediye')
  if (p.asset.type !== 'cash') parts.push(bank ?? (p.asset.price_source === 'harem' ? 'Harem' : p.asset.price_source === 'yahoo' ? 'BIST' : p.asset.price_source === 'tefas' ? 'TEFAS' : p.asset.price_source.slice(5)))
  return parts.join(' · ')
}

/** Kâr/zarar hücresi: tutar, altında yüzde. null = hesaplanıyor; ≈ = yaklaşık (altın geçmişi). */
export function DegerHucre({ d, mobil = false, etiket }: { d: Deger | null; mobil?: boolean; etiket?: string }) {
  if (!d) return <span className="text-[13px] text-muted">…</span>
  if (d.maliyetsiz) return <span className="text-[13px] font-semibold text-gold">maliyetsiz</span>
  if (d.degisim == null) return <span className="text-[13px] text-muted">yok</span>
  const tutar = `${d.yaklasik ? '≈ ' : ''}${signed(d.degisim, 0)}`
  if (mobil) return <span className="text-[13px]">{etiket && <span className="text-muted">{etiket} </span>}<Delta value={d.degisim} className="font-semibold">{tutar}<span className="font-normal"> · {pct(d.yuzde)}</span></Delta></span>
  return <><Delta value={d.degisim}>{tutar}</Delta><Delta value={d.yuzde} className="block text-[12px]">{pct(d.yuzde)}</Delta></>
}

const KOLON = 'sm:grid-cols-[minmax(0,1fr)_8.5rem_8rem_8.5rem_1.25rem]'

/** orta: seçili dönemin sütunu; mobil: telefonda tutarın altındaki satır (seçili dönem). */
export function HoldingRow({ p, onOpen, orta, mobil, etiket }: { p: Position; onOpen: () => void; orta: Deger | null; mobil: Deger | null; etiket?: string }) {
  const { data: banks } = useBanks()
  const bank = p.asset.price_source.startsWith('bank:') ? banks?.find((b) => b.slug === p.asset.price_source.slice(5))?.name : undefined
  return (
    <li>
      <button type="button" onClick={onOpen}
        className={`ledger-row grid w-full cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-0.5 px-4 py-3 text-left sm:px-5 sm:py-3.5 ${KOLON}`}>
        <span className="min-w-0">
          <span className="flex items-center gap-2 font-semibold">
            <span className="truncate">{p.asset.name}</span>
            {p.giftQty > 0 && <Gift size={14} className="shrink-0 text-gold" aria-label="Hediye partisi var" />}
            <Stale at={p.fetchedAt} stale={p.stale} />
          </span>
          <span className="sensitive block truncate text-[13px] text-muted num">{meta(p, bank)}</span>
        </span>
        <span className="text-right">
          <Money className="block font-bold">{tl(p.value, 0)}</Money>
          <span className="block sm:hidden"><DegerHucre d={mobil} mobil etiket={etiket} /></span>
        </span>
        <span className="hidden text-right text-[14px] sm:block"><DegerHucre d={orta} /></span>
        <span className="hidden text-right text-[14px] sm:block">
          <DegerHucre d={p.pnl == null ? { degisim: null, yuzde: null, maliyetsiz: p.giftQty > 0 } : { degisim: p.pnl, yuzde: p.pnlPct }} />
        </span>
        <ArrowRight size={16} className="i-arrow hidden text-muted sm:block" aria-hidden="true" />
      </button>
    </li>
  )
}

export function HoldingHead({ orta }: { orta: string }) {
  return (
    <div aria-hidden="true" className={`hidden gap-x-4 border-b border-line px-5 pb-2 text-[13px] font-semibold text-muted sm:grid ${KOLON}`}>
      <span>Varlık</span><span className="text-right">Değer</span><span className="text-right">{orta}</span><span className="text-right">Toplam kâr / zarar</span><span />
    </div>
  )
}

// Varlığın detay çekmecesi: özet ve partiler. Her alışın kendi getirisi, her hediyenin değeri.
export function AssetSheet({ p, onClose }: { p: Position; onClose: () => void }) {
  const add = useAdd()
  const { data: banks } = useBanks()
  // Özet/defterde seçili dönem: listedeki rakamla detay aynı dönemi göstersin.
  const { data: pf } = usePortfolio()
  const donem = useDonem(pf)
  const delTx = useApiMutation((id: number) => api(`/transactions/${id}`, { method: 'DELETE' }))
  const delAsset = useApiMutation((id: number) => api(`/assets/${id}`, { method: 'DELETE' }))
  const a = p.asset
  const u = unitOf(a)
  const bank = a.price_source.startsWith('bank:') ? banks?.find((b) => b.slug === a.price_source.slice(5))?.name : undefined
  const remove = () => { if (confirm(`${a.name} ve bütün partileri defterden silinsin mi?`)) delAsset.mutate(a.id, { onSuccess: onClose }) }

  const facts: [string, string, number | null][] = [
    ['Miktar', `${num(p.qty)} ${u}`, null],
    ['Güncel fiyat', p.price == null ? 'yok' : `₺${price(p.price)}`, null],
    ['Ödediğin', p.paidQty > 0 ? tl(p.cost, 0) : 'hiç', null],
    ['Ortalama maliyet', p.paidQty > 0 ? `₺${price(p.avgCost)}` : 'yok', null],
    ['Toplam kâr / zarar · başından beri', p.pnl == null ? 'yok' : `${signed(p.pnl, 0)} (${pct(p.pnlPct)})`, p.pnl],
    ['Hediye değeri', p.giftQty > 0 ? tl(p.giftValue, 0) : 'yok', null],
  ]
  if (p.realized) facts.push(['Satışlardan gerçekleşen', signed(p.realized, 0), p.realized])

  return (
    <Sheet title={a.name} sub={<><SourceName source={a.price_source} bank={bank} /> · fiyat {ago(p.fetchedAt)}{p.since ? ` · ${heldFor(p.since)} defterde` : ''}</>} onClose={onClose}
      footer={
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-primary" onClick={() => add(a, 'buy')}><Plus size={16} className="i-plus" />Alış</button>
          <button className="btn" onClick={() => add(a, 'gift')}><Gift size={16} />Hediye</button>
          {p.qty > 0 && <button className="btn" onClick={() => add(a, 'sell')}>Satış</button>}
        </div>
      }>
      <div className="flex items-baseline justify-between gap-4">
        <Money className="text-[2.5rem] font-extrabold leading-none tracking-[-0.04em]">{tl(p.value, 0)}</Money>
        <div className="text-right">
          <span className="block text-[12px] font-semibold text-muted">{donem.tanim.uzun}</span>
          <DegerHucre d={donem.deger(p)} mobil />
        </div>
      </div>
      <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-3 border-y border-line py-4">
        {facts.map(([k, v, t]) => (
          <div key={k}><dt className="text-[13px] text-muted">{k}</dt><dd className={`sensitive num font-semibold ${t == null ? '' : tone(t)}`}>{v}</dd></div>
        ))}
      </dl>

      <h3 className="mb-2 mt-6 text-[17px] font-bold tracking-tight">Partiler</h3>
      <ol className="divide-y divide-line border-y border-line">
        {p.transactions.map((t) => {
          const gift = t.gift === 1
          const sell = t.side === 'sell'
          // Bu alışın bugünkü fiyata göre getirisi (ortalama maliyetten bağımsız, yalnızca bu parti)
          const lotPnl = !gift && !sell && p.price != null ? t.quantity * (p.price - t.unit_price_try) : null
          const lotPct = lotPnl != null && t.unit_price_try > 0 ? ((p.price! - t.unit_price_try) / t.unit_price_try) * 100 : null
          return (
            <li key={t.id} className="group grid grid-cols-[auto_1fr_auto_auto] items-center gap-3 py-3">
              <span className={`grid size-8 place-items-center rounded-full text-[12px] font-bold ${gift ? 'bg-gold-soft text-gold' : sell ? 'bg-hover text-muted' : 'bg-accent-soft text-accent'}`} aria-hidden="true">
                {gift ? <Gift size={15} /> : sell ? 'S' : 'A'}
              </span>
              <div className="min-w-0">
                <div className="font-semibold"><Money>{num(t.quantity)} {u}</Money> <span className="font-normal text-muted">{gift ? (t.note || 'hediye') : sell ? 'satış' : 'alış'}</span></div>
                <div className="text-[13px] text-muted">{longDate(t.date)}{!sell ? ` · ${heldFor(t.date)}` : ''}{!gift ? <> · <Money>₺{price(t.unit_price_try)}</Money></> : null}</div>
              </div>
              <div className="text-right text-sm">
                {gift
                  ? <><Money className="block font-semibold">{p.price == null ? 'yok' : tl(t.quantity * p.price, 0)}</Money><span className="text-[12px] font-semibold text-gold">maliyetsiz</span></>
                  : sell
                    ? <Money className="block font-semibold">{tl(t.quantity * t.unit_price_try, 0)}</Money>
                    : <><Delta value={lotPnl} className="block font-semibold">{signed(lotPnl, 0)}</Delta><Delta value={lotPct} className="text-[12px]">{pct(lotPct)}</Delta></>}
              </div>
              <button className="btn btn-ghost size-11 px-0 opacity-60 hover:text-down group-hover:opacity-100 focus-visible:opacity-100" aria-label={`${longDate(t.date)} tarihli partiyi sil`}
                onClick={() => confirm('Bu parti silinsin mi?') && delTx.mutate(t.id)}><Trash2 size={15} /></button>
            </li>
          )
        })}
      </ol>
      <button className="mt-6 text-[13px] font-semibold text-muted underline underline-offset-2 hover:text-down" onClick={remove}>Varlığı defterden sil</button>
    </Sheet>
  )
}
