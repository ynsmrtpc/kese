# Kese: tasarım kararları

## Brief

- **Konu:** Tek kişinin (ve ailesinin) birikimi: altın, döviz, hisse, fon, nakit. Bir kısmı satın
  alındı, bir kısmı düğünde takıldı ya da miras kaldı.
- **Kullanıcı:** Uygulamanın sahibi. Her gün birkaç saniyeliğine açıp "bugün ne kadarım, ne
  kazandım" diye bakar; ayda birkaç kez alım, satım ya da hediye kaydeder.
- **İş:** 3 saniyede toplam birikimi ve bugünkü değişimi göstermek; yeni bir kaydı (geçmiş
  tarihli alım, maliyetsiz hediye) 20 saniyede girdirmek.
- **Kısıtlar:** Yerelde çalışır, tek kullanıcı. Mevcut stack korunur (Vite + React + Tailwind v4,
  Fastify + SQLite). Bir uygulama olduğu için yükleme ekranı, WebGL ve kaydırma şovu yok.
- **Varsayım:** Para birimi TL, dil Türkçe, ekran çoğunlukla masaüstü; telefonda da aynı işler
  yapılabilmeli.

## Konsept

Üç aday:

| Konsept | Bölge | Özgünlük | Uyum | Kodlanabilirlik | Taşınabilirlik (düşük iyi) |
|---|---|---|---|---|---|
| **Kese defteri:** her varlık bir defter satırı, her alım ya da takı bir "parti" | Mesleğin malzemesi (aile altın defteri) | 4 | 5 | 5 | 2 |
| Kuyumcu vitrini: canlı fiyat panosu gibi kayan şerit, varlıklar vitrin kutuları | Mekân ve kültür (Kapalıçarşı) | 3 | 3 | 4 | 3 |
| Terazi: değer ile maliyet bir terazinin iki kefesi, kâr terazinin eğimi | Metafor | 4 | 3 | 3 | 3 |

**Seçim: Kese defteri.** Kullanıcının asıl derdine dayanıyor: "1 yıl önce 5.600 ₺'ye aldım" ile
"düğünde takıldı, para vermedim" aynı satırın iki farklı partisi. Bu defter dilinin dayanağı,
Türk ailelerinin altını tarih, fiyat ve kimden geldiği notuyla deftere yazma alışkanlığı.

```
Idea:        Birikimin, her partisi tarihli ve kaynaklı bir aile defteri gibi okunur.
Metaphor:    Kese / altın defteri: satır = varlık, alt satır = parti (alış ya da takı).
Signature:   Canlı fiyat geldiğinde toplam tutarın yalnızca değişen rakamları sayaç gibi döner
             (Ticker bileşeni); altında ödenen ↔ hediye ayrımı tek bir çubukta.
Emotion:     Sakin güven. "Her şey yerli yerinde, rakamlar doğru."
Motion verb: Sayaç gibi döner (rakamlar dikey kayar, kutular değil içerik hareket eder).
Screenshot:  Özet ekranının üst bandı: dev toplam, altında "ödediğin / hediye" çubuğu ve
             bugünkü değişim.
```

## Sanat yönetimi

**Palet** (defter kağıdı ve kasa yeşili; krem + serif klişesinden kaçmak için zemin hafif
yeşilimsi gri, sıcak değil):

| Rol | Açık | Koyu |
|---|---|---|
| ground (zemin, defter kağıdı) | `#F1F2EE` | `#0F1311` |
| surface (sayfa) | `#FBFBF8` | `#161B18` |
| ink (mürekkep) | `#121614` | `#E6EAE7` |
| muted (kurşun kalem) | `#566059` (AA ≥ 5:1) | `#9AA49E` |
| line (cetvel çizgisi) | `#DADDD6` | `#28302B` |
| accent (kasa yeşili, birincil eylem) | `#0E5A43` | `#55C29A` |
| gold (yalnızca hediye/altın işareti; yazıda AA için koyulaştırıldı) | `#7F6119` | `#D4B25A` |
| up / down | `#15724A` / `#B0352A` | `#5BC08C` / `#E67C70` |

Mor-mavi degrade, cam efekti ve neon vurgu yok. Renk yalnızca anlam taşır: yeşil/kırmızı
kâr ve zarar, altın sarısı hediye partileri, kasa yeşili eylem.

**Tipografi:** Tek aile, **Schibsted Grotesk** (Google, OFL, `public/fonts/defter-*`, latin-ext ile
Türkçe). Gazete kökenli, defter ciddiyetinde sıcak bir grotesk; rakamlar `tabular-nums` ile
hizalı. Roller: dev toplam 800 ağırlık, `clamp(2.75rem, 1.6rem + 4.6vw, 5.5rem)`, izleme
-0.045em; başlıklar 700 / -0.02em; metin 16px / 1.5; arayüz etiketleri 13px / 600. Büyük harf ve
"eyebrow" etiketi yok; etiketler cümle düzeninde ve bilgi taşıyor.

