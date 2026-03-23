# Domainli Production Mimarisi

Bu belge, domain geldiginde sistemin nasil calisacagini uc noktasina kadar aciklar.

Bu repo icin hedef mimari su:

- landing/marketing sitesi Vercel'de calisir
- gercek uygulama, auth, dashboard, admin ve API akislari VPS'te calisir
- Redis, Postgres, worker ve Python scraper public internete acilmaz

Kisa cevap:

- `zakrom.com` veya `www.zakrom.com` = Vercel landing
- `app.zakrom.com` = VPS uzerindeki gercek uygulama

Bu ayrim dogru yapildiginda:

- marketing ve SEO Vercel hizindan faydalanir
- auth, dashboard, queue ve scraper akislari stateful backend uzerinde stabil calisir
- ileride "ana yuk" daha guclu bir sunucuya tasinmak istendiginde sadece `app` origin'i tasinmis olur

## 1. Hedef Mimari

```mermaid
flowchart LR
  U["User Browser"] --> L["zakrom.com / www (Vercel)"]
  U --> A["app.zakrom.com (Nginx -> Next.js App)"]
  A --> DB["Postgres (private)"]
  A --> R["Redis (private)"]
  A --> W["BullMQ Worker"]
  W --> R
  W --> DB
  W --> P["Python Scraper (private)"]
  A --> S["Stripe"]
  S --> A
```

Bu diyagramdaki public kapilar sadece sunlar olmali:

- `https://zakrom.com`
- `https://www.zakrom.com` veya bunun root'a yonlendirilmis hali
- `https://app.zakrom.com`

Public olmamasi gerekenler:

- `:3001`
- `:8000`
- `:5432`
- `:6379`

## 2. Domain Haritasi

Onerilen map:

| Amac | Onerilen domain | Nerede calisir | Not |
| --- | --- | --- | --- |
| Landing | `zakrom.com` | Vercel | Ana vitrin, SEO sayfalari |
| Opsiyonel landing alias | `www.zakrom.com` | Vercel | Root'a veya `www`'ye redirect edilir |
| App | `app.zakrom.com` | VPS | Login, signup, dashboard, admin, API |
| API | Ayrica gerekmez | VPS | Next.js route'lari zaten `app.zakrom.com/api/*` altinda |
| Stripe webhook | Ayrica gerekmez | VPS | `https://app.zakrom.com/api/webhooks/stripe` |

Bu projede ayri `api.zakrom.com` zorunlu degildir. Cunku:

- auth route'lari app icindedir
- dashboard route'lari app icindedir
- internal API route'lari app origin'i altinda yasayabilir

Ne zaman ayri `api` subdomain dusunulur:

- mobil istemci ayrilacaksa
- public API agirlasacaksa
- rate limit, WAF veya edge policy farklilastirilacaksa

Bugunku ihtiyac icin gerekli degildir.

## 3. "Sorun Neydi?" Bolumu

Bu projenin en kritik konusu iki farkli origin'in birbirine karismamasidir:

- `NEXT_PUBLIC_SITE_URL` = Vercel landing origin'i
- `NEXT_PUBLIC_APP_URL` = gercek uygulama origin'i
- `APP_URL` = gercek uygulama origin'i
- `NEXTAUTH_URL` = gercek uygulama origin'i

Dogru mantik:

- SEO, canonical, sitemap, marketing metadatasi `SITE_URL` kullanir
- login, signup, upgrade, dashboard, auth callback ve odeme donusleri `APP_URL` kullanir

Yanlis mantik:

- "App adresi yoksa site adresine dus" davranisi

Bu yanlis mantik oldugunda kullanici:

- login'e tiklar ama landing origin'inde kalir
- auth callback yanlis yere duser
- cookie ve session davranisi sasirir
- bazen 404, bazen beklenmeyen yonlendirme gorur

Bu repo artik su prensiple calismalidir:

