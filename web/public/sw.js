// Kese servis çalışanı: yalnızca uygulama kabuğunu (HTML, JS, CSS, font, ikon) önbelleğe alır.
// /api yanıtları ASLA önbelleğe girmez: şifresi çözülmüş veri cihazda iz bırakmasın.
const KABUK = 'kese-kabuk-v1'

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(KABUK).then((c) => c.addAll(['/', '/manifest.webmanifest', '/icons/kese-192.png'])).then(() => self.skipWaiting()))
})

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== KABUK).map((k) => caches.delete(k)))).then(() => self.clients.claim()))
})

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api')) return

  // Sayfa: önce ağ (her zaman güncel), ağ yoksa son kabuk.
  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request).then((r) => {
      const kopya = r.clone()
      caches.open(KABUK).then((c) => c.put('/', kopya))
      return r
    }).catch(() => caches.match('/')))
    return
  }

  // Derlenmiş dosyalar adlarında özet taşır: önce önbellek.
  if (/^\/(assets|fonts|icons)\//.test(url.pathname)) {
    e.respondWith(caches.match(e.request).then((h) => h ?? fetch(e.request).then((r) => {
      if (r.ok) { const kopya = r.clone(); caches.open(KABUK).then((c) => c.put(e.request, kopya)) }
      return r
    })))
  }
})
