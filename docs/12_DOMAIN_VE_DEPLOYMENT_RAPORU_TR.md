# Domain ve Deployment Raporu

Bu belge su hedef yapiya gore hazirlanmistir:

- Ana domain sadece landing icin kullanilacak.
- Login, signup ve uygulama ayni subdomain altinda calisacak.
- Landing tarafinda backend olmayacak.
- Tum backend islemleri app tarafi icin ayri bir sunucuda calisacak.
- Frontend Vercel uzerinde, backend ise ayri bir sunucuda konumlanacak.

Bu hedef, mevcut kod tabanindaki monolith yapiyi daha net ikiye ayirir:

1. marketing/landing katmani
2. app + backend katmani

## 1. Onerilen Domain Topolojisi

Ornek domain:

- `example.com` -> landing
- `www.example.com` -> landing veya `example.com` yonlendirmesi
- `app.example.com` -> login, signup, dashboard ve uygulama arayuzu
- `api.example.com` -> backend API, auth API, webhook, SSE/job endpointleri

Onerilen final trafik akisi:

```text
Kullanici
  -> example.com            -> Vercel landing projesi
  -> app.example.com        -> Vercel app frontend projesi
  -> api.example.com        -> Ayri backend sunucusu
                                 -> PostgreSQL
                                 -> Redis
                                 -> Worker
                                 -> Python service
```

## 2. Alan Bazli Sorumluluklar

### Ana domain: landing

- Sadece pazarlama sayfalari, SEO, blog, pricing, FAQ, yasal sayfalar.
- Backend API route bulunmaz.
- Veritabani baglantisi bulunmaz.
- Auth mantigi bulunmaz.
- CTA butonlari `app.example.com` altina yonlenir.

Bu katman icin Vercel tam uyumludur ve static/ISR odakli calismasi tavsiye edilir.

### App subdomain: login + signup + app

- Giris, kayit, sifre sifirlama, email verify, 2FA ekranlari.
- Dashboard, leads, analytics, settings, admin gibi uygulama ekranlari.
- Frontend deployment Vercel uzerinde olur.
- Bu katman is mantigini kendisi tasimaz; backend API cagrisi yapar.

### Backend subdomain: ayri sunucu

- Auth API
- Kullanici yonetimi
- Dashboard verileri
- Search, enrichment, export, billing, webhook
- Redis queue ve worker operasyonlari
- Python scraper entegrasyonu

Mevcut repo baglaminda `PostgreSQL`, `Redis`, `BullMQ worker` ve `python-service` zaten ayri sunucu mantigina daha yakindir.

## 3. Mevcut Kod Tabaninin Durumu

Kod tabaninda bugun:

- landing, auth, dashboard ve API route'lari ayni Next.js uygulamasi icindedir
- `src/app/page.tsx` landing sayfasidir
- `src/app/auth/*` altinda signin/signup/forgot/reset akislari vardir
- `src/app/dashboard/*` altinda uygulama ekranlari bulunur
- `src/app/api/*` altinda backend endpoint'leri yer alir
- auth, middleware ve session yonetimi Next.js icinde calismaktadir

Bu nedenle mevcut yapi birebir hedef mimari degildir. Su anki sistem:

```text
Tek Next.js uygulamasi
  -> landing
  -> auth UI
  -> dashboard UI
  -> internal API
  -> public API
```

Hedef sistem ise:

```text
Landing frontend ayri
App frontend ayri
Backend ayri
```

## 4. Hedef Mimari Icin Onerilen Model

Bu ihtiyac icin en temiz model sunlardir:

### Model A - Net ayrimli yapi

- `example.com` = ayri landing projesi
- `app.example.com` = ayri app frontend projesi
- `api.example.com` = tum backend servisleri

Avantajlar:

- landing sifir backend ile sade ve hizli kalir
- app ile marketing tamamen ayrilir
- backend kaynaklari pazarlama trafiginden etkilenmez
- Vercel sadece frontend icin kullanilir

Dezavantajlar:

- mevcut monolith yapidan daha fazla refactor gerekir
- auth/session tasarimi yeniden ele alinmalidir

### Model B - Gecis icin hibrit yapi

- `example.com` = ayri landing projesi
- `app.example.com` = mevcut Next.js app
- backend agir isler ayri sunucuya tasinir

Avantajlar:

- daha hizli gecis
- auth ve dashboard tarafinda daha az kirilim

Dezavantajlar:

- app tarafinda hala bir miktar backend mantigi kalabilir
- "frontend Vercel, backend ayri sunucu" prensibi tam saf hale gelmez

Bu raporun hedefi acisindan onerilen yon Model A'dir. Ancak mevcut repo gercegine gore en risksiz gecis stratejisi Model B ile baslayip Model A'ya ilerlemektir.

## 5. Auth ve Session Tasarimi

Bu mimaride en kritik konu auth'tur.

Onerilen davranis:

- login/signup ekranlari `app.example.com` uzerinde acilir
- form submit `api.example.com` uzerindeki auth endpoint'lerine gider
- backend session cookie veya token uretir
- frontend protected veriyi `api.example.com` uzerinden ceker

Burada iki secenek vardir:

### Secenek 1 - Cookie tabanli oturum

- backend `HttpOnly`, `Secure` cookie set eder
- frontend fetch isteklerinde `credentials: include` kullanir
- `app.example.com` ile `api.example.com` arasinda dogru CORS tanimlanir

Bu model guvenlidir ama SSR/middleware kullanan Next.js yapilarinda cookie scope tasarimi dikkat ister.

### Secenek 2 - BFF veya session bridge

- `app.example.com` uzerinde ince bir BFF katmani olur
- BFF backend ile konusur
- frontend dogrudan backend detaylarini daha az bilir

