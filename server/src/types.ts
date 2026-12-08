export type AssetType = 'gold' | 'fx' | 'stock' | 'fund' | 'cash'

export interface Quote {
  bid: number
  ask: number | null
  prevClose: number | null
  fetchedAt: number
}
