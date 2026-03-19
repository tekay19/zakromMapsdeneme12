# Production Go-Live

Bu belge ilk production kurulum ve sonraki release cutover adimlarini guncel haliyle toplar.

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

Uygulama tarafinda:

- landing aciliyor mu
- signup/login akisi calisiyor mu
- dashboard search sonuc donuyor mu
- worker heartbeat var mi
- Stripe webhook test event'i isleniyor mu

## 8. Geri Donus ve Sorun Aninda Bakilacak Yerler

- PM2 loglari
- Nginx error/access loglari
- `StripeWebhookEvent` kayitlari
- admin queues/health ekranlari
- Redis job key'leri

## 9. Go-Live Notlari

- Python scraper servisini public internete acma.
- Redis ve Postgres localhost bind kalmali.
- Production'da `NEXT_PUBLIC_ENABLE_STRIPE_MOCK=false` tutulmasi tavsiye edilir.
- Worker prosesi ayaga kalkmadan export/unlock akislari saglikli calismaz.
