import { useId } from 'react'
import { Link } from 'react-router-dom'
import { X } from 'lucide-react'
import { api, useApiMutation, useBanks, useMarket, useSettings, type Quote } from '../lib/api.ts'
import { ago, price } from '../lib/format.ts'
import { LiveDot } from '../components/ui.tsx'

// Alış büyük (değerleme bununla yapılır), satış altında küçük.
const Cell = ({ q, best }: { q: Quote | null; best?: boolean }) =>
  q ? (
    <td className="px-4 py-3.5 text-right num">
      <div className={`font-bold ${best ? 'text-accent' : ''}`}>{price(q.bid)}</div>
      <div className="text-[13px] text-muted">{price(q.ask)}</div>
    </td>
  ) : <td className="px-4 py-3.5 text-right text-sm text-muted">yok</td>

export default function Market() {
  const { data, isLoading } = useMarket()
  const { data: banks } = useBanks()
  const { data: settings } = useSettings()
  const save = useApiMutation((market_banks: string) => api('/settings', { method: 'PUT', body: { market_banks } }), [['market'], ['settings']])
  const name = (s: string) => banks?.find((b) => b.slug === s)?.name ?? s
  const selected = data?.banks ?? []
  const set = (list: string[]) => save.mutate(list.join(','))
  const addId = useId()

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="title-l">Piyasa</h1>
          <p className="mt-1 max-w-xl text-muted">Kalın rakam alış, altındaki satış fiyatı. Elindekini bozdurduğunda alış fiyatını alırsın; her satırda en yükseği yeşil.</p>
        </div>
        <div className="flex items-center gap-4">
          {data && <LiveDot connected={data.harem.connected} />}
          <Link to="/kaynaklar" className="text-[13px] font-semibold text-accent underline-offset-2 hover:underline">Kaynakları test et</Link>
          <div>
            <label htmlFor={addId} className="sr-only">Karşılaştırmaya banka ekle</label>
            <select id={addId} className="field h-10 w-52" value="" disabled={!settings} onChange={(e) => e.target.value && set([...selected, e.target.value])}>
              <option value="">Banka ekle…</option>
              {banks?.filter((b) => !selected.includes(b.slug)).map((b) => <option key={b.slug} value={b.slug}>{b.name}</option>)}
            </select>
          </div>
        </div>
      </div>
      {isLoading || !data ? <p className="text-muted">Fiyatlar alınıyor…</p> : (
        <>
        {/* Telefon: her ürün bir kart, kaynaklar alt alta */}
        <ul className="space-y-3 sm:hidden">
          {data.rows.map((r) => {
            const kaynaklar = [['Harem', r.harem] as const, ...selected.map((b) => [name(b), r.banks[b] ?? null] as const)]
            const bids = kaynaklar.map(([, q]) => q?.bid).filter((x): x is number => x != null)
            const best = bids.length > 1 ? Math.max(...bids) : null
            return (
              <li key={r.code} className="page p-4">
                <div className="flex items-baseline justify-between gap-3">
                  <h2 className="font-semibold">{r.name}</h2>
                  <span className="text-[13px] text-muted">{r.harem ? ago(r.harem.fetchedAt) : 'fiyat yok'}</span>
                </div>
                <dl className="mt-2 divide-y divide-line">
                  {kaynaklar.map(([ad, q]) => (
                    <div key={ad} className="flex items-baseline justify-between gap-3 py-2">
                      <dt className="text-sm text-muted">{ad}</dt>
                      <dd className="num text-right">
                        {q ? <><span className={`font-bold ${q.bid === best ? 'text-accent' : ''}`}>{price(q.bid)}</span><span className="ml-2 text-[13px] text-muted">{price(q.ask)}</span></> : <span className="text-sm text-muted">yok</span>}
                      </dd>
                    </div>
                  ))}
                </dl>
              </li>
            )
          })}
        </ul>
        <div className="page hidden overflow-x-auto sm:block">
          <table className="w-full min-w-[560px]">
            <caption className="sr-only">Harem ve seçili bankaların alış ve satış fiyatları</caption>
            <thead>
              <tr className="border-b border-line text-[13px] text-muted">
                <th scope="col" className="px-4 py-3 text-left font-semibold">Ürün</th>
                <th scope="col" className="px-4 py-3 text-right font-semibold">Harem</th>
                {selected.map((b) => (
                  <th scope="col" key={b} className="px-4 py-3 text-right font-semibold">
                    <span className="inline-flex items-center gap-1">{name(b)}
                      <button aria-label={`${name(b)} sütununu kaldır`} className="btn btn-ghost size-7 px-0" onClick={() => set(selected.filter((x) => x !== b))}><X size={14} /></button>
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.rows.map((r) => {
                const bids = [r.harem?.bid, ...selected.map((b) => r.banks[b]?.bid)].filter((x): x is number => x != null)
                const best = bids.length > 1 ? Math.max(...bids) : null
                return (
                  <tr key={r.code} className="border-t border-line">
                    <th scope="row" className="px-4 py-3.5 text-left font-normal">
                      <div className="font-semibold">{r.name}</div>
                      <div className="text-[13px] text-muted">{r.harem ? ago(r.harem.fetchedAt) : 'fiyat yok'}</div>
                    </th>
                    <Cell q={r.harem} best={r.harem?.bid === best} />
                    {selected.map((b) => <Cell key={b} q={r.banks[b]} best={r.banks[b]?.bid === best} />)}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        </>
      )}
    </div>
  )
}
