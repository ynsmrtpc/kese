import { useEffect, useId, useRef, useSyncExternalStore, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { ago, tone } from '../lib/format.ts'

// Sağdan (telefonda alttan) açılan çekmece. Odak içeride tutulur, Esc kapatır, kapanınca odak
// açan düğmeye döner.
export function Sheet({ title, sub, onClose, children, footer }: {
  title: string; sub?: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode
}) {
  const id = useId()
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    const first = box.current?.querySelector<HTMLElement>('[autofocus], input, select, button:not([data-close])')
    first?.focus()
    const h = (e: KeyboardEvent) => {
      // Üst üste iki çekmece açıkken yalnızca en üstteki tuşlara cevap verir.
      const dialogs = document.querySelectorAll('[role="dialog"]')
      if (dialogs[dialogs.length - 1] !== box.current) return
      if (e.key === 'Escape') onClose()
      if (e.key !== 'Tab' || !box.current) return
      const items = [...box.current.querySelectorAll<HTMLElement>('button, input, select, textarea, a[href], [tabindex]:not([tabindex="-1"])')].filter((el) => !el.hasAttribute('disabled'))
      if (!items.length) return
      const [a, z] = [items[0], items[items.length - 1]]
      if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus() }
      else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus() }
    }
    window.addEventListener('keydown', h)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { window.removeEventListener('keydown', h); document.body.style.overflow = overflow; opener?.focus?.() }
  }, [onClose])
  // body'ye taşınır: sayfa girişindeki transform, fixed konumu sayfanın içine hapsetmesin.
  return createPortal(
    <div className="scrim fixed inset-0 z-40 flex items-end justify-end bg-[color-mix(in_srgb,var(--ink)_38%,transparent)] sm:items-stretch"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={box} role="dialog" aria-modal="true" aria-labelledby={id}
        className="sheet flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-[var(--r-page)] border border-line bg-surface sm:max-h-none sm:max-w-[480px] sm:rounded-none sm:border-y-0 sm:border-r-0">
        <header className="flex items-start justify-between gap-4 border-b border-line px-4 pb-3 pt-4 sm:px-6 sm:pb-4 sm:pt-5">
          <div>
            <h2 id={id} className="text-xl font-bold tracking-tight">{title}</h2>
            {sub && <div className="mt-0.5 text-sm text-muted">{sub}</div>}
          </div>
          <button data-close className="btn btn-ghost -mr-2 size-10 px-0" onClick={onClose} aria-label="Kapat"><X size={19} /></button>
        </header>
        <div className="grow overflow-y-auto overscroll-contain px-4 py-4 sm:px-6 sm:py-5"
          onFocus={(e) => { if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) e.target.scrollIntoView({ block: 'nearest' }) }}>{children}</div>
        {footer && <footer className="border-t border-line px-4 py-3 pb-[max(.75rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-4">{footer}</footer>}
      </div>
    </div>,
    document.body,
  )
}

// Sayaç: önceki değerle aynı konumdaki rakamlar durur, değişenler dikey kayar.
// Ekran okuyucu yalnızca son metni okur.
export function Ticker({ text, className = '' }: { text: string; className?: string }) {
  const g = useGizli()
  if (g) return <span className={`tick-wrap num text-muted ${className}`}>{GIZLI}</span>
  return (
    <span className={`tick-wrap num ${className}`}>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true" className="inline-flex">
        {[...text].map((ch, i) =>
          /\d/.test(ch) ? (
            <span key={`${text.length}-${i}`} className="tick">
              <span className="tick-w">{ch}</span>
              <span className="tick-col" style={{ transform: `translateY(-${Number(ch)}em)` }}>
                {'0123456789'.split('').map((d) => <span key={d}>{d}</span>)}
              </span>
            </span>
          ) : <span key={`${text.length}-${i}`}>{ch}</span>,
        )}
      </span>
    </span>
  )
}

// "Tutarları gizle": rakamlar yerine *** yazılır; hizalama bozulmasın diye metnin kendisi değişir.
// Bileşen dışındaki .sensitive alanları CSS ile gizlenir (index.css).
let gizli = false
const gizliDinleyen = new Set<() => void>()
export function gizliAyarla(v: boolean) { if (gizli !== v) { gizli = v; gizliDinleyen.forEach((f) => f()) } }
export const useGizli = () => useSyncExternalStore((f) => { gizliDinleyen.add(f); return () => gizliDinleyen.delete(f) }, () => gizli)
export const GIZLI = '***'

export function Money({ children, className = '' }: { children: ReactNode; className?: string }) {
  const g = useGizli()
  return <span className={`num ${g ? 'text-muted' : ''} ${className}`}>{g ? GIZLI : children}</span>
}

export function Delta({ value, children, className = '' }: { value: number | null; children: ReactNode; className?: string }) {
  const g = useGizli()
  return <span className={`num ${g ? 'text-muted' : tone(value)} ${className}`}>{g ? GIZLI : children}</span>
}

export function LiveDot({ connected, at }: { connected: boolean; at?: number | null }) {
  return (
    <span className="inline-flex items-center gap-2 text-[13px] font-semibold text-muted" title={at ? `Son fiyat ${ago(at)}` : undefined}>
      <span className="live-dot" data-off={!connected} aria-hidden="true" />
      {connected ? 'Harem canlı' : 'Yedek kaynak'}
    </span>
  )
}

export function SourceName({ source, bank }: { source: string; bank?: string }) {
  const name = source === 'harem' ? 'Harem' : source === 'yahoo' ? 'Borsa İstanbul' : source === 'tefas' ? 'TEFAS' : bank ?? source.slice(5)
  return <>{name}</>
}

export const Stale = ({ at, stale }: { at: number | null; stale: boolean }) =>
  stale ? (
    <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-gold">
      <span className="inline-block size-1.5 rounded-full bg-gold" aria-hidden="true" />{ago(at)}
    </span>
  ) : null

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="page grid place-items-center px-6 py-16 text-center">
      <h2 className="title-l max-w-md">{title}</h2>
      {children && <p className="mt-3 max-w-md text-muted">{children}</p>}
      {action && <div className="mt-6">{action}</div>}
    </div>
  )
}

// Kese ağzı: büzgülü bir kese, iki çizgi
export function Mark({ size = 22, className = '' }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M8 4.5h8l-2 3.2c3.3 1.4 5.5 4.6 5.5 8.1 0 2.9-2.4 4.7-7.5 4.7s-7.5-1.8-7.5-4.7c0-3.5 2.2-6.7 5.5-8.1Z" />
      <path d="M9.5 7.7h5" />
    </svg>
  )
}
