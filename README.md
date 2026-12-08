# Kese

Altın, döviz, hisse ve fonlarını tek bir şifreli defterde toplayan, kendi sunucunda ya da bilgisayarında
çalışan kişisel birikim takibi. Telefona uygulama olarak yüklenebilir.

- **Varlıklar:** serbest piyasa altını (gram, çeyrek, 22 ayar…), döviz, banka hesabındaki altın ve döviz,
  BIST hisseleri, TEFAS fonları, nakit.
- **Geçmiş alışlar:** tarih ve ödediğin fiyatla girilir; kâr/zarar bugünkü fiyata göre hesaplanır.
- **Hediye ve miras** (düğün takısı gibi): yalnızca miktarla girilir. Maliyetsizdir, kâr/zarara katılmaz.
- **Dönem kâr/zararı:** gün, hafta, ay, yıl, başından beri; hangi varlıktan geldiğiyle birlikte.
- **Şifreleme:** bütün veri diskte AES-256-GCM ile şifreli durur, 6 haneli parola girilmeden hiçbir şey
  çözülmez.

> **Yatırım tavsiyesi değildir.** Rakamlar bilgilendirme amaçlıdır ve yanlış olabilir: altının geçmiş
> fiyatları tahmindir (≈ işaretiyle gösterilir), kaynaklar gecikmeli ya da eksik veri verebilir. Bu
> rakamlara dayanarak verdiğin kararlardan yazılım ve yazarı sorumlu değildir.

## Kurulum

Gereksinim: **Node 26.1 ya da üstü** (yerleşik `node:sqlite` modülünün yeni özelliklerini kullanır).

```
git clone <depo adresi> kese && cd kese
cp .env.example .env      # KESE_PIN= satırına 6 haneli parolanı yaz
npm install
npm run dev               # geliştirme: http://localhost:5173
```

Kendi kullanımın için tek süreçle çalıştırmak:

```
npm run build             # arayüzü derler (bir kez, her güncellemeden sonra yeniden)
npm run serve             # http://127.0.0.1:5174  (port: .env'de PORT= ya da --port 2856)
```

`npm test` hesaplama ve kaynak okuyucu testlerini çalıştırır.

Telefona uygulama olarak yüklemek için Kese'ye HTTPS üzerinden erişilmelidir (önünde HTTPS'li bir ters
vekil, `.env`'de `HOST=127.0.0.1`). Diğer ayarlar `.env.example` dosyasında açıklanmıştır.

**Başka bir yere taşıma:** eski kurulumda Ayarlar → Dışa aktar → JSON, yenisinde Ayarlar → Geri yükle.

## Şifreleme ve kilit

- Veritabanının tamamı diskte şifreli durur (`data/portfoy.kese`, AES-256-GCM). Anahtar, girilen
  paroladan scrypt ile türetilir ve yalnızca bellekte tutulur.
- Parola girilmeden hiçbir veri ucu cevap vermez. Deneme sınırı IP başınadır: 5 hatalı denemeden sonra
  30 sn beklenir, her yeni hatada süre ikiye katlanır (en çok 15 dk). Bütün adreslerden son 1 saatte 20
  hata olursa kasa 15 dk yeni girişlere kapanır; açık oturumlar sürer. Her hatalı deneme IP adresiyle
  sunucu günlüğüne yazılır.
- `KESE_KILIT_DK` (varsayılan 10) dakika dokunulmazsa ekran kilitlenir. Açık oturum kalmayınca kasa
  kaydedilip kapanır, anahtar bellekten silinir.
- **Parolayı unutursan veriler geri açılamaz.**
- Parola `.env`'de düz yazılıdır: sunucuya erişen biri hem kasa dosyasını hem parolayı görür. Şifreleme,
  kasa dosyasının ya da yedeğin `.env` olmadan sızmasına karşı korur.
- Parola değiştirmek: yeni parolayı `KESE_PIN`'e, eskisini `KESE_ESKI_PIN`'e yaz, bir kez aç, sonra
  `KESE_ESKI_PIN` satırını sil.
- Uygulama adı (Ayarlar → Uygulama adı) kilit ekranında görünsün diye kasanın yanında düz metin olarak
  da durur: `data/uygulama-adi.txt`. Bu dosyada yalnızca ad vardır.

## Yedek

- Her gün ilk kayıttan önce kasa dosyası olduğu gibi (şifreli) `data/yedek/` altına kopyalanır, son 14
  gün saklanır (`KESE_YEDEK_GUN`). Yedek, alındığı günkü parolayla açılır.
- Geri dönmek için Kese'yi durdur, istediğin yedeği `data/portfoy.kese` adıyla kopyala, yeniden başlat.
  Kese çalışırken kasa dosyasını değiştirme: bellekteki hâli birkaç saniye içinde üzerine yazılır.
- Yedekler aynı diskte durur. Ara sıra sunucu dışına da kopyala ya da Ayarlar → Dışa aktar ile JSON al.

## Hesaplar

- Değerleme, elden çıkarırken alacağın fiyattır (altın ve dövizde alış fiyatı).
- Kâr/zarar (günlük, dönem, toplam ve değer geçmişi grafiği) yalnızca parasını ödediğin partilerden
  hesaplanır. Hediye ve miras partilerinin değeri yalnızca toplam birikimde görünür.
- Dönem kâr/zararı = bugünkü değer − dönem başındaki değer − dönem içinde eklenen net para.
- "Bugün" Türkiye saatine göre hesaplanır (sunucu UTC olsa da); değiştirmek için `KESE_SAAT_DILIMI`.

## Fiyat kaynakları

| Varlık | Kaynak |
|---|---|
| Serbest piyasa altın ve döviz | Harem Altın (canlı bağlantı); kopunca Truncgil |
| Banka altın ve döviz kurları | doviz.com |
| BIST hisseleri ve geçmiş fiyatlar | Yahoo Finance |
| Fonlar | TEFAS |

**Bu kaynakların hiçbiri resmî bir API değildir.** Kese onları herkese açık sayfa ve bağlantılardan
okur. Kaynaklar her an değişip bozulabilir ya da erişimi kapatabilir. Kullanım koşullarına uymak
kullanıcının sorumluluğundadır; Kese'yi yalnızca kendi kişisel kullanımın için çalıştır. Ayrıntılı
notlar `PLAN.md` dosyasında.

## Destek

Kese kişisel bir projedir, gönüllü olarak paylaşılmıştır. Hata bildirimlerine ya da isteklere cevap
verme garantisi yoktur.

## Lisans

Kod [MIT](LICENSE) lisanslıdır. Arayüz fontu Schibsted Grotesk, SIL Open Font License 1.1 ile dağıtılır
([web/public/fonts/OFL.txt](web/public/fonts/OFL.txt)).
