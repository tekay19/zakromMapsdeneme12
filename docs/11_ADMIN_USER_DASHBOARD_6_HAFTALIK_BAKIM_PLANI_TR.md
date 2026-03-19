# Admin + User Dashboard 6 Haftalik Bakim ve Guncelleme Plani

Bu belge admin paneli ve user dashboard icin teknik bakim, guncelleme ve sadeleştirme yol haritasini detayli sekilde tanimlar.

Bu dokumanin amaci:

- yayin sonrasi panik yerine kontrollu ilerlemek
- user dashboard ve admin panelde kritik akislarin once stabilize edilmesini saglamak
- on ve arka yuzde tekrar eden veya dağilmis alanlari kademeli sekilde temizlemek
- buyuk redesign yapmadan bakim maliyetini dusurmek

Bu plan dogrudan mevcut kod yapisina gore yazilmistir:

- user dashboard: `src/app/dashboard`, `src/components/dashboard`, `src/app/api/dashboard`, `src/app/actions`
- admin panel: `src/app/admin`, `src/components/admin`, `src/app/api/admin`, `src/lib/admin`

## 1. Mevcut Durum Ozeti

### User dashboard

Mimari:

- giris kontrolu server-side layout ile yapilir
- asıl ekranlar buyuk oranda client component olarak calisir
- veri akisinda `dashboard-api.ts` + `DashboardDataProvider` + `/api/dashboard/*` yapisi vardir
- uzun sureli islemler polling + SSE + job endpoint'leri ile izlenir

Guclu taraflar:

- search, unlock, export, analytics ve settings icin net ekran ayrimi var
- async akislar icin job mantigi mevcut
- `DashboardDataProvider` belirli veriler icin ortak cache gorevi goruyor

Riskli taraflar:

- `DashboardClient`, `leads/page`, `SettingsClient` buyumeye baslamis
- ayni veriyi local state, fetch helper ve cache/provider uzerinde birden fazla yerde tutma riski var
- search/unlock/export akislarinda sync + async modeller bir arada oldugu icin sessiz state bozulmasi riski bulunuyor

### Admin panel

Mimari:

- admin layout server-side `requireAdmin` kontrolu ile korunur
- listeleme ekranlarinin bir kismi server-render veri ile acilir, aksiyonlar client tarafindan mutation endpoint'lerine gider
- `src/lib/admin` altinda capability, step-up, mutation security ve backup/queue gibi servisler vardir

Guclu taraflar:

- capability bazli yetki modeli mevcut
- admin mutasyonlari icin CSRF ve step-up zemini hazir
- users, refunds, queues, health, backups, webhooks gibi operasyonel alanlar ayrik

Riskli taraflar:

- admin read ve mutation fetch modelleri tek bir ortak pattern ile toplanmamis
- farkli ekranlarda hata ve basari dili daginik olabilir
- operasyon ekranlarinda bilgi gosteren alanlar ile aksiyon alanlari zamanla birbirine karisabilir

## 2. Ana Ilkeler

Bu plani uygularken su kurallar degismeyecek:

- endpoint URL'leri korunacak
- gorsel redesign yapilmayacak
- ilk 4 hafta buyuk mimari kirilim olmayacak
- veritabani migration sadece zorunluysa yapilacak
- public API ve auth modelinde panel disi buyuk degisiklik yapilmayacak
- user dashboard gelir ve musteri akislarina etkisi nedeniyle admin panelden once ele alinacak

## 3. Hedeflenen Son Durum

6 hafta sonunda su tablo hedeflenir:

- user dashboard'ta search, unlock, export ve settings akislari okunabilir, tekrar edilebilir ve hata durumlari acik olur
- admin panelde users, refunds, webhooks, queues, health ve backups ekranlari operasyonel arac gibi calisir
- frontend tarafinda hata parse, loading ve refresh davranisi ortaklasir
- backend tarafinda dashboard/admin endpoint'leri daha tutarli cevap verir
- buyuk component'ler mantiksal parcalara ayrilir
- kritik akislar icin otomasyon ve manuel smoke test listesi netlesir

