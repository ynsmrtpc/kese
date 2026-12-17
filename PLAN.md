# Yatırım Takip — Plan

Tamamen yerelde çalışan kişisel portföy takip uygulaması: fon, hisse, altın, döviz (ve banka hesabındaki altın/döviz) varlıklarını tek yerde toplar, anlık değeri, günlük ve toplam kâr/zararı gösterir.

## Teknoloji

**Vite + React + TypeScript (arayüz) · Node 26 + Fastify (yerel API ve fiyat toplayıcı) · SQLite (`node:sqlite`, yerleşik modül)** — çok ekranlı ve durum tutan bir arayüz gerekiyor. Fiyat kaynakları CORS, websocket ve scraping gerektirdiği için sunucu tarafı şart. Veri tek bir yerel dosyada tutulur; native derleme gerektirmez (Python yok, `better-sqlite3` derlemesine gerek kalmaz).

- Ortam: Node v26.13.1, npm 11.21.1, Windows 11. Python **kurulu değil**.
- Arayüz: React 19, TanStack Query (fiyat yenileme/önbellek), React Router, Tailwind CSS v4 + shadcn/ui (Radix), Recharts (grafikler), lucide-react (ikonlar), Inter / IBM Plex Sans + tabular rakamlar.
- Sunucu: Fastify, `cheerio` (doviz.com HTML), `fast-xml-parser` (TCMB), `node-cron` (zamanlanmış kayıt), `zod` (girdi doğrulama).
- Tek komut: kök dizinde `npm run dev` iki süreci `concurrently` ile başlatır (web: 5173, api: 5174; Vite proxy `/api` → 5174).

## Veri kaynakları (2026-12-08'de gerçek istekle test edildi)

| Varlık | Kaynak | Yöntem | Test sonucu |
|---|---|---|---|
| Serbest piyasa altın + döviz (birincil) | **Harem Altın** `wss://hrmsocketonly.haremaltin.com:443` | socket.io v4 istemcisi, `transports:['websocket']`, header `Origin: https://www.haremaltin.com`, olay `price_changed` | ✅ `ALTIN alis 6231.35 / satis 6265.90`, `USDTRY 50.89/51.014`. 58 kod geliyor: `ALTIN`(gram has), `KULCEALTIN`, `AYAR22`, `AYAR14`, `CEYREK_YENI/ESKI`, `YARIM_*`, `TEK_*`, `ATA_*`, `ATA5_*`, `GREMESE_*`, `GUMUSTRY`, `PLATIN`, `ONS`, `USDTRY`, `EURTRY`, `GBPTRY`, `CHFTRY`… Alan adları: `alis`, `satis`, `kapanis` (önceki kapanış), `dusuk`, `yuksek`, `tarih`. **Not:** Eski `POST /dashboard/ajax/doviz` artık 404 veriyor. Her olay yalnızca değişen kodları içerir; bellekte birleştirilmeli. |
| Yedek altın + döviz | **Truncgil** `GET https://finans.truncgil.com/v4/today.json` | JSON | ✅ `USD Buying 51.0366 / Selling 51.058`. Harem bağlantısı koparsa kullanılır. |
| Resmî kur (referans) | **TCMB** `GET https://www.tcmb.gov.tr/kurlar/today.xml` | XML | ✅ `USD ForexBuying 50.9287`. Gün içinde tek değer verir, referans/yedek olarak kullanılır. |
| Banka kurları (döviz) | **doviz.com** `GET https://kur.doviz.com/{banka}` | HTML scraping (cheerio). Satır: kod (`USD`) + iki `td.rate-val` (alış, satış). TR sayı biçimi `50,6152` | ✅ Ziraat: USD 50,6152 / 51,6391, EUR 55,0189 / 56,1320 |
| Banka altın fiyatları | **doviz.com** `GET https://altin.doviz.com/{banka}` | HTML: `td[data-socket-key="{id}-gram-altin"][data-socket-attr="bid|ask"]` (ayrıca `ceyrek-altin`, `gumus`, `gram-platin`) | ✅ Ziraat gram 6.148,85 / 6.273,01 · Kuveyt Türk gram 6.072,12 |
| BIST hisse | **Yahoo Finance** `GET https://query1.finance.yahoo.com/v8/finance/chart/{KOD}.IS?range=5d&interval=1d` | JSON, `User-Agent` gerekli | ✅ `THYAO.IS regularMarketPrice 310.5` (15 dk gecikmeli). Günlük değişim için `chartPreviousClose` alanı. |
| Yatırım / emeklilik fonu | **TEFAS (yeni API)** `POST https://www.tefas.gov.tr/api/funds/fonGnlBlgSiraliGetir` | JSON gövde: `{"fonTipi":"YAT"\|"EMK"\|"BYF","fonKodu":"TTE","basTarih":"YYYYMMDD","bitTarih":"YYYYMMDD","basSira":1,"bitSira":100000,"dil":"TR", …}`. Header'lar: `Content-Type: application/json`, `Origin`/`Referer: https://www.tefas.gov.tr/tr/fon-verileri`, tarayıcı UA | ✅ `TTE 2026-12-08 fiyat 0.895057`, önceki gün 0.915251. **Kısıtlar:** istek başına en fazla ~28 gün, yaklaşık 6 istek/dk (bkz. [pytefas](https://github.com/mirzazad/pytefas)). Eski `/api/DB/BindHistoryInfo` ve `fundturkey.com.tr` kapalı (ERR-006). `FonAnaliz.aspx` HTML'i bot korumasında (headless dahil reddediliyor). **Kullanmayın.** |
| Özaydın | `ozaydin.com.tr` | — | Site açılıyor (200), ancak fiyat verisi sayfada yok/ajax korumalı. **Plana alınmadı.** Harem + doviz.com (`kapalicarsi`, `altinkaynak`, `odaci`, `venus` kaynakları da var) yeterli. |

