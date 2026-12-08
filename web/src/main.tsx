import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
// Uygulamanın geri kalanı parola girildikten sonra yüklenir; kilit ekranı yalnızca kendi kodunu bekler.
const Kok = lazy(() => import('./Kok.tsx'))
import { Kasa } from './components/Kilit.tsx'
import './index.css'

const qc = new QueryClient({ defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: true, staleTime: 10_000 } } })

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={qc}>
      <Kasa><Suspense fallback={null}><Kok /></Suspense></Kasa>
    </QueryClientProvider>
  </StrictMode>,
)

// Uygulama olarak yüklenebilsin (PWA). Yalnızca derlenmiş sürümde; geliştirirken önbellek karışmasın.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => {}) })
}