## 4. Fazlara Gore Ayrintili Plan

## Hafta 1 - Kritik Akis Stabilizasyonu

### Ana hedef

- user dashboard ve admin panelde sessiz kirilan kritik akislari once gormek ve okunur hale getirmek

### User dashboard frontend

Ele alinacak alanlar:

- search baslatma ve hata gostermi
- unlock/enrichment ilerleme durumu
- export/visual export hata ve basari bildirimi
- settings sayfasinda profil/billing/security aksiyon bildirimi

Yapilacaklar:

- search, unlock, export ve settings icin loading/error/empty/retry durumlari ortak bir dil ile gosterilsin
- bir islem basarisiz oldugunda UI'da sadece generic "islem hatasi" yerine `message`, `code`, `status` okunabilsin
- unlock ve search tarafinda islem devam ederken kullaniciya ne oldugu daha net gosterilsin

### Admin frontend

Ele alinacak alanlar:

- users list
- refunds
- webhooks
- queues

Yapilacaklar:

- basarisiz mutasyonlarda tek tip hata bildirimi
- basarili mutasyonlarda ekranda net onay mesaji
- modal, confirm ve hata akislari benzer desenle calissin

### Backend

Yapilacaklar:

- `src/lib/api/responses.ts` panel endpoint'leri icin tek referans olmaya devam edecek
- dashboard ve admin route'larinda 401, 403, 409, 429 ve 500 durumlari ayni hata parse mantigina uygun hale getirilecek
- panel-sync ve admin sync endpoint'leri rate limit veya yetki sorunu yasadiginda acik hata dondurecek

### Kabul kriteri

- user dashboard'ta search, unlock, export ve settings akislarinda hata olursa UI ne oldugunu acikca gosterir
- admin users/refunds/webhooks ekranlarinda basarisiz aksiyonlar sessizce kaybolmaz

## Hafta 2 - Ortak Veri Katmani ve Fetch Standardi

### Ana hedef

- on yuz ile arka yuz arasindaki veri akisini belirginlestirmek

### User dashboard frontend

Yapilacaklar:

- `dashboard-api.ts` ana fetch giris noktasi olarak korunacak
- `DashboardDataProvider` sadece cache'e uygun verileri yonetecek
- local state + cache + manuel refetch cakisiyorsa fazlaliklar temizlenecek
- hangi veri `router.refresh`, hangisi manual fetch, hangisi polling ile geliyor netlestirilecek

### Admin frontend

Yapilacaklar:

- mevcut `adminMutationFetch` yapisina paralel bir read helper standardi tanimlanacak
- admin ekranlari icin read ve mutation fetch desenleri ayristirilacak
- step-up ve CSRF gerektiren mutasyonlar sadece admin mutation helper uzerinden gecsin

### Backend

Yapilacaklar:

- listing endpoint'leri icin limit, offset, query ve envelope davranislari not edilecek
- sync endpoint'leri veri tasiyan endpoint'e donusturulmeyecek; yalniz versiyon/invalidasyon gorevi gorecek

### Kabul kriteri

- user dashboard veri akisi net olur: `UI -> dashboard-api -> /api/dashboard -> action -> Prisma`
- admin veri akisi net olur: `UI -> admin fetch helper -> /api/admin -> lib/admin -> Prisma`

## Hafta 3 - User Dashboard Async Akis Temizligi

### Ana hedef

- sync ve async akislarin ayni ekranda daha guvenli calismasi

### Odak moduller

- search
- jobs
- stream-search
- unlock/enrichment
- export/visual export
- search history/report

### Frontend yapilacaklar

