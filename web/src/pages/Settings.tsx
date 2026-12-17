import { useId, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { api, useApiMutation, useBanks, usePortfolio, useSettings } from '../lib/api.ts'
import { today } from '../lib/format.ts'

function download(name: string, text: string, type: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type }))
  a.download = name
  a.click()
  URL.revokeObjectURL(a.href)
}

// alt: telefonda denetim metnin altına, tam genişlikte iner (geniş seçim kutuları sıkışmasın).
const Row = ({ title, hint, htmlFor, alt, children }: { title: string; hint?: string; htmlFor?: string; alt?: boolean; children: ReactNode }) => (
  <div className={`grid items-center gap-x-6 gap-y-3 border-b border-line px-5 py-4 last:border-0 ${alt ? 'grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto]' : 'grid-cols-[minmax(0,1fr)_auto]'}`}>
    <div className="min-w-0">
      {htmlFor ? <label htmlFor={htmlFor} className="font-semibold">{title}</label> : <div className="font-semibold">{title}</div>}
      {hint && <p className="mt-0.5 text-sm text-muted">{hint}</p>}
    </div>
    <div className={alt ? 'sm:justify-self-end' : 'justify-self-end'}>{children}</div>
  </div>
)

export default function SettingsPage() {
  const { data: s = {} } = useSettings()
  const { data: banks } = useBanks()
  const { data: pf } = usePortfolio()
  const file = useRef<HTMLInputElement>(null)
  const [msg, setMsg] = useState('')
  const ids = { source: useId(), privacy: useId(), ad: useId() }
  const save = useApiMutation((body: Record<string, string>) => api('/settings', { method: 'PUT', body }), [['settings']])
  const imp = useApiMutation((body: unknown) => api<{ assets: number; transactions: number }>('/import', { method: 'POST', body }), [['portfolio'], ['snapshots']])

  const exportCsv = () => {
    const rows = [['varlik', 'kod', 'tur', 'islem', 'adet', 'birim_fiyat_try', 'komisyon_try', 'tarih', 'not']]
    for (const p of pf?.positions ?? []) for (const t of p.transactions)
      rows.push([p.asset.name, p.asset.code, p.asset.type, t.gift ? 'hediye' : t.side === 'buy' ? 'alis' : 'satis', String(t.quantity), String(t.unit_price_try), String(t.fee_try), t.date, t.note])
    download('kese-partiler.csv', '﻿' + rows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(';')).join('\n'), 'text/csv')
  }

  return (
    <div>
      <h1 className="title-l mb-6">Ayarlar</h1>
      <div className="grid items-start gap-x-6 gap-y-10 lg:grid-cols-2">
      <section aria-labelledby="genel">
      <h2 id="genel" className="mb-3 text-[19px] font-bold tracking-tight">Genel</h2>
      <div className="page">
        <Row title="Uygulama adı" hint="Üst çubukta, kilit ekranında ve telefona yüklediğin uygulamada görünür." htmlFor={ids.ad} alt>
          <input id={ids.ad} key={s.app_name ?? 'Kese'} className="field h-11 w-full sm:h-10 sm:w-52" maxLength={40} defaultValue={s.app_name ?? 'Kese'}
            placeholder="Kese" enterKeyHint="done"
            onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
            onBlur={(e) => { const v = e.target.value.trim() || 'Kese'; if (v !== (s.app_name ?? 'Kese')) save.mutate({ app_name: v }) }} />
        </Row>
        <Row title="Varsayılan fiyat kaynağı" hint="Yeni altın ve döviz eklerken “Nerede duruyor?” sorusunda ön seçili gelir." htmlFor={ids.source} alt>
          <select id={ids.source} className="field h-11 w-full sm:h-10 sm:w-52" value={s.default_source ?? 'harem'} onChange={(e) => save.mutate({ default_source: e.target.value })}>
            <option value="harem">Elimde (Harem)</option>
            {banks?.map((b) => <option key={b.slug} value={`bank:${b.slug}`}>{b.name}</option>)}
          </select>
        </Row>
        <Row title="Fiyat kaynakları" hint="Harem, Truncgil ve bankalardan fiyat gelip gelmediğini tek tek dener.">
          <Link to="/kaynaklar" className="btn">Test et</Link>
        </Row>
        <Row title="Görünüm">
          <div role="radiogroup" aria-label="Görünüm" className="seg grid-cols-2">
            <button role="radio" aria-checked={s.theme !== 'dark'} onClick={() => save.mutate({ theme: 'light' })}>Açık</button>
            <button role="radio" aria-checked={s.theme === 'dark'} onClick={() => save.mutate({ theme: 'dark' })}>Koyu</button>
          </div>
        </Row>
        <Row title="Tutarları gizle" hint="Ekran paylaşırken rakamların yerine *** yazar. Üst çubuktaki göz düğmesiyle de açılır." htmlFor={ids.privacy}>
          <input id={ids.privacy} type="checkbox" role="switch" className="anahtar" checked={s.privacy === '1'} onChange={(e) => save.mutate({ privacy: e.target.checked ? '1' : '0' })} />
        </Row>
      </div>

      </section>
      <section aria-labelledby="yedek">
      <h2 id="yedek" className="mb-3 text-[19px] font-bold tracking-tight">Yedek</h2>
      <div className="page">
        <Row title="Dışa aktar" hint="Bütün varlıklar ve partiler. JSON geri yüklenebilir, CSV Excel'de açılır." alt>
          <div className="grid grid-cols-2 gap-2 sm:flex">
            <button className="btn" onClick={async () => download(`kese-${today()}.json`, JSON.stringify(await api('/export'), null, 2), 'application/json')}>JSON</button>
            <button className="btn" onClick={exportCsv} disabled={!pf}>CSV</button>
          </div>
        </Row>
        <Row title="Geri yükle" hint="JSON yedeği şimdiki defterin yerine geçer.">
          <>
            <button className="btn" onClick={() => file.current?.click()}>Dosya seç</button>
            <input ref={file} type="file" accept="application/json" hidden onChange={async (e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (!f || !confirm('Şimdiki defter silinip bu yedekle değiştirilecek. Devam edilsin mi?')) return
              try {
                const r = await imp.mutateAsync(JSON.parse(await f.text()))
                setMsg(`${r.assets} varlık ve ${r.transactions} parti geri yüklendi.`)
              } catch (err) { setMsg(`Geri yüklenemedi: ${(err as Error).message}`) }
            }} />
          </>
        </Row>
      </div>
      {msg && <p role="status" className="mt-3 text-sm font-semibold text-muted">{msg}</p>}
      </section>
      </div>
    </div>
  )
}
