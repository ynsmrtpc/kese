import { useEffect, useId, useMemo, useState, type ReactNode } from 'react'
import { api, useApiMutation, useBanks, useCatalog, useSettings, type Asset } from '../lib/api.ts'
import { heldFor, longDate, monthsAgo, parseAmount, pct, price, signed, tl, today, tone, TYPE_LABEL } from '../lib/format.ts'
import { Sheet } from './ui.tsx'

type Type = Asset['type']
type Kind = 'buy' | 'gift' | 'sell'
const TYPES: Type[] = ['gold', 'fx', 'stock', 'fund', 'cash']
const FX_NAMES: Record<string, string> = { USD: 'Dolar', EUR: 'Euro', GBP: 'Sterlin', CHF: 'İsviçre frangı' }
// Altında gramla ölçülenler; geri kalanı adetle
const GRAM = new Set(['ALTIN', 'AYAR22', 'AYAR14', 'GUMUSTRY', 'PLATIN'])
const SHORT_GOLD: Record<string, string> = {
  ALTIN: 'Gram altın', AYAR22: '22 ayar', AYAR14: '14 ayar', CEYREK_YENI: 'Çeyrek', YARIM_YENI: 'Yarım',
  TEK_YENI: 'Tam', ATA_YENI: 'Ata', GUMUSTRY: 'Gümüş', PLATIN: 'Platin',
}
const ORIGINS = ['Düğün takısı', 'Doğum', 'Miras', 'Hediye']
const WHEN = [
  { label: 'Bugün', date: () => today() },
  { label: '1 ay önce', date: () => monthsAgo(1) },
  { label: '6 ay önce', date: () => monthsAgo(6) },
  { label: '1 yıl önce', date: () => monthsAgo(12) },
]

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  const id = useId()
  return (
    <section aria-labelledby={id} className="border-b border-line pb-5 pt-1 last:border-0 sm:pb-6 [&+&]:pt-5 sm:[&+&]:pt-6">
      <h3 id={id} className="mb-3 flex items-baseline gap-2.5 text-[17px] font-bold tracking-tight">
        <span className="num text-sm font-semibold text-muted">{n}</span>{title}
      </h3>
      {children}
    </section>
  )
}