> **Aralık 2026:** Harem canlı soketi 15.12.2026'dan beri Turnstile doğrulaması istiyor, sunucudan 403 döner. Harem kaynağı artık `POST https://www.haremaltin.com/ajax/kur_degisim` (`tarih1=tarih2=bugün&miktar=1&kod=<KOD>&gun_sonu=1`) ile alınıyor: kayıt [0] dünün gün sonu, [1] son fiyat. Kodlar soketteki adlarla aynı; `PLATIN` yine kg/USD. Kod başına 60 sn önbellek, istekler sırayla. Resmî API yok; bu uç da kapanabilir, o zaman Truncgil devreye girer.

doviz.com banka slugları (kur ve altın ortak): `akbank, albaraka-turk, alternatif-bank, altinkaynak, anadolubank, cepteteb, denizbank, enpara, fibabanka, garanti-bbva, halkbank, hsbc, ing-bank, isbankasi, kuveyt-turk, odeabank, qnb-finansbank, sekerbank, turkiye-finans, vakifbank, vakif-katilim, yapikredi, ziraat-bankasi, ziraat-katilim, emlak-katilim, dunya-katilim, getirfinans, papara, kapalicarsi, harem, merkez-bankasi` …

### Fiyatlama kuralları
- **Değerleme = elde çıkarken alınacak fiyat**: altın/döviz için `alış (bid)` fiyatı. Maliyet kullanıcının girdiği fiyattır.
- Varlığın **fiyat kaynağı** seçilebilir: `harem` (varsayılan) veya `banka:{slug}`. Banka seçilirse o bankanın alış kuru/altın fiyatı kullanılır.
- Önbellek süreleri: Harem canlı (bellekte), banka 60 sn, Yahoo 60 sn, TEFAS günde bir kez + uygulama açılışında (fon fiyatı günlük). TCMB/Truncgil 5 dk.
- Kaynak hata verirse son bilinen fiyat ve zaman damgası gösterilir; arayüzde "x dk önce" ve uyarı noktası çıkar. Uygulama çökmemeli.

## Veri modeli (SQLite, `data/portfoy.db`)

- `assets` — id, type (`gold|fx|stock|fund|cash`), code (`ALTIN`, `CEYREK_YENI`, `USD`, `THYAO`, `TTE`), name, price_source (`harem|bank:{slug}|yahoo|tefas`), account_label (ör. "Ziraat vadesiz"), note, created_at
- `transactions` — id, asset_id, side (`buy|sell`), quantity, unit_price_try, fee_try, date, note. Pozisyon ve ortalama maliyet işlemlerden hesaplanır (ağırlıklı ortalama).
- `price_cache` — source, code, bid, ask, prev_close, fetched_at
- `snapshots` — date, total_value_try, total_cost_try, by_type_json. Günlük toplam (cron 18:30 + açılışta eksik gün varsa) → zaman grafiği.
- `settings` — anahtar/değer (varsayılan kaynak, gösterim para birimi TRY/USD, gizlilik modu).

## Ekranlar ve UX