- marketing link helper'lari sadece app origin'ine bakar
- site origin'i app fallback'i olamaz

## 4. DNS Kurulumu

DNS saglayicin Cloudflare, Namecheap, Porkbun, IHS veya benzeri olabilir. Kural degismez:

### 4.1 Landing DNS

Landing Vercel'de ise Vercel proje panelinde sana verdigi kayitlari kullan.

Genel mantik:

1. `zakrom.com` Vercel project'e baglanir
2. `www.zakrom.com` ayni project'e baglanir
3. hangisini canonical secmek istiyorsan digerini ona redirect edersin

Pratik onerim:

- canonical = `https://zakrom.com`
- `https://www.zakrom.com` -> `https://zakrom.com`

Not:

- Vercel'in tam DNS kayit degerleri zaman icinde degisebilir
- bu yuzden sabit IP ezberlemek yerine Vercel domain panelinin verdigi degerleri kullan

### 4.2 App DNS

`app.zakrom.com` dogrudan VPS public IP'sine gitmelidir.

Tipik kayit:

```text
Type: A
Name: app
Value: YOUR_VPS_PUBLIC_IP
TTL: Auto veya 300
```

IPv6 varsa:

```text
Type: AAAA
Name: app
Value: YOUR_VPS_IPV6
TTL: Auto veya 300
```

### 4.3 DNS Kesim Stratejisi

Guvenli cutover icin:

1. Domain gelmeden once env'leri hazirla
2. SSL kur
3. internal health check'leri gec
4. DNS kaydini ac
5. public test yap

DNS TTL'i ilk geciste kisa tutulabilir:

- `300` saniye makul

Her sey stabil olduktan sonra TTL arttirilabilir.

## 5. SSL / HTTPS

### 5.1 Landing Tarafi

Landing Vercel'de ise SSL'i Vercel halleder.

Senin kontrol etmen gereken:

- domain dogrulandi mi
- certificate issue edildi mi
- canonical URL `https` mi

### 5.2 App Tarafi

VPS uzerinde `app.zakrom.com` icin HTTPS zorunludur.

Neden:

- auth cookie guvenli calissin
- NextAuth callback karismasin
- Stripe redirect ve webhook guvenli olsun
- kullanici tarayicida "guvensiz" uyarisi almasin

Tipik yontem:

- Nginx
- Certbot / Let's Encrypt

Hedef:

- `http://app.zakrom.com` -> `https://app.zakrom.com`
- `https://app.zakrom.com` -> Nginx -> `127.0.0.1:3001`

## 6. Trafik Akisi

### 6.1 Landing Sayfasi Acildiginda

1. Kullanici `https://zakrom.com` aciyor
2. Icerik Vercel'den geliyor
3. SEO, canonical ve Open Graph linkleri `NEXT_PUBLIC_SITE_URL` baz aliyor
4. "Sign in", "Start free", "Upgrade" gibi butonlar `NEXT_PUBLIC_APP_URL` baz aliyor

Burada landing'in app API'sine browser'dan dogrudan fetch atmasi gerekmez.

En temiz model:

- landing sadece yonlendirir
- is mantigi app origin'inde calisir

Bu sayede CORS ihtiyaci da buyuk olcude ortadan kalkar.

### 6.2 Login / Signup Akisi

1. Kullanici landing'den `https://app.zakrom.com/auth/signin` veya `signup` sayfasina gider
2. Auth islemi app origin'inde calisir
3. Session cookie app domain'i icin yazilir
4. Kullanici dashboard'a yonlenir

Onemli not:

- Cookie'yi tum root domaine yaymak zorunda degilsin
- host-only cookie genelde daha guvenlidir
- landing session okumasa da olur; landing sadece app'e link versin yeter

Bu modelde kullanici `zakrom.com` -> `app.zakrom.com` gecisi yaptiginda sorun olmaz.
Ikisi ayni ust domain altinda oldugu icin tarayici bunlari ayni "site" ailesinde gorur.