export default function AddSheet({ onClose, preset, kind: initialKind }: { onClose: () => void; preset?: Asset; kind?: Kind }) {
  const { data: catalog } = useCatalog()
  const { data: banks } = useBanks()
  const { data: settings } = useSettings()
  const [type, setType] = useState<Type>(preset?.type ?? 'gold')
  const [code, setCode] = useState(preset?.code ?? 'ALTIN')
  const [kind, setKind] = useState<Kind>(initialKind ?? 'buy')
  const [qtyText, setQtyText] = useState('')
  const [priceMode, setPriceMode] = useState<'unit' | 'total'>('unit')
  const [priceText, setPriceText] = useState('')
  const [date, setDate] = useState(today())
  const [origin, setOrigin] = useState('')
  const [source, setSource] = useState(preset?.price_source ?? '')
  const [quote, setQuote] = useState<{ name: string; price: number } | null>(null)
  const [looking, setLooking] = useState(false)
  const [err, setErr] = useState('')
  const ids = { qty: useId(), price: useId(), date: useId(), code: useId(), source: useId(), note: useId() }

  const priced = type === 'stock' || type === 'fund'
  const effSource = preset?.price_source ?? (type === 'stock' ? 'yahoo' : type === 'fund' ? 'tefas' : type === 'cash' ? 'harem' : source || settings?.default_source || 'harem')
  const bankOk = type === 'fx' || (catalog?.bankGold.includes(code) ?? false)
  const sourceValue = effSource.startsWith('bank:') && !bankOk ? 'harem' : effSource
  const bank = sourceValue.startsWith('bank:') ? banks?.find((b) => b.slug === sourceValue.slice(5)) : undefined
  const unitWord = type === 'cash' ? '₺' : type === 'fx' ? code : type === 'gold' ? (GRAM.has(code) ? 'gram' : 'adet') : 'adet'

  const pickType = (t: Type) => {
    setType(t); setQuote(null); setErr('')
    setCode(t === 'gold' ? 'ALTIN' : t === 'fx' ? 'USD' : t === 'cash' ? 'TRY' : '')
  }

  // Güncel fiyat: önizleme ve "güncel fiyatı kullan" için. Hisse/fon kodunu da doğrular.
  useEffect(() => {
    setQuote(null)
    const c = code.trim().toUpperCase()
    if (!c || type === 'cash') return
    setLooking(true)
    const h = setTimeout(async () => {
      try {
        if (priced) setQuote(await api(`/lookup/${type}/${c}`))
        else {
          const r = await api<Record<string, { quote: { bid: number } | null }>>(`/prices?type=${type}&source=${encodeURIComponent(sourceValue)}&codes=${c}`)
          const q = r[c]?.quote
          if (q) setQuote({ name: '', price: q.bid })
        }
      } catch { /* fiyat önerisi isteğe bağlı */ } finally { setLooking(false) }
    }, priced ? 450 : 0)
    return () => { clearTimeout(h); setLooking(false) }
  }, [type, code, sourceValue, priced])

  const qty = parseAmount(qtyText)
  const entered = parseAmount(priceText)
  const unit = type === 'cash' ? 1 : priceMode === 'total' && qty > 0 ? entered / qty : entered
  const needsPrice = kind !== 'gift' && type !== 'cash'
  const valid = qty > 0 && (!needsPrice || unit > 0) && (preset || type === 'cash' || (priced ? !!quote : code.trim() !== ''))

  const preview = useMemo(() => {
    if (!(qty > 0)) return null
    const now = type === 'cash' ? 1 : quote?.price
    if (now == null) return null
    const value = qty * now
    if (kind === 'gift') return { value, gift: true as const }
    if (!(unit > 0)) return { value }
    const paid = qty * unit
    // Satışta kâr ortalama maliyete göre hesaplanır; onu defter gösterir, burada yalnızca tutar.
    if (kind === 'sell') return { value, paid }
    return { value, paid, diff: value - paid, diffPct: ((value - paid) / paid) * 100 }
  }, [qty, unit, quote, kind, type])

  const save = useApiMutation(async () => {
    let assetId = preset?.id
    if (!assetId) {
      const goldName = catalog?.gold.find(([c]) => c === code)?.[1]
      const name = type === 'cash' ? 'Nakit TL' : priced ? quote?.name ?? code : type === 'fx' ? FX_NAMES[code] ?? code : goldName ?? code
      const r = await api<{ id: number }>('/assets', {
        method: 'POST',
        body: { type, code, name, price_source: sourceValue, account_label: bank?.name ?? '' },
      })
      assetId = r.id
    }
    await api('/transactions', {
      method: 'POST',
      body: { asset_id: assetId, side: kind, quantity: qty, unit_price_try: kind === 'gift' ? 0 : unit, date, note: kind === 'gift' ? origin : '' },
    })
  })

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!valid) return
    setErr('')
    save.mutate(undefined, { onSuccess: onClose, onError: (x) => setErr((x as Error).message) })
  }

  const assetLabel = preset ? preset.name : type === 'gold' ? SHORT_GOLD[code] ?? code : type === 'fx' ? FX_NAMES[code] ?? code : type === 'cash' ? 'Nakit' : code || TYPE_LABEL[type]
  const kinds: { k: Kind; label: string }[] = [
    { k: 'buy', label: type === 'cash' ? 'Para koydum' : 'Satın aldım' },
    { k: 'gift', label: 'Hediye, miras' },
    ...(preset ? [{ k: 'sell' as const, label: type === 'cash' ? 'Çektim' : 'Sattım' }] : []),
  ]

  return (
    <Sheet
      title={preset ? `${preset.name}: yeni parti` : 'Deftere ekle'}
      sub={preset ? 'Alış, hediye ya da satış ekle' : 'Üç soruda kaydet'}
      onClose={onClose}
      footer={
        <div className="flex items-center justify-between gap-3">
          <span className="hidden text-[13px] text-muted sm:inline">{!valid && qty > 0 && needsPrice && !(unit > 0) ? 'Fiyatı gir ya da “Hediye, miras” seç.' : ' '}</span>
          <div className="flex grow gap-2 sm:grow-0">
            <button type="button" className="btn" onClick={onClose}>Vazgeç</button>
            <button form="add-form" className="btn btn-primary grow sm:grow-0" disabled={!valid || save.isPending}>{save.isPending ? 'Kaydediliyor…' : 'Kaydet'}</button>
          </div>
        </div>
      }
    >
      <form id="add-form" onSubmit={submit} noValidate>
        {!preset && (
          <Step n={1} title="Ne ekliyorsun?">
            <div role="radiogroup" aria-label="Varlık türü" className="seg grid-cols-5">
              {TYPES.map((t) => <button type="button" role="radio" key={t} aria-checked={type === t} onClick={() => pickType(t)}>{TYPE_LABEL[t]}</button>)}
            </div>

            {type === 'gold' && (
              <div role="radiogroup" aria-label="Altın türü" className="chip-row mt-3">
                {(catalog?.gold ?? []).map(([c]) => <button type="button" role="radio" aria-checked={code === c} key={c} className="chip" onClick={() => setCode(c)}>{SHORT_GOLD[c] ?? c}</button>)}
              </div>
            )}
            {type === 'fx' && (
              <div role="radiogroup" aria-label="Döviz" className="chip-row mt-3">
                {(catalog?.fx ?? []).map(([c]) => <button type="button" role="radio" aria-checked={code === c} key={c} className="chip" onClick={() => setCode(c)}>{FX_NAMES[c] ?? c}</button>)}
              </div>
            )}
            {priced && (
              <div className="mt-3">
                <label className="label" htmlFor={ids.code}>{type === 'stock' ? 'Hisse kodu (BIST)' : 'Fon kodu (TEFAS)'}</label>
                <input id={ids.code} className="field uppercase" placeholder={type === 'stock' ? 'THYAO' : 'TTE'} value={code} autoComplete="off" spellCheck={false}
                  onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} autoFocus />
                {code && <p className={`hint ${quote ? 'text-up' : ''}`} aria-live="polite">{quote ? `${quote.name} · ₺${price(quote.price)}` : looking ? 'Aranıyor…' : 'Bulunamadı. Kodu kontrol et.'}</p>}
              </div>
            )}
            {(type === 'gold' || type === 'fx') && (
              <div className="mt-4">
                <label className="label" htmlFor={ids.source}>Nerede duruyor?</label>
                <select id={ids.source} className="field" value={sourceValue} onChange={(e) => setSource(e.target.value)}>
                  <option value="harem">Elimde (serbest piyasa, Harem fiyatı)</option>
                  {bankOk && banks?.map((b) => <option key={b.slug} value={`bank:${b.slug}`}>{b.name} hesabımda</option>)}
                </select>
                <p className="hint hidden sm:block">Bankadaki altın ve döviz, o bankanın alış fiyatıyla değerlenir.</p>
              </div>
            )}
          </Step>
        )}

        <Step n={preset ? 1 : 2} title="Nasıl edindin?">
          <div role="radiogroup" aria-label="Kayıt türü" className="seg" style={{ gridTemplateColumns: `repeat(${kinds.length}, 1fr)` }}>
            {kinds.map(({ k, label }) => <button type="button" role="radio" key={k} aria-checked={kind === k} onClick={() => setKind(k)}>{label}</button>)}
          </div>
          {kind === 'gift' && (
            <div className="mt-3">
              <p className="mb-2 text-sm text-muted">Fiyat girmene gerek yok; bunun için para ödemedin. Değeri görünür ama kâr/zarara katılmaz.</p>
              <div role="radiogroup" aria-label="Nereden geldi" className="chip-row">
                {ORIGINS.map((o) => <button type="button" role="radio" aria-checked={origin === o} key={o} className="chip" onClick={() => setOrigin(origin === o ? '' : o)}>{o}</button>)}
              </div>
              <label className="sr-only" htmlFor={ids.note}>Not</label>
              <input id={ids.note} className="field mt-2" placeholder="Not (isteğe bağlı): annemden, nişanda…" maxLength={120} value={ORIGINS.includes(origin) ? '' : origin} onChange={(e) => setOrigin(e.target.value)} />
            </div>
          )}
        </Step>

        <Step n={preset ? 2 : 3} title="Ne kadar, ne zaman?">
          <label className="label" htmlFor={ids.qty}>Miktar ({unitWord})</label>
          <div className="relative">
            <input id={ids.qty} className="field field-lg num pr-20" inputMode="decimal" placeholder="0" value={qtyText} autoComplete="off"
              onChange={(e) => setQtyText(e.target.value)} autoFocus={!!preset || !priced} />
            <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm font-semibold text-muted">{unitWord}</span>
          </div>

          <div className="mt-4">
            <label className="label" htmlFor={ids.date}>{kind === 'gift' ? 'Ne zaman geldi?' : kind === 'sell' ? 'Satış tarihi' : 'Alış tarihi'}</label>
            <div className="flex flex-wrap items-center gap-2">
              {WHEN.map((w) => <button type="button" key={w.label} className="chip" aria-pressed={date === w.date()} onClick={() => setDate(w.date())}>{w.label}</button>)}
              <input id={ids.date} type="date" className="field h-9 w-auto grow rounded-full px-3 text-sm" value={date} max={today()} onChange={(e) => e.target.value && setDate(e.target.value)} />
            </div>
          </div>

          {needsPrice && (
            <div className="mt-4">
              <div className="mb-1.5 flex items-end justify-between gap-3">
                <label className="label mb-0" htmlFor={ids.price}>{priceMode === 'unit' ? `${kind === 'sell' ? 'Satış' : 'Alış'} fiyatı (1 ${unitWord === 'adet' ? 'adet' : unitWord})` : `Toplam ${kind === 'sell' ? 'aldığın' : 'ödediğin'} tutar`}</label>
                <div role="radiogroup" aria-label="Fiyat nasıl girilecek" className="seg grid-cols-2 p-0.5 text-xs">
                  <button type="button" role="radio" aria-checked={priceMode === 'unit'} className="!min-h-8 !text-[13px]" onClick={() => setPriceMode('unit')}>Birim</button>
                  <button type="button" role="radio" aria-checked={priceMode === 'total'} className="!min-h-8 !text-[13px]" onClick={() => setPriceMode('total')}>Toplam</button>
                </div>
              </div>
              <div className="relative">
                <input id={ids.price} className="field num pr-10" inputMode="decimal" placeholder={quote && priceMode === 'unit' ? price(quote.price) : '0'} value={priceText} autoComplete="off" onChange={(e) => setPriceText(e.target.value)} />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm font-semibold text-muted">₺</span>
              </div>
              {quote && date === today() && priceMode === 'unit' && (
                <button type="button" className="mt-1.5 text-[13px] font-semibold text-accent underline underline-offset-2" onClick={() => setPriceText(price(quote.price))}>
                  Bugünkü fiyatı yaz (₺{price(quote.price)})
                </button>
              )}
              {date !== today() && <p className="hint">{longDate(date)} tarihinde ödediğin fiyatı yaz; kâr/zarar bugünkü fiyata göre hesaplanır.</p>}
            </div>
          )}

          <Preview preview={preview} kind={kind} date={date} looking={looking && !quote} />
        </Step>
        {err && <p role="alert" className="mt-2 text-sm font-semibold text-down">{err}</p>}
      </form>
      <p className="sr-only" aria-live="polite">{assetLabel}</p>
    </Sheet>
  )
}

