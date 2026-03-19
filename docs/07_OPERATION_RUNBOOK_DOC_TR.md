# Operasyon ve Runbook

Bu belge VPS uzerinde uygulamayi kurmak, guncellemek ve toparlamak icin pratik operasyon notlarini toplar.

## 1. Uretim Dosya ve Dizinleri

- app dizini: `/opt/zakrom`
- env dosyasi: `/etc/zakrom/production.env`
- nginx config: `/etc/nginx/sites-available/zakrom-ip.conf`
- backup dizini: `/var/backups/zakrom/database`

Repo icindeki ilgili dosyalar:

- `deploy/vps/bootstrap-ubuntu.sh`
- `deploy/vps/cutover-ubuntu.sh`
- `deploy/vps/harden-ssh.sh`
- `deploy/nginx/zakrom-ip.conf`
- `deploy/env/production.env.example`
- `ecosystem.config.js`

## 2. PM2 Prosesleri

Beklenen prosesler:

- `zakrom-web`
- `zakrom-worker`
- `zakrom-python`

## 3. Bootstrap

Ilk makine hazirligi icin:

```bash
bash /root/bootstrap-ubuntu.sh
```

Tipik gorevler:

- temel paketlerin kurulumu
- deploy kullanicisi ve SSH hazirligi
- Node/PM2 kurulumu
- Redis ve PostgreSQL localhost bind
- UFW ve fail2ban devreye alma

## 4. Cutover / Release

Sunucuda release acmak icin:

```bash
bash /root/cutover-ubuntu.sh
```

Script tipik olarak:

- release arsivini acar
- env baglar
- `npm ci`
- `prisma generate`
- `prisma migrate deploy`
- `npm run build`
- Python venv kurar
- PM2 proseslerini baslatir
- Nginx config'i yukler

## 5. Manual Update Akisi

```bash
cd /opt/zakrom
npm ci
npx prisma migrate deploy
npx prisma generate
npm run build
APP_DIR=/opt/zakrom pm2 restart ecosystem.config.js
pm2 save
```

Sadece gerekli oldugunda:

```bash
npx prisma db push --accept-data-loss --skip-generate
```

## 6. Saglik Kontrolleri

```bash
pm2 status
pm2 logs zakrom-web --lines 100
pm2 logs zakrom-worker --lines 100
pm2 logs zakrom-python --lines 100
curl -I http://127.0.0.1:3001
curl http://127.0.0.1:8000
redis-cli ping
```

Uygulama seviyesinde:

- `/api/admin/health`
- `/api/admin/queues`
- `/api/admin/metrics`

## 7. Ariza Tespiti

### Worker calismiyorsa

- `worker:heartbeat:main` Redis key'ini kontrol et
- PM2 worker log'una bak
- `DATABASE_URL_WORKER` ve `REDIS_URL` degerlerini dogrula

### Search/API hata veriyorsa

- Google Places key ve quota kontrol et
- Redis erisimi ve rate limit key yazimini dogrula
- `PYTHON_SERVICE_URL` ve scraper health kontrol et

### Export inmiyorsa

- job status endpoint'ini kontrol et
- worker online mi bak
- Redis TTL nedeniyle sonuc dusmus olabilir

### Stripe webhook hata veriyorsa

- `STRIPE_WEBHOOK_SECRET`
- webhook imza dogrulamasi
- `StripeWebhookEvent` kayitlari
- admin webhook listesi ve replay aksiyonlari

## 8. Backup Operasyonlari

Admin API:

- `GET /api/admin/backups`
- `POST /api/admin/backups`

Beklenen env:

- `ADMIN_DATABASE_BACKUPS_ENABLED=true`
- `DATABASE_BACKUP_DIR`
- `DATABASE_BACKUP_RETENTION_COUNT`

## 9. Guvenlik Kontrol Listesi

- Redis, Postgres, Python servislerini public internete acma
- SSH password login kapali tut
- `AUTH_SECRET`, `TOTP_ENC_KEY`, Stripe secret ve SMTP sifrelerini rotate et
- anti-bot allowlist ve forwarded header ayarlarini dogru kullan
