import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { NavLink, Route, Routes, useLocation } from 'react-router-dom'
import { Eye, EyeOff, Lock, Plus, BookOpen, Home, LineChart, Settings as Cog } from 'lucide-react'
import { api, useApiMutation, useHealth, useSettings, type Asset } from './lib/api.ts'
import Dashboard from './pages/Dashboard.tsx'
import Ledger from './pages/Ledger.tsx'
import Market from './pages/Market.tsx'
import SettingsPage from './pages/Settings.tsx'
import NotFound from './pages/NotFound.tsx'
import KaynakTesti from './pages/KaynakTesti.tsx'
import AddSheet from './components/AddSheet.tsx'
import { gizliAyarla, LiveDot, Mark } from './components/ui.tsx'
import { kilitle } from './components/Kilit.tsx'
import { adAyarla, useAd } from './lib/ad.ts'

const NAV = [
  { to: '/', label: 'Özet', icon: Home, title: 'Özet' },
  { to: '/defter', label: 'Defter', icon: BookOpen, title: 'Defter' },
  { to: '/piyasa', label: 'Piyasa', icon: LineChart, title: 'Piyasa' },
  { to: '/ayarlar', label: 'Ayarlar', icon: Cog, title: 'Ayarlar' },
]

// Her sayfa "Ekle" çekmecesini açabilir; varlık verilirse o varlığa parti eklenir.
type Opener = (preset?: Asset, kind?: 'buy' | 'gift' | 'sell') => void
const AddContext = createContext<Opener>(() => {})
export const useAdd = () => useContext(AddContext)

export default function App() {
  const [adding, setAdding] = useState<{ preset?: Asset; kind?: 'buy' | 'gift' | 'sell' } | null>(null)
  const { data: settings } = useSettings()
  const { data: health } = useHealth()
  const { pathname } = useLocation()
  const open = useCallback<Opener>((preset, kind) => setAdding({ preset, kind }), [])
  const privacy = settings?.privacy === '1'
  const ad = useAd()
  useEffect(() => { if (settings) adAyarla(settings.app_name) }, [settings])
  const toggle = useApiMutation((on: boolean) => api('/settings', { method: 'PUT', body: { privacy: on ? '1' : '0' } }), [['settings']])

  useEffect(() => {
    document.documentElement.classList.toggle('dark', settings?.theme === 'dark')
    document.body.classList.toggle('privacy', privacy)
    gizliAyarla(privacy)
  }, [settings?.theme, privacy])

  useEffect(() => {
    const page = NAV.find((n) => n.to === pathname)?.title ?? (pathname === '/kaynaklar' ? 'Fiyat kaynakları' : 'Sayfa bulunamadı')
    document.title = `${page} · ${ad}`
  }, [pathname, ad])

  // N ya da Ctrl+K: yeni kayıt. Yazı alanındayken N çalışmaz.
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement).tagName)
      if (((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') || (!typing && !e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'n')) {
        e.preventDefault()
        setAdding((cur) => cur ?? {})
      }
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [])

  return (
    <AddContext.Provider value={open}>
      <a href="#icerik" className="skip">İçeriğe geç</a>
      <header className="sticky top-0 z-30 border-b border-line bg-[color-mix(in_srgb,var(--ground)_88%,transparent)] backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-[1200px] sm:h-16 items-center gap-6 px-4 sm:px-6">
          <NavLink to="/" className="brand flex min-w-0 items-center gap-2.5 text-[19px] font-extrabold tracking-[-0.03em]" aria-label={`${ad}, özet`}>
            <Mark className="shrink-0 text-accent" /><span className="truncate">{ad}</span>
          </NavLink>
          <nav aria-label="Ana gezinme" className="hidden items-center gap-4 md:flex">
            {NAV.map(({ to, label }) => <NavLink key={to} to={to} end={to === '/'} className="nav-link" viewTransition>{label}</NavLink>)}
          </nav>
          <div className="ml-auto flex items-center gap-2 sm:gap-3">
            {health && <span className="hidden sm:inline-flex"><LiveDot connected={health.harem.connected} at={health.harem.lastMessage} /></span>}
            <button className="btn btn-ghost size-10 px-0" aria-pressed={privacy} aria-label={privacy ? 'Tutarları göster' : 'Tutarları gizle'}
              title={privacy ? 'Tutarları göster' : 'Tutarları gizle'} onClick={() => toggle.mutate(!privacy)}>
              {privacy ? <EyeOff size={19} /> : <Eye size={19} />}
            </button>
            <button className="btn btn-ghost size-10 px-0" aria-label="Kilitle" title="Kilitle" onClick={kilitle}><Lock size={18} /></button>
            <button className="btn btn-primary hidden sm:inline-flex" onClick={() => open()}>
              <Plus size={17} className="i-plus" />Ekle<kbd className="ml-1 rounded border border-current/30 px-1 text-[11px] font-semibold opacity-75">N</kbd>
            </button>
          </div>
        </div>
      </header>

      <main id="icerik" tabIndex={-1} className="mx-auto w-full max-w-[1200px] px-4 pb-28 pt-4 outline-none sm:px-6 md:pb-16 md:pt-10">
        <div key={pathname} className="enter">
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/defter" element={<Ledger />} />
            <Route path="/piyasa" element={<Market />} />
            <Route path="/ayarlar" element={<SettingsPage />} />
            <Route path="/kaynaklar" element={<KaynakTesti />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </div>
      </main>

      {/* Telefon: alt sekmeler, ortada Ekle */}
      <nav aria-label="Alt gezinme" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:hidden">
        {NAV.slice(0, 2).map((n) => <TabLink key={n.to} {...n} />)}
        <button onClick={() => open()} className="grid place-items-center" aria-label="Yeni kayıt ekle">
          <span className="grid size-12 -translate-y-3 place-items-center rounded-full bg-accent text-on-accent ring-4 ring-ground"><Plus size={22} /></span>
        </button>
        {NAV.slice(2).map((n) => <TabLink key={n.to} {...n} />)}
      </nav>

      {adding && <AddSheet preset={adding.preset} kind={adding.kind} onClose={() => setAdding(null)} />}
    </AddContext.Provider>
  )
}

function TabLink({ to, label, icon: Icon }: (typeof NAV)[number]) {
  return (
    <NavLink to={to} end={to === '/'} viewTransition
      className={({ isActive }) => `flex min-h-14 flex-col items-center justify-center gap-0.5 text-[12px] font-semibold ${isActive ? 'text-accent' : 'text-muted'}`}>
      <Icon size={20} />{label}
    </NavLink>
  )
}

