# Production Go-Live

Bu belge ilk production kurulum ve sonraki release cutover adimlarini guncel haliyle toplar.

Domainli production topolojisi ve Vercel + VPS ayrimi icin ayri rehber:

- `deploy/DOMAIN_ARCHITECTURE_TR.md`

## 1. Local Hazirlik

Gerekli env taslaklarini olustur:

```bash
npm run prepare:production-env
```

Beklenen ciktilar:

- `deploy/env/.env.production.ready`
- `deploy/vps/.env.go-live`

Bu dosyalar repo'ya commit edilmemelidir.

## 2. Go-Live Oncesi Kontrol

Ozellikle sunlari dogrula:

- `NEXTAUTH_URL`
- `APP_URL`
- `NEXT_PUBLIC_APP_URL`
- `NEXT_PUBLIC_SITE_URL` eger landing/marketing Vercel veya farkli bir domaindeyse
- `AUTH_SECRET`
- `TOTP_ENC_KEY`
- `DATABASE_URL*`
- `REDIS_URL`
- `GOOGLE_PLACES_API_KEY`
- `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`
- `PYTHON_SERVICE_URL`
- `SMTP_USER`
- `SMTP_PASS`
- `STRIPE_SECRET_KEY`
- `STRIPE_WEBHOOK_SECRET`

Anti-bot icin CDN kullanmiyorsan:

```bash
SECURITY_ANTIBOT_TRUST_CDN_HEADERS=false
SECURITY_ANTIBOT_TRUST_X_FORWARDED_FOR=false
```

Landing Vercel'de ise ayri origin mantigi:

- `NEXTAUTH_URL`, `APP_URL`, `NEXT_PUBLIC_APP_URL` = app/dashboard/auth origin
- `NEXT_PUBLIC_SITE_URL` = Vercel landing origin

## 3. Release Arsivi

Ornek:

```bash
tar -czf zakrom-release.tar.gz \
  --exclude=.git \
  --exclude=node_modules \
  --exclude=.next \
  --exclude=.runtime \
  --exclude=python-service/.venv \
  .
```

## 4. Sunucuya Dosya Kopyalama

Sunucuya tipik olarak su dosyalar gider:

- `zakrom-release.tar.gz`
- `bootstrap-ubuntu.sh`
- `cutover-ubuntu.sh`
- hazir `production.env`

## 5. Ilk Kurulum

Sunucuda:

```bash
chmod +x /root/bootstrap-ubuntu.sh /root/cutover-ubuntu.sh
bash /root/bootstrap-ubuntu.sh
```

Bu adim makine hazirligi icin bir kez calisir.

## 6. Release Cutover

```bash
bash /root/cutover-ubuntu.sh
```

Beklenen sonuc:

- release `/opt/zakrom` altina acilir
- env baglanir
- Prisma migrate deploy calisir
- Next.js build alinir
- Python venv kurulur
- PM2 prosesleri ve Nginx aktif olur

## 7. Canli Sonrasi Kontrol Listesi

```bash
pm2 status
curl -I http://127.0.0.1:3001
curl http://127.0.0.1:8000
sudo nginx -t
redis-cli ping
```

Dis erisim kontrolu icin `localhost` yerine public IP/domain ile dogrula:

```bash
curl -I http://YOUR_PUBLIC_URL
```

## 7.1 Hizli Restart

Tekrar release acmadan sadece servisleri guncellemek veya yeniden baslatmak icin:

```bash
chmod +x /opt/zakrom/deploy/vps/restart-ubuntu.sh
sudo APP_DIR=/opt/zakrom ENV_FILE=/etc/zakrom/production.env /opt/zakrom/deploy/vps/restart-ubuntu.sh
```

Bu script:

- production env'i tekrar yukler
- PM2 process'lerini `--update-env` ile yeniden baslatir
- Nginx config test edip reload eder
- ic health check yapar
- public URL'i ayrica ekrana basar

Uygulama tarafinda:

- landing aciliyor mu
- signup/login akisi calisiyor mu
- dashboard search sonuc donuyor mu
- worker heartbeat var mi
- Stripe webhook test event'i isleniyor mu

## 7.2 Sadece Landing Release Edilecekse

Landing ayri tasarlandiysa ve sadece `zakrom.com` tarafi guncellenecekse:

1. landing kodunu repoya al
2. Vercel env'i kontrol et
3. preview deploy'da CTA linklerini test et
4. root domain publish et
5. VPS tarafina dokunma

Bu durumda normalde su adimlar gerekmez:

- VPS cutover
- PM2 restart
- worker restart
- Python restart
- DB migration

Ancak landing icinden app linkleri degistiyse su iki env mutlaka dogru kalmalidir:

- Vercel: `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_APP_URL`
- VPS: `NEXTAUTH_URL`, `APP_URL`, `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_SITE_URL`

## 8. Geri Donus ve Sorun Aninda Bakilacak Yerler

- PM2 loglari
- Nginx error/access loglari
- `StripeWebhookEvent` kayitlari
- admin queues/health ekranlari
- Redis job key'leri

## 9. Go-Live Notlari

- Python scraper servisini public internete acma.
- Redis ve Postgres localhost bind kalmali.
- Next.js web prosesini `0.0.0.0` bind etmek sorun degildir; public trafik yine Nginx uzerinden yonlendirilmelidir.
- Production'da `NEXT_PUBLIC_ENABLE_STRIPE_MOCK=false` tutulmasi tavsiye edilir.
- Worker prosesi ayaga kalkmadan export/unlock akislari saglikli calismaz.