function Preview({ preview, kind, date, looking }: {
  preview: { value: number; gift?: true; paid?: number; diff?: number; diffPct?: number } | null; kind: Kind; date: string; looking: boolean
}) {
  if (!preview) return looking ? <p className="mt-5 text-sm text-muted">Güncel fiyat alınıyor…</p> : null
  return (
    <div className={`mt-5 rounded-[var(--r-ctl)] border p-4 ${preview.gift ? 'border-gold/40 bg-gold-soft' : 'border-line bg-ground'}`} aria-live="polite">
      <div className="text-[13px] font-semibold text-muted">{kind === 'sell' ? 'Bugünkü fiyatla değeri' : 'Bugünkü değeri'}</div>
      <div className="mt-0.5 flex flex-wrap items-baseline justify-between gap-x-4">
        <span className="sensitive num text-2xl font-bold tracking-tight">{tl(preview.value)}</span>
        {preview.gift ? (
          <span className="text-sm font-semibold text-gold">Maliyetsiz · kâr/zarara katılmaz</span>
        ) : preview.diff != null ? (
          <span className={`sensitive num text-sm font-bold ${tone(preview.diff)}`}>{signed(preview.diff)} ({pct(preview.diffPct)})</span>
        ) : null}
      </div>
      {preview.paid != null && (
        <div className="mt-1 text-[13px] text-muted">
          {kind === 'sell' ? 'Satış tutarı' : 'Ödediğin'} <span className="sensitive num">{tl(preview.paid)}</span>
          {kind === 'buy' && date !== today() && <> · {heldFor(date)} elinde</>}
        </div>
      )}
    </div>
  )
}
