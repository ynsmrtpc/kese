import { io } from 'socket.io-client'
import type { Quote } from '../types.ts'

// Harem her mesajda yalnızca değişen kodları gönderir; bellekte birleştiriyoruz.
const store = new Map<string, Quote>()
let connected = false
let lastMessage = 0

const num = (v: unknown) => {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(',', '.'))
  return Number.isFinite(n) ? n : null
}

export function mergeHarem(payload: any, now = Date.now()) {
  const data = payload?.data ?? payload
  if (!data || typeof data !== 'object') return
  for (const [code, v] of Object.entries<any>(data)) {
    const bid = num(v?.alis)
    if (bid == null || bid <= 0) continue
    // "kapanis" dünkü SATIŞ kapanışıdır. Alış fiyatıyla kıyaslamak için aynı yüzdeyi alışa uygula;
    // yoksa alış-satış makası (22 ayarda ~%3,3) günlük değişimi yutar.
    const ask = num(v?.satis), kapanis = num(v?.kapanis)
    const prevClose = kapanis != null && ask != null && ask > 0 ? (kapanis * bid) / ask : kapanis
    store.set(code, { bid, ask, prevClose, fetchedAt: now })
  }
  lastMessage = now
}

export function startHarem() {
  const socket = io('wss://hrmsocketonly.haremaltin.com:443', {
    transports: ['websocket'],
    extraHeaders: { Origin: 'https://www.haremaltin.com' },
    reconnectionDelayMax: 15000,
  })
  socket.on('connect', () => { connected = true })
  socket.on('disconnect', () => { connected = false })
  socket.on('connect_error', () => { connected = false })
  socket.on('price_changed', (p) => mergeHarem(p))
  return socket
}

export const haremStatus = () => ({ connected, codes: store.size, lastMessage })
export const getHarem = (code: string): Quote | null => store.get(code) ?? null

// Açılıştan sonraki ilk saniyelerde Harem henüz veri göndermemiş olur; ilk mesajı kısa süre bekle.
let hazir: Promise<void> | null = null
export function haremHazir(ms = 4000): Promise<void> {
  if (store.size) return Promise.resolve()
  hazir ??= new Promise<void>((ok) => {
    const t0 = Date.now()
    const bak = setInterval(() => { if (store.size || Date.now() - t0 > ms) { clearInterval(bak); hazir = null; ok() } }, 100)
  })
  return hazir
}
