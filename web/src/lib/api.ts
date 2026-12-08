import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { kilitlendi } from '../components/Kilit.tsx'

// gift = 1: hediye/miras partisi (maliyetsiz)
export interface Tx { id: number; side: 'buy' | 'sell'; quantity: number; unit_price_try: number; fee_try: number; date: string; note: string; gift: number }
export interface Asset { id: number; type: 'gold' | 'fx' | 'stock' | 'fund' | 'cash'; code: string; name: string; price_source: string; account_label: string; note: string }
export interface Position {
  asset: Asset; qty: number; paidQty: number; giftQty: number; cost: number; avgCost: number; realized: number; since: string | null
  value: number | null; paidValue: number | null; giftValue: number | null
  dayChange: number | null; dayPct: number | null; pnl: number | null; pnlPct: number | null
  price: number | null; ask: number | null; fetchedAt: number | null; stale: boolean; transactions: Tx[]
}
export interface Portfolio {
  positions: Position[]
  totals: { value: number; cost: number; paidValue: number; giftValue: number; dayChange: number; dayPct: number; pnl: number; pnlPct: number; realized: number; byType: Record<string, { value: number; cost: number }>; missing: number; openCount: number }
}
export interface Quote { bid: number; ask: number | null; prevClose: number | null; fetchedAt: number }
export interface Market { banks: string[]; harem: { connected: boolean }; rows: { type: string; code: string; name: string; harem: Quote | null; banks: Record<string, Quote | null> }[] }
export interface Bank { slug: string; name: string }
export interface Catalog { gold: [string, string][]; fx: [string, string][]; bankGold: string[] }
export type Settings = Record<string, string>

export async function api<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const r = await fetch(`/api${path}`, {
    method: init?.method ?? 'GET',
    headers: init?.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
  })
  const data = await r.json().catch(() => ({}))
  // Oturum düştüyse kilit ekranına dön; önbellekteki veriler silinir.
  if (r.status === 401 && data.kilitli) kilitlendi()
  if (!r.ok) throw new Error(data.error ?? `Hata ${r.status}`)
  return data as T
}

export const usePortfolio = () => useQuery({ queryKey: ['portfolio'], queryFn: () => api<Portfolio>('/portfolio'), refetchInterval: 30_000 })
export const useBanks = () => useQuery({ queryKey: ['banks'], queryFn: () => api<Bank[]>('/banks'), staleTime: Infinity })
export const useCatalog = () => useQuery({ queryKey: ['catalog'], queryFn: () => api<Catalog>('/catalog'), staleTime: Infinity })
export const useSettings = () => useQuery({ queryKey: ['settings'], queryFn: () => api<Settings>('/settings') })
export interface Health { ok: boolean; harem: { connected: boolean; codes: number; lastMessage: number } }
export const useHealth = () => useQuery({ queryKey: ['health'], queryFn: () => api<Health>('/health'), refetchInterval: 15_000 })
export const useMarket = () => useQuery({ queryKey: ['market'], queryFn: () => api<Market>('/market'), refetchInterval: 20_000 })

export function useApiMutation<A, R = unknown>(fn: (a: A) => Promise<R>, keys: string[][] = [['portfolio'], ['snapshots']]) {
  const qc = useQueryClient()
  return useMutation({ mutationFn: fn, onSuccess: () => keys.forEach((k) => qc.invalidateQueries({ queryKey: k })) })
}