### 6.3 Dashboard Search Akisi

1. Kullanici `app.zakrom.com/dashboard` uzerinde arama yapar
2. Next.js app API route'una gider
3. App Redis / DB / worker ile konusur
4. Gerekiyorsa job kuyruga yazilir
5. Worker kuyrugu alir
6. Worker Python scraper ile konusur
7. Sonuc DB/Redis'e yazilir
8. Browser polling veya SSE ile sonucu gorur

Burada Vercel devrede degildir.

Landing saglikliyken search bozuluyorsa, sorun genelde landing degil su katmanlardan biridir:

- app web
- Redis
- worker
- Python scraper
- DB

### 6.4 Export / Unlock Akisi

1. Kullanici app domain'inde export baslatir
2. Kredi dusumu app tarafinda yapilir
3. Export job kuyruga gider
4. Worker dosyayi hazirlar
5. Sonuc yine app UI icinde gorulur

Bu akis da VPS tarafinin sorumlulugudur.

### 6.5 Stripe Akisi

Stripe tarafinda 2 farkli yol vardir:

- browser redirect'leri
- webhook cagirilari

#### Redirect

Checkout success/cancel URL'leri app domain'ine donmelidir:

- `https://app.zakrom.com/dashboard/settings?...`

#### Webhook

Stripe Dashboard'da webhook endpoint'i app domain'ini gostermelidir:

- `https://app.zakrom.com/api/webhooks/stripe`

Burada landing domain'i kullanilmaz.

Neden:

- billing mantigi app tarafindadir
- DB update, tier upgrade, kredi yazma islemleri app backend'inde olur

## 7. Vercel Kurulumu

Bu repo icin Vercel projesi sadece landing/marketing gorevi gormelidir.

### 7.1 Vercel Domainleri

Vercel project'e su domainleri ekle:

- `zakrom.com`
- `www.zakrom.com`

Redirect karari:

- ya `www` -> root
- ya root -> `www`

Tek canonical sec.

### 7.2 Vercel Env

Vercel landing env minimum:

```env
NEXT_PUBLIC_SITE_URL=https://zakrom.com
NEXT_PUBLIC_APP_URL=https://app.zakrom.com
```

Anlami:

- `SITE_URL` = bu Vercel projesinin kendi public origin'i
- `APP_URL` = login/signup/dashboard'a giden origin

Server-side gizli bilgileri landing projesine tasimak gerekmez:

- DB sifresi
- Redis URL
- SMTP sifresi
- Stripe secret

Bunlar landing projesine konulmamalidir.

### 7.3 Vercel'de Ne Olmamali

Landing projesinde su mantigi calistirmamaya calis:

- agir dashboard API
- worker
- Redis queue orchestration
- Python scraper

Bu proje Vercel'de sadece landing olarak daha sagliklidir.

## 7.4 Landing Sonradan Yeniden Tasarlanacaksa

Bu projede landing sonradan baska biri tarafindan tekrar tasarlanabilir.
Bu normaldir ve mevcut mimari bunu destekler.

Senin istedigin model su:

- backend ayni kalir
- admin dashboard ayni kalir
- user dashboard ayni kalir
- Redis, DB, worker ve Python scraper ayni kalir
- sadece landing sayfalari degisir

Yani sistemin "is yapan" tarafi degismez.
Sadece vitrin degisir.

Bu senaryoda degismeyenler:

- `app.zakrom.com`
- VPS env
- Stripe webhook endpoint
- admin/auth/dashboard route'lari
- kredi, billing, search, export ve worker akislari

Bu senaryoda degisebilecek kisim:

- root landing sayfasi
- pricing / about / features / guides gibi marketing sayfalari
- component tasarimi
- hero, CTA, layout, animasyon, typography

Kisa kural:

