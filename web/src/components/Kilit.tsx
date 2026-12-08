import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Delete, RotateCw } from 'lucide-react'
import { Mark } from './ui.tsx'
import { adAyarla, useAd } from '../lib/ad.ts'

/*
 * Kasa kapısı: parola girilene kadar uygulama hiç çizilmez, hiçbir veri ucu çağrılmaz.
 * Sunucu 401 "kilitli" dönerse (oturum süresi doldu) önbellek silinir ve kapı yeniden kapanır.
 */
interface Durum { kurulu: boolean; acik: boolean; kilitDk: number; bekle: number; ad?: string }
const UZUNLUK = 6
const KILIT_OLAYI = 'kese:kilit'

export async function kilitle() {
  await fetch('/api/kasa/kilitle', { method: 'POST' }).catch(() => {})
  window.dispatchEvent(new Event(KILIT_OLAYI))
}
export const kilitlendi = () => window.dispatchEvent(new Event(KILIT_OLAYI))

export function Kasa({ children }: { children: ReactNode }) {
  const qc = useQueryClient()
  const [durum, setDurum] = useState<Durum | null>(null)
  const [ulasilamadi, setUlasilamadi] = useState(false)
  const ad = useAd()
  useEffect(() => { if (!durum?.acik) document.title = ad }, [ad, durum?.acik])

  const yukle = useCallback(() => {
    setUlasilamadi(false)
    fetch('/api/kasa').then((r) => r.json()).then((d: Durum) => { adAyarla(d.ad); setDurum(d) }).catch(() => setUlasilamadi(true))
  }, [])
  useEffect(yukle, [yukle])

  useEffect(() => {
    const h = () => { qc.clear(); setDurum((d) => (d ? { ...d, acik: false } : d)) }
    window.addEventListener(KILIT_OLAYI, h)
    return () => window.removeEventListener(KILIT_OLAYI, h)
  }, [qc])

  if (ulasilamadi) return (
    <Kapi baslik={`${ad} açılmıyor`} alt="Bilgisayardaki sunucu kapalı olabilir. Açıp tekrar dene.">
      <button className="btn btn-primary mt-8" onClick={yukle}><RotateCw size={16} />Tekrar dene</button>
    </Kapi>
  )
  // Durum gelene kadar kapının çerçevesi görünür; ilk boyama beklemez.
  if (!durum) return <Kapi baslik={`${ad} kilitli`} alt="Açılıyor…"><Not /></Kapi>
  if (!durum.kurulu) return (
    <Kapi baslik="Parola tanımlı değil" alt="Proje klasöründeki .env dosyasına 6 haneli parolanı yaz, sunucuyu yeniden başlat.">
      <code className="mt-6 rounded-[var(--r-ctl)] border border-line bg-surface px-4 py-3 text-[15px] font-semibold">KESE_PIN=······</code>
    </Kapi>
  )
  if (!durum.acik) return <Kilit bekle={durum.bekle} onAcildi={() => setDurum({ ...durum, acik: true, bekle: 0 })} />
  return <><Bosta dk={durum.kilitDk} />{children}</>
}

/** Ekrana dokunulmadan `dk` dakika geçerse ya da sekme uzun süre arkada kalırsa kilitler. */
function Bosta({ dk }: { dk: number }) {
  useEffect(() => {
    let son = Date.now()
    const dokun = () => { son = Date.now() }
    const kontrol = () => { if (Date.now() - son > dk * 60_000) kilitle() }
    const olaylar = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const
    olaylar.forEach((o) => window.addEventListener(o, dokun, { passive: true }))
    document.addEventListener('visibilitychange', kontrol)
    const t = setInterval(kontrol, 10_000)
    return () => {
      olaylar.forEach((o) => window.removeEventListener(o, dokun))
      document.removeEventListener('visibilitychange', kontrol)
      clearInterval(t)
    }
  }, [dk])
  return null
}

const Not = () => <p className="mt-8 text-[13px] text-muted">Verilerin bu parolayla şifreli. Parola girilmeden hiçbir şey çözülmez.</p>

