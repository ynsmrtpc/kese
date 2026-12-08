import { DatabaseSync } from 'node:sqlite'
import { resolve } from 'node:path'

// Veritabanı diskte yalnızca şifreli durur (kasa.ts). Parola girilene kadar `db` yoktur;
// açılınca bellekte (`:memory:`) yaşar, her değişiklikten sonra şifrelenip diske yazılır.
const veri = resolve(import.meta.dirname, '../../data')
/** Eski, şifresiz dosya: varsa ilk açılışta kasaya taşınır ve silinir. */
export const DUZ_YOL = process.env.DB_PATH ?? resolve(veri, 'portfoy.db')
export const KASA_YOLU = process.env.KASA_PATH ?? DUZ_YOL.replace(/\.db$/, '') + '.kese'

// Canlı bağlama: diğer modüller `db`yi içe aktarır, kasa açılınca/kapanınca burası değişir.
export let db: DatabaseSync = null as unknown as DatabaseSync
export const dbAcik = () => db != null

export function dbAc(icerik?: Uint8Array) {
  const d = new DatabaseSync(':memory:')
  if (icerik?.length) d.deserialize(icerik)
  sema(d)
  db = d
}

export function dbKapat() {
  if (!db) return
  db.close()
  db = null as unknown as DatabaseSync
}

/** Açılıştan beri yapılan değişiklik sayısı; kaydetme gerekip gerekmediğini söyler. */
export const degisiklik = () => (db.prepare('SELECT total_changes() AS n').get() as { n: number }).n

function sema(d: DatabaseSync) {
  d.exec(`
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS assets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  type TEXT NOT NULL CHECK (type IN ('gold','fx','stock','fund','cash')),
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  price_source TEXT NOT NULL,
  account_label TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  asset_id INTEGER NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
  side TEXT NOT NULL CHECK (side IN ('buy','sell')),
  quantity REAL NOT NULL CHECK (quantity > 0),
  unit_price_try REAL NOT NULL CHECK (unit_price_try >= 0),
  fee_try REAL NOT NULL DEFAULT 0,
  date TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_tx_asset ON transactions(asset_id, date);
CREATE TABLE IF NOT EXISTS price_cache (
  source TEXT NOT NULL, code TEXT NOT NULL,
  bid REAL NOT NULL, ask REAL, prev_close REAL, fetched_at INTEGER NOT NULL,
  PRIMARY KEY (source, code)
);
CREATE TABLE IF NOT EXISTS snapshots (
  date TEXT PRIMARY KEY, total_value_try REAL NOT NULL, total_cost_try REAL NOT NULL, by_type_json TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`)
  // Hediye/miras partisi: maliyeti yok, kâr/zarara katılmaz (düğün takısı gibi).
  const txCols = (d.prepare('PRAGMA table_info(transactions)').all() as { name: string }[]).map((c) => c.name)
  if (!txCols.includes('gift')) d.exec('ALTER TABLE transactions ADD COLUMN gift INTEGER NOT NULL DEFAULT 0')
  // Grafik için ödenen kısmın değeri (hediyeler hariç). Eski kayıtlarda boş; onlar grafikte kullanılmaz.
  const snCols = (d.prepare('PRAGMA table_info(snapshots)').all() as { name: string }[]).map((c) => c.name)
  if (!snCols.includes('paid_value_try')) d.exec('ALTER TABLE snapshots ADD COLUMN paid_value_try REAL')
}