**Izgara ve ritim:** Masaüstünde 12 sütun, 24px oluk, en fazla 1200px. Özet: dev bant (tam
genişlik) → defter (8 sütun) + dağılım ve kenar bilgileri (4 sütun) → geçmiş grafiği. Telefonda
tek sütun; alt sekme çubuğu ve ortada "Ekle".

**Şekil:** Köşe yarıçapı tek kural: kontroller 8px, sayfa yüzeyleri 14px. Gölge yok; ayrım
cetvel çizgisiyle.

**Hareket dili:** Tek eğri `cubic-bezier(.2,.7,.2,1)`. Rakam dönmesi 420ms, sayfa girişi 260ms
(8px yukarı + opaklık), çekmece 280ms. Düğmelerde içerik hareket eder (ok ve artı ikonu 2px
kayar/döner), kutu değil. Azaltılmış harekette hepsi kapalı.

**Boştayken:** Sayfa yerinde durur; canlılığı "Harem canlı" noktası (yavaş nabız) ve her yeni
fiyatta dönen rakamlar taşır. Bu bilinçli bir karar: rakamlar kendiliğinden kıpırdamamalı,
çünkü kullanıcı her hareketi fiyat değişimi sanar.

## Ekranlar (taslak)

```
Özet
┌───────────────────────────────────────────────────────────────┐
│ Kese   Özet  Defter  Piyasa  Ayarlar        ● Harem canlı  [👁] [+ Ekle] │
├───────────────────────────────────────────────────────────────┤
│ Toplam birikim                                                │
│ ₺ 1.284.512,40                         Bugün +₺8.214 (+%0,64)  │
│ ███████████████████████░░░░░░░░  Ödediğin ₺902 B · Hediye ₺382 B│
│ Kâr/zarar (ödediğin kısım) +₺96.300 +%11,9                     │
├──────────────────────────────────────────┬────────────────────┤
│ Defter (türe göre gruplu satırlar)       │ Dağılım çubuğu     │
│  Gram altın  42 gr   ₺261 B  +%11 ▸     │ Bugün öne çıkanlar │
│   └ 30 gr takı (maliyetsiz) · 12 gr alış │                    │
├──────────────────────────────────────────┴────────────────────┤
│ Değer geçmişi (değer + ödenen maliyet çizgisi)                 │
└───────────────────────────────────────────────────────────────┘

Ekle (sağdan çekmece, tek form)
  1 Ne?            tür sekmeleri + sık kullanılan altınlar çip olarak
  2 Nasıl geldi?   [Satın aldım] [Hediye / miras] [Sattım]
  3 Ne kadar, ne zaman?  miktar · tarih (Bugün / 1 ay / 1 yıl önce çipleri) ·
                   fiyat (birim ↔ toplam ödediğim) — hediyede fiyat alanı yok, yerine
                   "nereden?" çipleri (Düğün, Doğum, Miras, Hediye)
  Önizleme:        "Bugün ₺62.313 · +₺6.313 (+%11,3) · 12 aydır"  /  "Bugün ₺60.000 · maliyetsiz"

Defter → satır detayı (çekmece)
  özet rakamlar · partiler: her alışın kendi getirisi ve süresi, takılar altın renkli
```

## Sıradanlık testi

"Benzer bir istem genel bir modele verilse buraya mı varır?"
- Sol menü + üç eşit kart ızgarası (eski tasarım) → **değişti:** üst çubuk ve tek dev bant,
  kart ızgarası yok.
- Inter + mavi vurgu → **değişti:** Schibsted Grotesk + kasa yeşili, renkler anlamdan.
- Tablo + modal form → **değişti:** gruplu defter satırları (partiler alt satırda) ve çekmece
  form; adımlar soru cümleleriyle.

## Sonradan eklenenler (8 Aralık 2026)

- **Kilit ekranı:** banka tipi 6 haneli tuş takımı; masaüstünde klavyeden de girilir. Yanlışta noktalar
  sallanır (azaltılmış harekette sallanmaz), kalan hak yazılır. Kapı, uygulamanın ilk karesi: kese
  işareti, tek başlık, tuşlar. Parola girilmeden hiçbir veri ucu çağrılmaz.
- **Dönem seçici (Gün · Hafta · Ay · Yıl · Tümü):** dev toplamın sağında. Seçim özet ve defterde
  ortaktır, tarayıcıda hatırlanır. Satırlardaki orta sütun seçili dönemi, son sütun toplam kâr/zararı
  gösterir; "Tümü" seçiliyken orta sütun bugüne döner (aynı sayı iki kez görünmesin).
- **"Kâr/zarar nereden geldi":** eski "Bugün en çok oynayan" kartının yerine. Seçili dönemde her
  varlığın katkısı, en büyük değişime göre ölçeklenen yeşil/kırmızı çubukla. Altın geçmişi ons × USD/TRY
  serisinden oranlandığı için "≈" işaretiyle gösterilir.
- **Gizle:** rakamlar bulanıklaşmaz, `***` olur; yerini korur, sayfa kaymaz.
- **Telefon:** bugünkü değişim toplamın altında tek satır, üç küçük rakam yan yana, çip listeleri tek
  satırda yana kayar, Kaydet düğmesi geniş.
