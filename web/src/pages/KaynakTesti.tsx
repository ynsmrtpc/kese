import { useId, useState, type FormEvent, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { RefreshCw } from 'lucide-react'
import { api, useBanks, type Quote } from '../lib/api.ts'
import { ago, price } from '../lib/format.ts'

// Fiyat kaynaklarını tek tek dener: hangisi çalışıyor, hangi ürün hangi kaynaktan gelmiyor.
interface Deneme { ok: boolean; ms: number | null; hata: string | null }
interface Sonuc {
  zaman: number
  banka: string
  harem: { connected: boolean; codes: number; lastMessage: number; lastError: string | null; lastErrorAt: number; url: string }
  kaynaklar: { harem: Deneme; truncgil: Deneme; banka: Deneme }
  satirlar: { type: string; code: string; name: string; harem: Quote | null; truncgil: Quote | null; banka?: Quote | null }[]
}

const Durum = ({ ok }: { ok: boolean }) => (
  <span className={`inline-flex items-center gap-1.5 text-sm font-semibold ${ok ? 'text-up' : 'text-down'}`}>
    <span aria-hidden="true" className={`size-2 rounded-full ${ok ? 'bg-up' : 'bg-down'}`} />{ok ? 'Çalışıyor' : 'Fiyat gelmiyor'}
  </span>
)

const Kart = ({ ad, d, children }: { ad: string; d: Deneme; children?: ReactNode }) => (
  <div className="page p-4">
    <div className="flex items-baseline justify-between gap-3">
      <h2 className="font-semibold">{ad}</h2>
      <Durum ok={d.ok} />
    </div>
    <dl className="mt-2 space-y-1 text-sm">
      {d.ms != null && <div className="flex justify-between gap-3"><dt className="text-muted">Süre</dt><dd className="num">{d.ms} ms</dd></div>}
      {children}
      {d.hata && <div><dt className="text-muted">Hata</dt><dd className="break-words font-mono text-[13px] text-down">{d.hata}</dd></div>}
    </dl>
  </div>
)

// "undefined": bu banka o ürünü satmıyor; null: satıyor ama fiyat gelmedi.
const Hucre = ({ q }: { q: Quote | null | undefined }) =>
  q === undefined ? <td className="px-4 py-3 text-right text-sm text-muted">—</td>
    : q ? (
      <td className="px-4 py-3 text-right num">
        <div className="font-bold">{price(q.bid)}</div>
        <div className="text-[13px] text-muted">{price(q.ask)}</div>
      </td>
    ) : <td className="px-4 py-3 text-right text-sm font-semibold text-down">yok</td>

export default function KaynakTesti() {
  const { data: banks } = useBanks()
  const [banka, setBanka] = useState('')
  const bankaId = useId()
  const { data, error, isFetching, refetch } = useQuery({
    queryKey: ['kaynak-testi', banka],
    queryFn: () => api<Sonuc>(`/kaynak-testi${banka ? `?banka=${banka}` : ''}`),
    refetchOnWindowFocus: false,
  })
  const bankaAdi = banks?.find((b) => b.slug === data?.banka)?.name ?? data?.banka ?? 'Banka'
  const h = data?.harem

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="title-l">Fiyat kaynakları</h1>
          <p className="mt-1 max-w-xl text-muted">Her kaynak önbelleğe bakılmadan, o an yeniden denenir. "yok" yazan hücre o kaynaktan fiyat gelmediğini gösterir.</p>
        </div>
        <div className="flex items-end gap-3">
          <div>
            <label htmlFor={bankaId} className="mb-1 block text-[13px] font-semibold text-muted">Denenecek banka</label>
            <select id={bankaId} className="field h-10 w-52" value={banka || data?.banka || ''} onChange={(e) => setBanka(e.target.value)}>
              {banks?.map((b) => <option key={b.slug} value={b.slug}>{b.name}</option>)}
            </select>
          </div>
          <button className="btn btn-primary" onClick={() => refetch()} disabled={isFetching}>
            <RefreshCw size={16} className={isFetching ? 'animate-spin motion-reduce:animate-none' : ''} />{isFetching ? 'Deneniyor…' : 'Yeniden dene'}
          </button>
        </div>
      </div>

      {error && <p role="alert" className="page mb-6 p-4 text-down">Test çalışmadı: {(error as Error).message}</p>}
      {!data ? <p className="text-muted">Kaynaklar deneniyor…</p> : (
        <>
          <p className="mb-3 text-[13px] text-muted" aria-live="polite">Son deneme {ago(data.zaman)}</p>
          <div className="mb-6 grid gap-3 md:grid-cols-3">
            <Kart ad="Harem (kur değişim ucu)" d={data.kaynaklar.harem}>
              <div className="flex justify-between gap-3"><dt className="text-muted">Önbellekteki kod</dt><dd className="num">{h!.codes}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-muted">Son başarılı istek</dt><dd>{h!.lastMessage ? ago(h!.lastMessage) : 'yok'}</dd></div>
              {h!.lastErrorAt > 0 && <div className="flex justify-between gap-3"><dt className="text-muted">Son hata</dt><dd>{ago(h!.lastErrorAt)}</dd></div>}
            </Kart>
            <Kart ad="Truncgil (yedek)" d={data.kaynaklar.truncgil} />
            <Kart ad={`${bankaAdi} (doviz.com)`} d={data.kaynaklar.banka} />
          </div>

          <div className="page overflow-x-auto">
            <table className="w-full min-w-[560px]">
              <caption className="sr-only">Ürün başına her kaynaktan gelen alış ve satış fiyatı</caption>
              <thead>
                <tr className="border-b border-line text-[13px] text-muted">
                  <th scope="col" className="px-4 py-3 text-left font-semibold">Ürün</th>
                  <th scope="col" className="px-4 py-3 text-right font-semibold">Harem</th>
                  <th scope="col" className="px-4 py-3 text-right font-semibold">Truncgil</th>
                  <th scope="col" className="px-4 py-3 text-right font-semibold">{bankaAdi}</th>
                </tr>
              </thead>
              <tbody>
                {data.satirlar.map((r) => (
                  <tr key={r.code} className="border-t border-line">
                    <th scope="row" className="px-4 py-3 text-left font-normal">
                      <div className="font-semibold">{r.name}</div>
                      <div className="font-mono text-[12px] text-muted">{r.type === 'fx' ? `${r.code}TRY` : r.code}</div>
                    </th>
                    <Hucre q={r.harem} />
                    <Hucre q={r.truncgil} />
                    <Hucre q={r.banka} />
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-[13px] text-muted">Kalın rakam alış, altındaki satış. "—": banka bu ürünü vermiyor.</p>
        </>
      )}

      <TekKod />
    </div>
  )
}

// Hisse (Yahoo) ve fon (TEFAS) tek kodla denenir; fon cevabı 10 saniyeyi bulabilir.
function TekKod() {
  const [tur, setTur] = useState<'stock' | 'fund'>('stock')
  const [kod, setKod] = useState('')
  const [sonuc, setSonuc] = useState<{ ok: boolean; metin: string; ms: number } | null>(null)
  const [bekliyor, setBekliyor] = useState(false)
  const ids = { tur: useId(), kod: useId() }

  const dene = async (e: FormEvent) => {
    e.preventDefault()
    const k = kod.trim().toUpperCase()
    if (!k) return
    setBekliyor(true)
    const t0 = performance.now()
    try {
      const r = await api<{ code: string; name: string; price: number }>(`/lookup/${tur}/${encodeURIComponent(k)}`)
      setSonuc({ ok: true, metin: `${r.name}: ${price(r.price)}`, ms: Math.round(performance.now() - t0) })
    } catch (err) {
      setSonuc({ ok: false, metin: (err as Error).message, ms: Math.round(performance.now() - t0) })
    } finally { setBekliyor(false) }
  }

  return (
    <section aria-labelledby="tek-kod" className="mt-10">
      <h2 id="tek-kod" className="mb-3 text-[19px] font-bold tracking-tight">Hisse ve fon</h2>
      <form className="page flex flex-wrap items-end gap-3 p-4" onSubmit={dene}>
        <div>
          <label htmlFor={ids.tur} className="mb-1 block text-[13px] font-semibold text-muted">Kaynak</label>
          <select id={ids.tur} className="field h-10 w-48" value={tur} onChange={(e) => setTur(e.target.value as 'stock' | 'fund')}>
            <option value="stock">Hisse (Yahoo)</option>
            <option value="fund">Fon (TEFAS)</option>
          </select>
        </div>
        <div>
          <label htmlFor={ids.kod} className="mb-1 block text-[13px] font-semibold text-muted">Kod</label>
          <input id={ids.kod} className="field h-10 w-40 uppercase" value={kod} maxLength={10} placeholder={tur === 'stock' ? 'THYAO' : 'TTE'}
            onChange={(e) => setKod(e.target.value)} />
        </div>
        <button className="btn" disabled={bekliyor || !kod.trim()}>{bekliyor ? 'Deneniyor…' : 'Dene'}</button>
        {sonuc && (
          <p aria-live="polite" className={`basis-full text-sm ${sonuc.ok ? 'text-up' : 'text-down'}`}>
            {sonuc.metin} <span className="text-muted">({sonuc.ms} ms)</span>
          </p>
        )}
      </form>
    </section>
  )
}