function Kapi({ baslik, alt, children }: { baslik: string; alt: string; children?: ReactNode }) {
  return (
    <main className="grid min-h-dvh place-items-center px-6 py-10">
      <div className="flex w-full max-w-[340px] flex-col items-center text-center">
        <span className="grid size-14 place-items-center rounded-2xl bg-accent text-on-accent"><Mark size={28} /></span>
        <h1 className="mt-6 text-[26px] font-bold tracking-[-0.025em]">{baslik}</h1>
        <p className="mt-2 text-muted">{alt}</p>
        {children}
      </div>
    </main>
  )
}

function Kilit({ bekle: ilkBekle, onAcildi }: { bekle: number; onAcildi: () => void }) {
  const [pin, setPin] = useState('')
  const [hata, setHata] = useState('')
  const [bekle, setBekle] = useState(ilkBekle)
  const [gonderiliyor, setGonderiliyor] = useState(false)
  const [salla, setSalla] = useState(0)
  const pinRef = useRef(pin)
  const ad = useAd()
  pinRef.current = pin

  // Bekleme süresi geri sayar.
  useEffect(() => {
    if (!bekle) return
    const t = setInterval(() => setBekle((b) => Math.max(0, b - 1)), 1000)
    return () => clearInterval(t)
  }, [bekle > 0]) // eslint-disable-line react-hooks/exhaustive-deps

  const gonder = useCallback(async (deger: string) => {
    setGonderiliyor(true)
    try {
      const r = await fetch('/api/kasa/ac', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin: deger }) })
      const d = await r.json().catch(() => ({}))
      if (r.ok) return onAcildi()
      setHata(d.error ?? 'Kasa açılamadı.')
      if (d.bekle) setBekle(d.bekle)
      setSalla((s) => s + 1)
      setPin('')
    } catch {
      setHata('Sunucuya ulaşılamadı.')
      setPin('')
    } finally { setGonderiliyor(false) }
  }, [onAcildi])

  const bas = useCallback((h: string) => {
    if (gonderiliyor || bekle) return
    const cur = pinRef.current
    if (h === 'sil') return setPin(cur.slice(0, -1))
    if (cur.length >= UZUNLUK) return
    const yeni = cur + h
    setPin(yeni)
    if (cur.length === 0) setHata('')
    if (yeni.length === UZUNLUK) gonder(yeni)
  }, [gonderiliyor, bekle, gonder])

  // Masaüstünde klavyeden de girilir.
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      if (/^\d$/.test(e.key)) { e.preventDefault(); bas(e.key) }
      else if (e.key === 'Backspace') { e.preventDefault(); bas('sil') }
      else if (e.key === 'Escape') setPin('')
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [bas])

  const kilitli = gonderiliyor || bekle > 0
  return (
    <Kapi baslik={`${ad} kilitli`} alt={bekle ? `Çok fazla hatalı deneme. ${bekle} saniye sonra tekrar deneyebilirsin.` : '6 haneli parolanı gir.'}>
      <div key={salla} className={`pin-noktalar mt-8 flex gap-3.5 ${salla ? 'salla' : ''}`} role="img" aria-label={`${pin.length} / ${UZUNLUK} hane girildi`}>
        {Array.from({ length: UZUNLUK }, (_, i) => (
          <span key={i} className="pin-nokta" data-dolu={i < pin.length} data-bekliyor={gonderiliyor} />
        ))}
      </div>
      <p role="alert" className="mt-4 min-h-[1.5em] text-[15px] font-semibold text-down">{hata}</p>

      <div className="mt-4 grid w-full grid-cols-3 gap-3" aria-label="Rakam tuşları">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((r) => (
          <button key={r} className="tus" onClick={() => bas(r)} disabled={kilitli}>{r}</button>
        ))}
        <span />
        <button className="tus" onClick={() => bas('0')} disabled={kilitli}>0</button>
        <button className="tus tus-sil" onClick={() => bas('sil')} disabled={kilitli || !pin} aria-label="Son rakamı sil"><Delete size={24} /></button>
      </div>
      <Not />
    </Kapi>
  )
}