- `zakrom.com` tarafi yeniden tasarlanabilir
- `app.zakrom.com` tarafi urunun calisan motorudur, ayni kalir

## 7.5 Landing Baska Bir Pack veya Template'ten Gelecekse

Landing pack'ten veya baska bir repo'dan alinacaksa da kural degismez.

Yapilacak sey:

1. Landing sayfalarini bu repo icine cekersin
2. marketing route'larini yeni tasarimla degistirirsin
3. Vercel deploy alirsin
4. `zakrom.com` yine Vercel'e bakar
5. `app.zakrom.com` yine VPS'e bakar

Bu noktada "iki tarafin env'i dogru ayrildigi surece" sistem bozulmaz.

Yani:

- Vercel landing yeni tasarimi yayinlar
- VPS app ayni backend ile calismaya devam eder

## 7.6 Ayni Repo, Iki Ayrı Yayin Hedefi

Bu repo tek olabilir.
Ama yayin hedefleri iki farkli yer olabilir:

- ayni repo -> Vercel landing deploy
- ayni repo -> VPS app deploy

Bu kotu bir model degildir.
Hatta bu senaryoda gayet mantiklidir.

Cunku deploy hedefleri farklidir:

- Vercel root domain icin landing verir
- VPS `app` subdomain icin urunu verir

Bu yuzden ayni repoda su ayrim korunmalidir:

- landing kodu = marketing deneyimi
- app kodu = auth, dashboard, admin, API

## 7.7 Landing Guncellenince Ne Olur, Ne Olmaz

Landing guncellemesi yayinlandiginda sunlar olur:

- `zakrom.com` yeni gorunume gecer
- SEO ve marketing sayfalari yenilenir
- CTA butonlari yine `app.zakrom.com`'a gider

Landing guncellemesi yayinlandiginda sunlar olmamali:

- `NEXTAUTH_URL` degismemeli
- webhook endpoint degismemeli
- admin panel domain'i degismemeli
- dashboard domain'i degismemeli
- DB/Redis/worker topolojisi degismemeli

Yani landing redesign, backend migration degildir.

## 7.8 Landing Tasarimini Entegre Eden Kisi Icin Kurallar

Landing'i kim getirirse getirsin, su kurallari bozmasin:

- login butonlari `NEXT_PUBLIC_APP_URL` kullanmali
- signup butonlari `NEXT_PUBLIC_APP_URL` kullanmali
- upgrade / get started / start free CTA'lari `NEXT_PUBLIC_APP_URL` kullanmali
- canonical / sitemap / SEO metadatasi `NEXT_PUBLIC_SITE_URL` kullanmali
- landing tarafinda DB, Redis, SMTP, Stripe secret gibi server secret'lari kullanilmamali
- landing tarafinda admin/dashboard mantigi yeniden yazilmamali

En onemli cizgi:

- `SITE_URL` = vitrin
- `APP_URL` = islem

Bu ayrim korunursa pack'ten gelen yeni landing sisteme rahat oturur.

## 7.9 Landing-Icerikli Release Akisi

Sadece landing degisti diyelim.
Bu durumda onerilen akış:

1. Yeni landing kodunu repoya al
2. Buton/link helper'larini kontrol et
3. Vercel env'i kontrol et
4. Preview linkte landing'i test et
5. Root domain publish et
6. `app.zakrom.com` tarafina dokunma

Yani landing release icin VPS restart zorunlu degildir.

VPS ancak su durumlarda tekrar deploy edilir:

- app route'lari degistiyse
- auth/billing/search/export mantigi degistiyse
- worker veya scraper tarafi degistiyse
- env veya server config degistiyse

## 7.10 Bu Senaryoda Gerekli Env Ayrimi

Landing pack'ten gelse bile env mantigi ayni kalir.

### Vercel

```env
NEXT_PUBLIC_SITE_URL=https://zakrom.com
NEXT_PUBLIC_APP_URL=https://app.zakrom.com
```