- search sonucu iki moda ayrilsin: aninda veri veya job sonucu
- job tabanli akislar ortak state modeli ile yonetilsin:
  - `idle`
  - `loading`
  - `job_pending`
  - `partial_live`
  - `success`
  - `error`
- polling + SSE bir arada kullanilan yerlerde duplicate merge ve stale state riski azaltılsin
- history secimi, report detail ve load-more davranisi daha ongorulebilir hale getirilsin

### Backend yapilacaklar

- `search`, `jobs`, `stream-search`, `unlock`, `export`, `visual-export` endpoint'leri ayni sozlesme mantigina yaklastirilsin
- job sonucu tarafinda asgari alanlar sabitlensin:
  - `status`
  - `result`
  - `progress`
  - `error`
  - `code`
- unlock iptal/refund ve failed job davranislari frontend'in ayirt edebilecegi hale getirilsin

### Kabul kriteri

- search job'a dusse bile UI beklenen sekilde takip eder
- SSE kesilirse polling ile akis devam eder
- unlock ilerlemesi ve sonuc birlestirme mantigi kararsiz hale gelmez

## Hafta 4 - Admin Panel Operasyon Guveni

### Ana hedef

- admin ekranlarini "bilgi gosteren panel" olmaktan cikarip "guvenli operasyon araci" haline getirmek

### Odak alanlar

- users
- refunds
- webhooks
- queues/health
- backups

### Frontend yapilacaklar

- create, tier change, delete, ban, impersonate gibi users mutasyonlari ayni onay + step-up akisi ile calissin
- refunds ve webhooks ekranlarinda tablo, detay ve aksiyon dili tutarli olsun
- queues/health/backups ekranlarinda sadece bilgi gosteren alan ile islem yapan alan ayrik gorunsun

### Backend yapilacaklar

- admin mutasyonlarinda capability, CSRF ve step-up kontrolleri ayni standart ile gozden gecirilsin
- users, refunds, webhooks ve backups endpoint'lerinde hata kodlari daha tutarli olsun
- admin sync endpoint'leri sayfa bazli kullanilsin; tum paneli gereksiz refresh etmeyecek duzende kalsin

### Kabul kriteri

- kritik admin aksiyonunda "ne oldu / neden olmadi" anlasilir
- yetkisiz, CSRF eksik ve step-up gerekli durumlari birbirinden ayri okunur

## Hafta 5 - Backend Sadelestirme ve Sozlesme Sabitleme

### Ana hedef

- route handler, action ve servis katmanlari arasindaki daginik kurallari azaltmak

### Backend yapilacaklar

- dashboard tarafinda route -> action -> lib zincirindeki tekrar eden auth/validation mantiklari gozden gecirilecek
- admin tarafinda route -> lib/admin read/mutation ayrimi belirginlestirilecek
- ortak response type'lari ve panel hata sekilleri tip seviyesinde toplanacak
- audit log gerektiren admin mutasyonlari listelenecek ve eksikler backlog'a yazilacak

### Frontend yapilacaklar

- hata parse mantigi tek yerde toplanacak
- basari bildirimi ve mutation sonrasi refresh davranisi tek kuralla ilerleyecek
- string arayarak hata yakalama azaltılacak, tipli alan kullanimi artacak

### Kabul kriteri

- yeni endpoint ekleyen kisi hangi helper ve hangi cevap seklini kullanacagini dusunmeden secebilir
- frontend ve backend arasinda response sozlesmesi daha acik hale gelir

## Hafta 6 - Kucuk Refactor, Test ve Sertlestirme

### Ana hedef

- buyuk dosyalari mantiksal olarak bolmek ve regresyon riskini dusurmek

### Frontend yapilacaklar

Parcalanmasi hedeflenen alanlar:

- `DashboardClient`
- `src/app/dashboard/leads/page.tsx`
- `SettingsClient`
- `UsersListClient`

Bolme ilkesi:

- gorsel bolme degil, mantiksal bolme
- tablo state
- filtre state
- dialog/mutation state
- job/progress takip state
- utility/helper state

