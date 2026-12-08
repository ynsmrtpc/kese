import { useId, useState } from 'react'
import { Plus, Search } from 'lucide-react'
import { usePortfolio } from '../lib/api.ts'
import { useDonem } from '../lib/donem.ts'
import { DonemSecici } from '../components/DonemSecici.tsx'
import { pct, signed, tl, TYPE_LABEL, TYPE_ORDER } from '../lib/format.ts'
import { useAdd } from '../App.tsx'
import { Delta, Empty, Money } from '../components/ui.tsx'
import { AssetSheet, HoldingHead, HoldingRow } from '../components/Holdings.tsx'

export default function Ledger() {
  const add = useAdd()
  const { data, isLoading } = usePortfolio()
  const dn = useDonem(data)
  const [openId, setOpenId] = useState<number | null>(null)
  const [type, setType] = useState('all')
  const [q, setQ] = useState('')
  const [closed, setClosed] = useState(false)
  const searchId = useId()

  if (isLoading || !data) return <p className="text-muted">Defter açılıyor…</p>
  const selected = data.positions.find((p) => p.asset.id === openId)
  const needle = q.trim().toLocaleLowerCase('tr')
  const list = data.positions.filter((p) =>
    (closed || p.qty > 0) &&
    (type === 'all' || p.asset.type === type) &&
    (!needle || `${p.asset.name} ${p.asset.code} ${p.asset.account_label}`.toLocaleLowerCase('tr').includes(needle)))
  const types = TYPE_ORDER.filter((k) => data.positions.some((p) => p.asset.type === k && (closed || p.qty > 0)))

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-4 sm:mb-6">
        <div>
          <h1 className="title-l">Defter</h1>
          <p className="mt-1 text-[15px] text-muted sm:text-base">Bir satıra dokun: partileri, her alışın getirisini ve hediyeleri gör.</p>
        </div>
        <button className="btn btn-primary hidden sm:inline-flex" onClick={() => add()}><Plus size={17} className="i-plus" />Ekle</button>
      </div>

      {!data.positions.length ? (
        <Empty title="Defterde henüz satır yok." action={<button className="btn btn-primary" onClick={() => add()}><Plus size={17} className="i-plus" />İlk kaydı ekle</button>} />
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <div role="radiogroup" aria-label="Türe göre süz" className="chip-row">
              {['all', ...types].map((k) => <button key={k} role="radio" aria-checked={type === k} className="chip" onClick={() => setType(k)}>{k === 'all' ? 'Tümü' : TYPE_LABEL[k]}</button>)}
            </div>
            <DonemSecici secili={dn.donem} className="w-full sm:ml-auto sm:w-auto" />
            <div className="relative w-full sm:w-56">
              <label htmlFor={searchId} className="sr-only">Defterde ara</label>
              <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" aria-hidden="true" />
              <input id={searchId} type="search" className="field h-10 pl-9" placeholder="Ara: çeyrek, THYAO, Ziraat" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
          </div>

          {!list.length ? <Empty title="Bu süzgece uyan satır yok." /> : (
            <div className="space-y-4 sm:space-y-6">
              {TYPE_ORDER.map((k) => {
                const rows = list.filter((p) => p.asset.type === k).sort((a, b) => (b.value ?? 0) - (a.value ?? 0))
                if (!rows.length) return null
                const value = rows.reduce((s, p) => s + (p.value ?? 0), 0)
                const g = dn.grup(rows)
                return (
                  <section key={k} aria-labelledby={`grup-${k}`} className="page overflow-hidden pt-4">
                    <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 px-4 sm:px-5">
                      <h2 id={`grup-${k}`} className="text-[19px] font-bold tracking-tight">{TYPE_LABEL[k]}</h2>
                      <div className="text-right text-sm">
                        <Money className="font-bold">{tl(value, 0)}</Money>
                        <span className="ml-3">
                          <span className="text-muted">{dn.tanim.satir} </span>
                          {!g ? <span className="text-muted">…</span>
                            : g.degisim == null ? <span className={`font-semibold ${g.maliyetsiz ? 'text-gold' : 'text-muted'}`}>{g.maliyetsiz ? 'maliyetsiz' : 'yok'}</span>
                            : <Delta value={g.degisim} className="font-semibold">{g.yaklasik ? '≈ ' : ''}{signed(g.degisim, 0)} ({pct(g.yuzde)})</Delta>}
                        </span>
                      </div>
                    </div>
                    <HoldingHead orta={dn.ortaEtiket} />
                    <ul className="divide-y divide-line">
                      {rows.map((p) => <HoldingRow key={p.asset.id} p={p} orta={dn.orta(p)} mobil={dn.deger(p)} etiket={dn.tanim.satir} onOpen={() => setOpenId(p.asset.id)} />)}
                    </ul>
                  </section>
                )
              })}
            </div>
          )}

          <label className="mt-6 inline-flex cursor-pointer items-center gap-2.5 text-sm font-semibold text-muted">
            <input type="checkbox" className="size-[18px] accent-[var(--accent)]" checked={closed} onChange={(e) => setClosed(e.target.checked)} />
            Tamamen satılmış varlıkları da göster
          </label>
        </>
      )}
      {selected && <AssetSheet p={selected} onClose={() => setOpenId(null)} />}
    </div>
  )
}