### VPS

```env
NEXTAUTH_URL=https://app.zakrom.com
APP_URL=https://app.zakrom.com
NEXT_PUBLIC_APP_URL=https://app.zakrom.com
NEXT_PUBLIC_SITE_URL=https://zakrom.com
```

Bu ayrim sayesinde:

- landing nereye deploy edilirse edilsin root domain dogru calisir
- app nereye deploy edilirse edilsin login/dashboard/admin dogru calisir
- biri degisirken digeri bozulmaz

## 8. VPS Kurulumu

### 8.1 App Domain Env

VPS production env mantigi:

```env
NEXTAUTH_URL=https://app.zakrom.com
APP_URL=https://app.zakrom.com
NEXT_PUBLIC_APP_URL=https://app.zakrom.com
NEXT_PUBLIC_SITE_URL=https://zakrom.com
PYTHON_SERVICE_URL=http://127.0.0.1:8000
REDIS_URL=redis://127.0.0.1:6379
DATABASE_URL=postgresql://...@127.0.0.1:5432/zakrom
```

Okuma anahtari:

- `NEXTAUTH_URL` = auth callback ve session mantigi icin app origin'i
- `APP_URL` = uygulamanin gercek public origin'i
- `NEXT_PUBLIC_APP_URL` = browser'in app linkleri icin kullanacagi origin
- `NEXT_PUBLIC_SITE_URL` = landing canonical/SEO origin'i

### 8.2 Public Port Politikasi

Disariya sadece su portlar acik olsun:

- `80`
- `443`

Disariya acik olmamasi gerekenler:

- `3001`
- `8000`
- `5432`
- `6379`

Not:

- web prosesinin `0.0.0.0` bind etmesi tek basina problem degildir
- ama firewall ve security group dis erisimi `80/443` ile sinirlamalidir
- daha siki model istersen web'i `127.0.0.1` bind ederek de calistirabilirsin

### 8.3 Nginx Rolü

Nginx'in gorevi:

- domain'i terminate etmek
- SSL'i handle etmek
- `app.zakrom.com` isteklerini icerde `127.0.0.1:3001`e iletmek
- websocket/upgrade header'larini iletmek

HTTP tarafinda hedef akil su:

```text
Internet -> Nginx 443 -> Next.js app 3001
```

### 8.4 Nginx Domain Config Ornegi

Asagidaki blok mantik ornegidir. Gercek cert yollarini sunucuna gore guncelle:

```nginx
server {
    listen 80;
    listen [::]:80;
    server_name app.zakrom.com;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl http2;
    listen [::]:443 ssl http2;
    server_name app.zakrom.com;

    ssl_certificate /etc/letsencrypt/live/app.zakrom.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/app.zakrom.com/privkey.pem;

    client_max_body_size 25m;

    location / {
        proxy_pass http://127.0.0.1:3001;
        proxy_http_version 1.1;
        proxy_buffering off;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_read_timeout 300s;
        proxy_send_timeout 300s;
    }
}
```

### 8.5 PM2 / Proses Rolleri

VPS uzerinde tipik prosesler:

- `zakrom-web`
- `zakrom-worker`
- `zakrom-python`
- opsiyonel local proxy

Public istekleri sadece `zakrom-web` alir.

`worker` ve `python` kullaniciya dogrudan cevap vermez; bunlar ic servislerdir.

## 9. Cookie ve Auth Davranisi

Bu bolum domainli kurulumdaki en kritik yerlerden biridir.

### 9.1 Dogru Senaryo

Kullanici:

1. `zakrom.com` uzerinde landing'i gorur
2. "Sign in" butonuna basar
3. `app.zakrom.com/auth/signin` acilir
4. login olur
5. session cookie `app.zakrom.com` icin yazilir
6. dashboard acilir

Bu model sagliklidir.

### 9.2 Neden Landing Cookie Gormek Zorunda Degil

