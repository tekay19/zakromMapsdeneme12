# Operasyon ve Runbook

Bu belge VPS uzerinde Zakrom'u kurmak, guncellemek ve toparlamak icin pratik rehberdir.

## 1. Uretim Dizini ve Dosyalar

- app dizini: `/opt/zakrom`
- env dosyasi: `/etc/zakrom/production.env`
- nginx config: `/etc/nginx/sites-available/zakrom-ip.conf`
- PM2 dump: `/home/deploy/.pm2/dump.pm2`

Repo icindeki ilgili dosyalar:

- `deploy/vps/bootstrap-ubuntu.sh`
- `deploy/vps/cutover-ubuntu.sh`
- `deploy/vps/harden-ssh.sh`
- `deploy/nginx/zakrom-ip.conf`

## 2. Bootstrap Akisi

`bootstrap-ubuntu.sh` su isleri yapar:

- temel paketleri kurar
- `deploy` kullanicisi acar
- sudo yetkisi verir
- Node.js 20+ kurar
- PM2 kurar
- Redis ve PostgreSQL'i localhost bind yapar
- UFW ve fail2ban aktif eder

## 3. Cutover Akisi

`cutover-ubuntu.sh` su isleri yapar:

- eski PM2 proseslerini siler
- eski docker redis kalintilarini temizler
- app dizinini sifirdan acar
- release archive'i cikarir
- DB role + DB olusturur
- env symlink ayarlar
- `npm ci`, `prisma generate`, `prisma migrate deploy`, `npm run build` calistirir
- Python venv kurar
- Nginx config install eder
- PM2 proseslerini baslatir

## 4. Guncelleme Akisi

Kod deploy sonrasi tipik adimlar:

```bash
cd /opt/zakrom
git pull   # veya yeni archive ac
npm ci
npx prisma migrate deploy
npx prisma db push --accept-data-loss --skip-generate
npx prisma generate
npm run build
APP_DIR=/opt/zakrom pm2 restart ecosystem.config.js
pm2 save
```

## 5. Temiz DB Yeniden Kurulum

Veritabani bozulur veya schema drift olursa:

```bash
pm2 stop zakrom-web zakrom-worker
sudo -u postgres dropdb --if-exists --force zakrom
sudo -u postgres createdb -O zakrom zakrom
cd /opt/zakrom
npx prisma migrate deploy
npx prisma db push --accept-data-loss --skip-generate
npx prisma generate
npm run build
APP_DIR=/opt/zakrom pm2 restart ecosystem.config.js
pm2 save
```

## 6. Saglik Kontrolleri

```bash
curl http://127.0.0.1:8000/
curl http://127.0.0.1:3001/
curl http://89.167.7.159/
pm2 status
systemctl is-active nginx postgresql redis-server fail2ban
ss -tulpn | egrep ':80|:3001|:5432|:6379|:8000'
```

Beklenen durum:

- `:80` public
- `:3001` localhost
- `:5432` localhost
- `:6379` localhost
- `:8000` localhost

## 7. Sik Sorunlar

### Signup 500 veriyor

Muhtemel neden:

- Prisma schema ile DB schema drift

Cozum:

- migration deploy
- gerekirse `db push`
- build ve PM2 restart

### Auth `UntrustedHost`

Muhtemel neden:

- `AUTH_TRUST_HOST=true` eksik

### Web aciliyor ama scraper calismiyor

Muhtemel neden:

- `zakrom-python` down
- `PYTHON_SERVICE_URL` yanlis
- localhost bind sorunu

## 8. SSH Hardening

`harden-ssh.sh` su ayarlari uygular:

- `PermitRootLogin no`
- `PasswordAuthentication no`
- `KbdInteractiveAuthentication no`
- `ChallengeResponseAuthentication no`
- `PubkeyAuthentication yes`

Bu script ancak deploy key ile girisin dogrulandigi noktada calistirilmalidir.
