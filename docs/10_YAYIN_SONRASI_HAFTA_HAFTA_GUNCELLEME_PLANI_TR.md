# Yayin Sonrasi Hafta Hafta Guncelleme Plani

Bu belge, urunu hizli sekilde yayina alip sonrasinda minimum eforla kontrollu sekilde iyilestirmek icin hazirlanmis pratik bir plandir.

Hedef:

- ilk gun sistemi dusurmemek
- ilk haftalarda kritik gelir ve veri kaybi risklerini azaltmak
- teknik borcu tek seferde degil, hafta hafta eritmek

Bu plan "az vakit var" varsayimiyla yazildi. Her hafta 1 ana hedef ve 3-5 net is vardir.

## Genel Oncelik Sirasi

1. Uygulama ayakta mi
2. Search ve unlock calisiyor mu
3. Odeme ve kredi hareketleri dogru mu
4. Export ve worker stabil mi
5. Guvenlik ve operasyon temiz mi
6. Sonra kalite ve refactor

## Yayin Gunu

Bu adimlar ayni gun tamamlanmali:

- production env son kez kontrol et
- web, worker ve python prosesleri ayakta mi bak
- ilk manuel smoke test yap
- Stripe webhook test event'i at
- 1 arama, 1 unlock, 1 export, 1 login/logout senaryosu dene
- admin health ve queues ekranlarini kontrol et

Smoke test minimum listesi:

- signup veya mevcut kullanici login
- dashboard search
- leads ekranina sonuc dusmesi
- unlock sonrasi SSE veya polling ile ilerleme gelmesi
- CSV veya JSON export alinmasi
- settings sayfasinin acilmasi

## Hafta 1 - Stabilizasyon

Ana hedef:

- sistemin sessizce bozulmadigindan emin olmak

Yapilacaklar:

- gunde en az 1 kez `pm2 status` ve kritik log kontrolu yap
- `job failed`, `Webhook handler error`, `Worker heartbeat` ve scraper hata loglarini ayir
- en cok patlayan endpoint'leri not al
- `search`, `unlock`, `export` akislarinda gercek kullanici hatalarini topla
- support icin tek bir not dosyasi veya issue listesi ac

Bu hafta kod degisikligi varsa sadece su tipte olsun:

- production blocker bug fix
- yanlis env/config duzeltmesi
- log seviyesi veya timeout duzeltmesi

Bu hafta yapma:

- buyuk UI refactor
- yeni ozellik
- veritabani buyuk migration

## Hafta 2 - Auth, Billing ve Kredi Guveni

Ana hedef:

- kullanici para veriyorsa veya kredi harciyorsa yanlis hesap olmasin

Yapilacaklar:

- login, reset, verify email ve 2FA akislarini bir kez uctan uca test et
- `CreditTransaction` kayitlari ile ekrandaki kredi ozetini karsilastir
- `unlock`, `export`, `visual export`, `topup` hareketlerinde bakiye dogru mu kontrol et
- Stripe checkout ve webhook event'lerinde duplicate veya eksik isleme var mi bak
- refund request ve refund record mantigini en az 1 test veriyle dogrula

Gerekirse yap:

- credit mismatch tespiti icin kucuk bir admin raporu veya SQL notu hazirla

## Hafta 3 - Search Kalitesi ve Veri Dogrulugu

Ana hedef:

- kullaniciya gelen sonuc ve lead kalitesini iyilestirmek

Yapilacaklar:

- en cok aranan 10 sorguyu incele
- bos donen ama donmemesi gereken sorgulari listele
- deep search acik/kapali farkini gozlemle
- search history ve report snapshot mantigi beklenen gibi mi bak
- cache hit ve cache miss davranislarinda yanlis kredi dusumu var mi kontrol et

Bu haftanin ciktilari:

- 1 sayfalik "iyi sorgular / kotu sorgular" notu
- gerekiyorsa 2-3 env tuning karari

## Hafta 4 - Worker, Enrichment ve Export

Ana hedef:

- arka plan islerinin yari yolda kalmamasi

Yapilacaklar:

- enrichment queue birikiyor mu kontrol et
- `FAILED`, `SKIPPED`, `RETRYABLE` oranlarini loglardan cikar
- SSE kopsa bile polling ile UI toparliyor mu bak
- CSV / XLSX / JSON export sonuclari dogru kolonlarla geliyor mu kontrol et
- visual export limitleri ve credit maliyeti beklendigi gibi mi bak

Gerekirse duzelt:

- timeout
- concurrency
- retry sayisi
- worker memory veya lock sureleri

## Hafta 5 - Admin ve Operasyon Temizligi

Ana hedef:

- sistem yonetilebilir hale gelsin

Yapilacaklar:

- admin users, queues, health, backups, webhooks ekranlarini tek tek test et
- backup dosyasi gercekten olusuyor mu kontrol et
- replay veya manual admin aksiyonlarinda audit log yaziliyor mu bak
- support icin en cok gereken 3 admin akisini not et
- production runbook'e gercek hayatta eksik kalan adimlari ekle

Bu hafta sonunda artik su net olmali:

- sorun cikarsa nereye bakacaksin
- hangi ekran sadece bilgi, hangisi operasyon araci

## Hafta 6 - Sertlestirme ve Kucuk Refactor

Ana hedef:

- buyuk refactor yapmadan riski azaltmak

Yapilacaklar:

- env dosyasinda artik kullanilmayan anahtarlari isaretle
- duplicate helper veya gereksiz fetch katmanlarini listele
- en buyuk 2 dashboard component'ini sadece mantiksal olarak parcala
- hata mesajlarini biraz daha tutarli hale getir
- kritik 3 akis icin test eksiklerini not al

Bu hafta hedefi kodu guzellestirmek degil; bakimi ucuzlatmaktir.

## Her Hafta Tekrarlanan Kisa Kontrol Listesi

- production login calisiyor mu
- search sonucu geliyor mu
- unlock ve enrichment ilerliyor mu
- export indirilebiliyor mu
- billing ve kredi ozetinde anomali var mi
- worker heartbeat var mi
- Stripe webhook hata birikiyor mu

## Vakit Cok Kisitliysa Sadece Bunu Yap

Eger gercekten cok az vaktin varsa, her hafta sadece su 4 seyi kontrol et:

- `pm2 status`
- son 100 satir worker logu
- 1 manuel search + unlock denemesi
- kredi ve webhook tablolari hizli kontrol

Bu 4 kontrol bile seni bircok sessiz production sorunundan kurtarir.

## Basari Kriteri

6 haftanin sonunda sunlar saglaniyorsa plan basarili sayilir:

- kritik akislarda beklenmeyen production kesintisi olmamasi
- kredi ve odeme tarafinda ciddi tutarsizlik olmamasi
- worker kuyruklarinin kontrol altinda olmasi
- arama kalitesinin en azindan izlenebilir hale gelmesi
- support ve operasyon tarafinda panik yerine rutin olusmasi

## Onerilen Takip Formati

Her hafta tek bir not ac:

- bu hafta ne bozuldu
- ne duzeltildi
- ne ertelendi
- gelecek hafta tek ana hedef ne

Bu kadar. Planin amaci seni toplantiya bogmak degil, urunu kontrollu sekilde ayakta tutmak.