Bu model mevcut NextAuth tabanli yapidan geciste daha az sarsicidir.

Karar:

- yeni proje sifirdan kuruluyorsa Secenek 1 daha temizdir
- mevcut repo evrilecekse kisa vadede Secenek 2 daha pratiktir

## 6. DNS ve Reverse Proxy Onerisi

DNS kayitlari:

- `example.com` -> Vercel
- `www.example.com` -> Vercel veya root yonlendirme
- `app.example.com` -> Vercel
- `api.example.com` -> backend sunucusunun public IP'si veya load balancer

Backend sunucusunda:

- Nginx veya Caddy kullanilabilir
- TLS sertifikasi `api.example.com` icin aktif olmali
- Python service dogrudan internete acilmamali
- PostgreSQL ve Redis private kalmali

Onerilen backend ic topoloji:

```text
api.example.com -> Nginx
                -> Node backend
                -> Worker
                -> Python service (localhost/internal)
                -> PostgreSQL (private)
                -> Redis (private)
```

## 7. API Ayrimi

Bu yapida endpoint aileleri su sekilde ayrilmalidir:

- `api.example.com/auth/*`
- `api.example.com/account/*`
- `api.example.com/dashboard/*`
- `api.example.com/admin/*`
- `api.example.com/v1/*`
- `api.example.com/webhooks/stripe`
- `api.example.com/jobs/*`
- `api.example.com/stream-search`
- `api.example.com/exports/*`

Landing tarafinda API route olmamasi gerektigi icin marketing formu gibi ihtiyaclar varsa iki yol vardir:

1. dis servis kullanmak
2. formu `api.example.com` uzerindeki public endpoint'e gondermek

Ama landing projesinin kendisi veritabani veya backend kodu barindirmamalidir.

## 8. CORS, Cookie ve Guvenlik Kurallari

Minimum guvenlik seti:

- sadece `https://app.example.com` origin'ine CORS izni ver
- `Access-Control-Allow-Credentials: true` sadece gerekiyorsa ac
- wildcard origin kullanma
- auth cookie'lerinde `HttpOnly`, `Secure`, uygun `SameSite` kullan
- CSRF korumasi app -> api akisinda aktif olmali
- webhook endpoint'leri ayrik korunmali
- admin endpoint'leri IP allowlist + role check ile ek korunmali

Ek not:

- landing domain ile auth cookie paylasmak gerekmez
- oturum sadece `app` ve gerekirse `api` tarafini ilgilendirir
- bu da saldiri yuzeyini azaltir

## 9. Vercel Acisindan Degerlendirme

### Landing projesi

- Vercel icin cok uygun
- SEO, hiz, global edge cache avantaji yuksek
- backend olmamasi nedeniyle maliyet ve operasyon daha dusuktur

### App frontend projesi

- Vercel uzerinde deploy edilebilir
- fakat backend bagimliligi net olarak `api.example.com`'a cikmalidir
- server action veya local API route kullanimi minimuma indirilmeli

Not:

Mevcut repo icinde `src/app/api/*` ve auth middleware oldugu icin bugunku haliyle uygulama "saf frontend" degildir. Bu nedenle app tarafi Vercel'e alinacaksa backend kodu ya tasinmali ya da ince BFF olarak tekrar konumlandirilmalidir.

## 10. Bu Repo Icin Gecis Etkisi

Mevcut kod tabaninda asagidaki alanlar ayristirma etkisine sahiptir:

- `src/app/page.tsx` ve marketing sayfalari -> landing projesine tasinabilir
- `src/app/auth/*` ve `src/app/dashboard/*` -> app frontend tarafinda kalabilir
- `src/app/api/*` -> backend servis projesine tasinmasi gerekir
- `src/auth.ts`, `src/auth.config.ts`, `src/proxy.ts` -> auth mimarisine gore yeniden tasarlanir
- `src/lib/prisma.ts`, `src/lib/redis.ts`, worker ve Python entegrasyonlari -> backend sunucusunda kalir

Ozellikle su alanlar kritik refactor ister:

- NextAuth bagimliligi
- route protection middleware
- server-side session okuma akislari
- Stripe webhook route'lari
- SSE/job polling endpoint'leri

## 11. Onerilen Faz Plani

### Faz 1

- landing sayfalarini ayri Vercel projesine ayir
- ana domaini landing'e bagla
- app'i `app.example.com` altina tasarla

### Faz 2

- backend endpoint'lerini ayri sunucuya tasima planini cikar
- DB, Redis, worker, Python service'i backend hostta standardize et
- `api.example.com` uzerinden endpoint katalogunu sabitle

### Faz 3

- app frontend'i backend'e HTTP tabanli bagla
- auth/session akisini yeni origin modeline gore guncelle
- CORS, cookie, CSRF ve webhook guvenligini sertlestir

### Faz 4

- monolith Next API route'larini kapat
- landing projesinde backend bagimliligini sifirla
- app tarafini sadece UI/BFF seviyesine indir

## 12. Sonuc

Bu gereksinime en uygun yapi sunudur:

- `example.com` sadece landing
- `app.example.com` login + signup + uygulama arayuzu
- `api.example.com` ayri backend sunucusu

Stratejik olarak bu yapi:

- landing performansini artirir
- deployment sorumluluklarini ayirir
- backend operasyonlarini daha kontrollu hale getirir
- worker, scraper, DB ve Redis gibi servisleri app katmaninda toplar

Ancak bu repo bugun monolith oldugu icin dogrudan tam ayrik mimariye gecis tek adimda degil, kontrollu bir migration ile yapilmalidir.

Bu nedenle teknik olarak en dogru yol:

1. once landing'i ayir
2. sonra backend'i `api` olarak ayir
3. en son auth/session ve Next API bagimliliklarini temizle