### Backend yapilacaklar

- jobs, sync, mutation ve listing endpoint'leri icin yuksek degerli testler eklenecek
- manuel smoke test listesi yazili hale getirilecek
- runbook'e panel bazli kontrol listesi eklenecek

### Kabul kriteri

- buyuk dosyalara dokunmak daha az riskli hale gelir
- temel panel regresyonlari test ile yakalanabilir

## 5. Standartlastirilacak Teknik Kurallar

## Frontend kurallari

- loading/empty/error/retry dilleri panel genelinde benzer olacak
- `router.refresh` yalniz server-render veri bagli ekranlarda kullanilacak
- saf client fetch ekranlarinda gereksiz tam refresh azaltılacak
- mutation sonrasi state guncellemesi ya yerel olarak ya server refresh ile yapilacak; ikisi ayni anda gereksiz kullanilmayacak
- background is gorunen her yerde kullaniciya islem durumu acik gosterilecek

## Backend kurallari

- dashboard ve admin endpoint'leri mevcut URL'leri koruyacak
- `jsonError`, `jsonErrorFromUnknown`, `jsonUnauthorized`, `jsonForbidden`, `jsonConflict`, `jsonRateLimited` ana cevap dili olacak
- sync endpoint'leri asgari olarak:
  - `ok`
  - `version`
  - `polledAt`
- job endpoint'leri asgari olarak:
  - `status`
  - `result`
  - `progress`
  - `error`
  - `code`

## 6. Test ve Kontrol Plani

## Manuel smoke test

User dashboard:

- login
- search sync sonuc
- search job sonucu
- unlock + enrichment ilerleme
- export
- visual export
- settings profil/sifre/2FA akislarinin acilmasi

Admin:

- users list
- user detail
- tier degistirme
- ban veya delete
- refund onay/red
- webhook listeleme ve replay
- queues/health/backups erisimi

## Otomasyon hedefleri

- dashboard search route contract testleri
- jobs route ve stream-search testleri
- unlock duplicate charge ve progress testleri
- admin users mutasyon testleri
- admin refunds mutasyon testleri
- admin queues/flags/backups smoke testleri

## 7. Uygulama Sirasi

Gercek uygulama sirası su olmali:

1. ortak hata ve response dili
2. user dashboard kritik akislar
3. admin kritik mutasyonlar
4. fetch/sync standardizasyonu
5. job/sse/polling temizligi
6. buyuk component parcasi ve test

Bu siralama degistirilmemeli; aksi halde gorsel duzen veya refactor ile zaman kaybedilirken kritik production riskleri acik kalir.

## 8. Yapilmamasi Gerekenler

Bu plan sirasinda asagidakiler ertelenmelidir:

- panel redesign
- tema yenileme
- repo bolme
- admin ve user paneli icin ayri frontend tasima
- buyuk veritabani migration
- yeni buyuk ozellik ekleme

## 9. Basari Kriteri

Plan basarili sayilacaksa:

- user dashboard kritik akislarda sessiz hata kalmayacak
- admin panel operasyon aksiyonlarinda neden-sonuc net olacak
- polling + SSE birlikte calisan akislar kararsiz davranmayacak
- endpoint cevap sekilleri daha tahmin edilebilir olacak
- sonraki muhendis degisiklige nereden baslayacagini daha kolay bulacak

## 10. Kisa Ozet

Bu plan "her seyi yeniden yap" plani degildir.

Bu plan:

- once user dashboard kritik akislarini saglama alma
- sonra admin operasyon guvenini artirma
- ardindan ortak fetch, response ve state mantigini sadeleştirme
- en sonda buyuk dosyalari parcalayip testleri guclendirme

mantigi ile ilerler.

Dogru uygulandiginda urun yayinda kalir, destek yukunu azaltir ve sonraki refactor'lari daha guvenli hale getirir.