1. **Özet (Dashboard)**: toplam birikim (büyük rakam), bugünkü değişim (₺ ve %), toplam K/Z, varlık dağılımı (yatay yığılmış çubuk veya halka), zamana göre değer grafiği (1H/1A/3A/1Y/Tümü), en çok kazandıran/kaybettiren.
2. **Varlıklar**: tür bazında gruplu, yoğun ve okunaklı tablo: adet, ort. maliyet, güncel fiyat, değer, günlük K/Z, toplam K/Z, kaynak rozeti (Harem / Ziraat …). Satıra tıklayınca işlem geçmişi yan panelde açılır.
3. **Hızlı ekle** (⌘K / "+" butonu, modal): tür seç → arama ile kod seç (altın türleri ve dövizler sabit liste, hisse kodu serbest + doğrulama, fon kodu TEFAS'tan doğrulanır) → adet, maliyet, tarih, kaynak (Harem / banka seçici). Tek ekranda, en fazla 4 alan.
4. **Piyasa**: takip edilen fiyatların canlı listesi (Harem ve seçili bankalar yan yana, makas görünür).
5. **Ayarlar**: varsayılan kaynak, gizlilik modu (tutarları bulanıklaştır), JSON/CSV dışa ve içe aktarma (yedek).

Tasarım yönü: sade, finans uygulaması hissi; nötr gri zemin, tek vurgu rengi, kâr yeşil/zarar kırmızı ama doygunluğu düşük; tabular rakamlar, sıkı tipografi, gölge yerine ince kenarlık. Gradyan, emoji ve "AI kartı" görünümü yok. Açık ve koyu tema. TR sayı biçimi (`Intl.NumberFormat('tr-TR')`).

## Dosya yapısı

```
yatirim-takip/
  package.json            # workspaces: server, web; "dev" = concurrently
  README.md               # kurulum + tek satır teknoloji gerekçesi
  PLAN.md
  data/                   # portfoy.db (gitignore)
  server/
    src/index.ts          # Fastify bootstrap, cron
    src/db.ts             # node:sqlite, migration
    src/routes/{assets,transactions,prices,portfolio,snapshots,settings}.ts
    src/sources/harem.ts  # Harem /ajax/kur_degisim, kod başına 60 sn önbellek
    src/sources/bank.ts   # doviz.com kur + altın scraper
    src/sources/yahoo.ts
    src/sources/tefas.ts  # yeni api/funds, rate limit kuyruğu
    src/sources/fallback.ts # truncgil + tcmb
    src/services/portfolio.ts # pozisyon, ort. maliyet, K/Z hesapları
    test/                 # node:test birim testleri (hesaplama + parser'lar)
  web/
    vite.config.ts        # /api proxy
    src/main.tsx, App.tsx, routes/
    src/pages/{Dashboard,Assets,Market,Settings}.tsx
    src/components/       # AddAssetDialog, AssetTable, ValueChart, AllocationBar, PriceBadge…
    src/lib/{api,format}.ts
```

## API (yerel)

`GET /api/portfolio` (pozisyonlar + toplamlar) · `GET/POST/PATCH/DELETE /api/assets` · `POST/DELETE /api/transactions` · `GET /api/prices?source=&codes=` · `GET /api/banks` · `GET /api/lookup/{stock|fund}/:code` (doğrulama) · `GET /api/snapshots?range=` · `GET/PUT /api/settings` · `GET /api/export`, `POST /api/import`

## Adımlar

1. ✅ Teknoloji ve plan (bu dosya), kaynak testleri.
2. **Kurulum ve geliştirme**: monorepo iskeleti, DB ve migration, fiyat kaynakları (önce harem, bank, yahoo, tefas), portföy hesaplama servisi, API, ardından arayüz (Dashboard → Varlıklar + Hızlı ekle → Piyasa → Ayarlar).
3. **Çalıştırarak test**: `npm run dev`; her kaynağı canlı uç noktadan doğrula (`/api/prices`), örnek varlıklar ekle (gram altın Harem, USD Ziraat, THYAO, TTE), hesaplamaların birim testleri, tarayıcıda ekran kontrolü.
4. **İnceleme**: kod incelemesi (hata/güvenlik: sunucu yalnızca `127.0.0.1`'e bağlanır, girdi doğrulama, scraping hata toleransı).

## Riskler
- Harem socket ve doviz.com HTML yapısı habersiz değişebilir. Parser'lar izole tutulmalı, hata durumunda yedek kaynağa düşülmeli.
- TEFAS rate limit (~6/dk): fon fiyatları sıralı kuyrukla, günde bir çekilmeli. Hafta sonu/tatilde boş sonuç `errorMessage: "...out of bounds..."` hata değildir.
- Yahoo resmî olmayan uç nokta; 15 dk gecikmeli.
