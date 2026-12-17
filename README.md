<p align="center">
  <img src="docs/logo.svg" width="88" height="88" alt="Kese logo">
</p>

<h1 align="center">Kese</h1>

<p align="center">
  An encrypted, self-hosted savings ledger for gold, currencies, stocks and funds in Turkey.<br>
  <b>English</b> · <a href="README.tr.md">Türkçe</a>
</p>

<p align="center">
  <img src="docs/ozet.png" alt="Summary screen: total savings, monthly profit and loss, holdings and where the change came from">
</p>

Kese keeps everything you own in one ledger: gold bought from a jeweller, dollars under the mattress,
gold and currency accounts at banks, BIST stocks and TEFAS funds. It runs on your own computer or
server, encrypts all data at rest and installs on your phone as an app. The interface is in Turkish.

## Features

- **Live prices** for the free-market gold and currency rates in Turkey (gram, quarter and 22-carat
  gold, USD, EUR…), bank rates, BIST stocks and TEFAS funds.
- **Past purchases** are entered with their date and the price you paid; profit and loss is measured
  against today's price.
- **Gifts and inheritance** (wedding gold, for example) are entered by quantity only. They have no
  cost and never count towards profit or loss; their value shows only in your total.
- **Profit and loss by period:** today, week, month, year or all time, with a breakdown of which
  holding it came from.
- **Encryption:** the whole database is stored with AES-256-GCM and nothing is decrypted until the
  6-digit PIN is entered. Daily encrypted backups are kept for 14 days.
- **Installable (PWA)**, with a phone-first layout, a dark theme and a "hide amounts" switch for
  sharing your screen.

<p align="center">
  <img src="docs/telefon-kilit.png" width="260" alt="Lock screen with a 6-digit keypad">
  &nbsp;&nbsp;
  <img src="docs/telefon-ozet.png" width="260" alt="Summary on a phone">
</p>

<p align="center">
  <img src="docs/defter-koyu.png" alt="Ledger in the dark theme, grouped by asset type">
</p>

> **Not investment advice.** The figures are for information only and may be wrong: past gold prices
> are estimates (marked with ≈), and sources can be delayed or incomplete. The software and its author
> are not responsible for decisions made on these figures.

## Getting started

Requires **Node 26.1 or later** (Kese uses new features of the built-in `node:sqlite` module).

```
git clone https://github.com/ynsmrtpc/kese.git && cd kese
cp .env.example .env      # write your 6-digit PIN on the KESE_PIN= line
npm install
npm run dev               # development: http://localhost:5173
```

To run it as a single process for everyday use:

```
npm run build             # builds the interface (once, and again after each update)
npm run serve             # http://127.0.0.1:5174  (port: PORT= in .env, or --port 2856)
```

`npm test` runs the calculation and source-parser tests.

To install it on a phone, Kese must be reached over HTTPS (put an HTTPS reverse proxy in front and
keep `HOST=127.0.0.1` in `.env`). Every other setting is explained in `.env.example`.

**Moving to another machine:** on the old one, Ayarlar → Dışa aktar → JSON (Settings → Export); on
the new one, Ayarlar → Geri yükle (Settings → Restore).

## Encryption and lock

- The whole database is encrypted on disk (`data/portfoy.kese`, AES-256-GCM). The key is derived
  from the PIN with scrypt and is kept only in memory.
- No data endpoint answers until the PIN is entered. Attempts are limited per IP address: after 5
  wrong tries you wait 30 s, doubling with each further error (at most 15 min). If 20 errors arrive
  from all addresses within an hour, new logins are closed for 15 min; open sessions continue. Every
  failed attempt is logged with its IP address.
- After `KESE_KILIT_DK` minutes without activity (10 by default) the screen locks. When no session is
  left, the vault is saved and closed and the key is wiped from memory.
- **If you forget the PIN, the data cannot be recovered.**
- The PIN is stored in plain text in `.env`: anyone with access to the server sees both the vault and
  the PIN. Encryption protects against the vault or a backup leaking without `.env`.
- To change the PIN, put the new one in `KESE_PIN` and the old one in `KESE_ESKI_PIN`, unlock once,
  then delete the `KESE_ESKI_PIN` line.
- The app name (Ayarlar → Uygulama adı) is also kept in plain text next to the vault,
  `data/uygulama-adi.txt`, so the lock screen can show it. That file holds only the name.

## Backups

- Before the first save of each day, the vault file is copied as is (still encrypted) to
  `data/yedek/`; the last 14 days are kept (`KESE_YEDEK_GUN`). A backup opens with the PIN in use on
  the day it was taken.
- To roll back, stop Kese, copy the backup you want over `data/portfoy.kese` and start it again. Do
  not replace the vault file while Kese is running: the copy in memory overwrites it within seconds.
- Backups live on the same disk. Copy them elsewhere from time to time, or export JSON from Settings.

## How the numbers work

- Holdings are valued at the price you would get when selling (the buying rate for gold and
  currencies).
- Profit and loss (daily, by period, all time and the value-history chart) is computed only from lots
  you paid for. Gift and inheritance lots appear only in your total savings.
- Period profit = value today − value at the start of the period − net money added during it.
- "Today" follows Turkish time even if the server runs on UTC; change it with `KESE_SAAT_DILIMI`.

## Price sources

| Asset | Source |
|---|---|
| Free-market gold and currencies | Harem Altın (the site's price endpoint, cached for 1 min); Truncgil when it fails |
| Bank gold and currency rates | doviz.com |
| BIST stocks and historical prices | Yahoo Finance |
| Funds | TEFAS |

**None of these is an official API.** Kese reads them from public pages and connections. They can
change, break or block access at any time. Complying with their terms of use is your responsibility;
run Kese only for your own personal use. Detailed notes are in `PLAN.md` (Turkish).

## Support

Kese is a personal project shared as is. There is no promise to respond to issues or requests.

## License

The code is released under the [MIT License](LICENSE). The interface font, Schibsted Grotesk, is
distributed under the SIL Open Font License 1.1 ([web/public/fonts/OFL.txt](web/public/fonts/OFL.txt)).