Cunku landing'in gorevi:

- vitrin olmak
- kullaniciyi app'e yonlendirmek

Landing'in gorevi degil:

- dashboard session'ini yonetmek
- admin state tutmak

Bu ayrim sade ve guvenlidir.

### 9.3 En Siki Kural

Su ifadeyi asla bozma:

- `NEXTAUTH_URL` landing domain'i olamaz

Auth sayfalari `app` origin'inde ise, `NEXTAUTH_URL` da `app` origin'i olmak zorundadir.

## 10. SEO ve Canonical Davranisi

SEO sayfalari:

- root landing
- pricing
- guides
- solutions
- legal sayfalar

Bunlar `NEXT_PUBLIC_SITE_URL` baz alarak canonical ve sitemap uretmelidir.

Bu sayede:

- Google landing'i indexler
- dashboard sayfalari marketing sayfasi gibi indexlenmeye calisilmaz

Istenen model:

- indexlenen sayfalar = landing origin'i
- uygulama sayfalari = app origin'i

## 11. Stripe ve Billing Detayi

### 11.1 Success / Cancel URL

Odeme bittiğinde kullanici landing'e degil, app'e donmelidir.

Dogru:

- `https://app.zakrom.com/dashboard/settings?success=true`

Yanlis:

- `https://zakrom.com/...`

### 11.2 Webhook URL

Stripe server'dan server'a cagrilir.

Bu endpoint public HTTPS olmalidir:

- `https://app.zakrom.com/api/webhooks/stripe`

Webhook route'unda:

- body bozulmamali
- reverse proxy ham body'yi kirpmamali
- basic auth araya girmemeli

### 11.3 Domain Degisirse Ne Guncellenir

Domain veya app subdomain degisirse:

- Stripe success URL
- Stripe cancel URL
- Stripe webhook endpoint
- `NEXTAUTH_URL`
- `APP_URL`
- `NEXT_PUBLIC_APP_URL`

birlikte kontrol edilmelidir.

## 12. E-posta Linkleri

Bu projede auth akislari app origin'inde oldugu icin:

- email verification
- sifre sifirlama
- two-factor verify link/flow

gibi kullaniciyi oturum tarafina goturen baglantilar app origin'ine gitmelidir.

Yani mantik yine ayni:

- landing = bilgi
- app = islem

## 13. Domain Geldiginde Yapilacak Adimlar

Sifirdan en dogru sira:

### Adim 1

Canonical domain kararini ver:

- `zakrom.com` mu canonical
- `www.zakrom.com` mu canonical

### Adim 2

App subdomain'ini sec:

- onerilen `app.zakrom.com`

### Adim 3

Vercel projesine landing domainlerini ekle.

### Adim 4

DNS'te `app` kaydini VPS'e yonlendir.

### Adim 5

VPS'te SSL sertifikasini kur.

### Adim 6

VPS env'i domainli hale getir:

```env
NEXTAUTH_URL=https://app.zakrom.com
APP_URL=https://app.zakrom.com
NEXT_PUBLIC_APP_URL=https://app.zakrom.com
NEXT_PUBLIC_SITE_URL=https://zakrom.com
```

### Adim 7

Vercel env'i domainli hale getir:

```env
NEXT_PUBLIC_SITE_URL=https://zakrom.com
NEXT_PUBLIC_APP_URL=https://app.zakrom.com
```

### Adim 8

Deploy et.

### Adim 9

Smoke test calistir.

## 14. Smoke Test Listesi

Public test:

```bash
curl -I https://zakrom.com
curl -I https://www.zakrom.com
curl -I https://app.zakrom.com
```

VPS ic test:

```bash
curl -I http://127.0.0.1:3001
curl http://127.0.0.1:8000
redis-cli ping
pm2 status
```

Browser test:

1. Landing aciliyor mu
2. Landing'den "Sign in" `app` subdomain'ine gidiyor mu
3. Login calisiyor mu
4. Dashboard search sonuc veriyor mu
5. Export calisiyor mu
6. Admin aciliyor mu
7. Stripe checkout donus URL'i dogru mu

## 15. Sorun Olursa Neye Bakilir

### Belirti: Landing aciliyor ama login yanlis yere gidiyor

Muhtemel sebep:

- `NEXT_PUBLIC_APP_URL` eksik veya yanlis

### Belirti: Canonical / sitemap yanlis domain basiyor

Muhtemel sebep:

- `NEXT_PUBLIC_SITE_URL` eksik veya yanlis

### Belirti: Login oluyor ama callback yanlis adrese donuyor

Muhtemel sebep:

- `NEXTAUTH_URL` yanlis

### Belirti: Stripe odemeden sonra yanlis sayfaya donuyor

Muhtemel sebep:

- checkout success/cancel URL yanlis
- `NEXTAUTH_URL` veya `APP_URL` yanlis

### Belirti: Landing saglam ama dashboard search bozuk

Muhtemel sebep:

- worker down
- Redis down
- Python scraper down
- DB sorunu

### Belirti: App aciliyor ama export bozuk

Muhtemel sebep:

- worker kuyrugu almiyor
- Redis iletisim sorunu
- Python veya dosya uretimi tarafinda hata var

### Belirti: Auth 404 veya beklenmeyen yonlendirme

Muhtemel sebep:

- app/site origin karismasi
- yanlis redirect helper
- `NEXTAUTH_URL` landing domain'ine ayarlanmis

## 16. Guvenlik Notlari

En minimum guvenlik kurali:

- sadece `80/443` public
- DB/Redis/Python internal
- landing projesinde server secret tutma
- app ve Stripe webhook sadece HTTPS
- firewall/security group ile `3001`, `8000`, `5432`, `6379` kapali

Cloudflare kullaniliyorsa:

- origin IP gizleme faydali olabilir
- ama webhook ve real IP header davranisini dikkatli test et
- anti-bot kurallari Stripe webhook'u kazara bloklamamali

## 17. Daha Iyi Sunucuya Tasinma Senaryosu

Bu mimarinin en guzel yani tasimayi kolaylastirmasidir.

Yarin ana yuk daha guclu bir sunucuya alinacaksa:

1. yeni VPS hazirlanir
2. app stack yeni sunucuda ayağa kaldirilir
3. `app.zakrom.com` DNS kaydi yeni IP'ye alinir
4. landing Vercel tarafina dokunulmaz

Yani tum sistemi degistirmek yerine sadece `app` tarafi tasinmis olur.

Bu da operasyon riskini ciddi azaltir.

## 18. Bu Proje Icin Nihai Oneri

Bu repo icin en saglikli final durum:

- `zakrom.com` = Vercel landing
- `www.zakrom.com` = redirect veya alias
- `app.zakrom.com` = VPS app
- internal servisler = private network / localhost

Env ozeti:

### Vercel

```env
NEXT_PUBLIC_SITE_URL=https://zakrom.com
NEXT_PUBLIC_APP_URL=https://app.zakrom.com
```

### VPS

```env
NEXTAUTH_URL=https://app.zakrom.com
APP_URL=https://app.zakrom.com
NEXT_PUBLIC_APP_URL=https://app.zakrom.com
NEXT_PUBLIC_SITE_URL=https://zakrom.com
PYTHON_SERVICE_URL=http://127.0.0.1:8000
REDIS_URL=redis://127.0.0.1:6379
DATABASE_URL=postgresql://...@127.0.0.1:5432/zakrom
```

Tek cumlelik kural:

- "Site nerede tanitiliyor?" sorusunun cevabi `SITE_URL`
- "Kullanici nerede islem yapiyor?" sorusunun cevabi `APP_URL`

Bu ikisi karismazsa sistem temiz calisir.
