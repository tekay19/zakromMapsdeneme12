# Production Go-Live

Bu dokuman, bu repo icin ilk production kurulum ve sonraki release cutover akisini tek yerde toplar.

## 1. Local hazirlik

Asagidaki komut private production env dosyalarini uretir:

```bash
npm run prepare:production-env
```

Uretilen dosyalar:

- `deploy/env/.env.production.ready`
- `deploy/vps/.env.go-live`

Bu iki dosya repo'ya commit edilmez.

## 2. Mutlaka kontrol et

`deploy/env/.env.production.ready` icinde sunlari dogrula:

- `SECURITY_ANTIBOT_PROXYCHECK_KEY`
- `SECURITY_ANTIBOT_ALLOWLIST_IPS`
- `NEXTAUTH_URL`
- `APP_URL`
- `GOOGLE_PLACES_API_KEY`
- `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`
- `SMTP_USER`
- `SMTP_PASS`

CDN yoksa:

```bash
SECURITY_ANTIBOT_TRUST_CDN_HEADERS=false
SECURITY_ANTIBOT_TRUST_X_FORWARDED_FOR=false
```

## 3. Release arsivi olustur

Windows PowerShell:

```powershell
tar -czf zakrom-release.tar.gz `
  --exclude=.git `
  --exclude=node_modules `
  --exclude=.next `
  --exclude=.runtime `
  --exclude=python-service/.venv `
  .
```

## 4. Kurulum scriptlerini sunucuya kopyala

PowerShell:

```powershell
scp .\deploy\vps\bootstrap-ubuntu.sh root@89.167.7.159:/root/bootstrap-ubuntu.sh
scp .\deploy\vps\cutover-ubuntu.sh root@89.167.7.159:/root/cutover-ubuntu.sh
```

## 5. Ilk kurulum

Sunucuda:

```bash
chmod +x /root/bootstrap-ubuntu.sh /root/cutover-ubuntu.sh
bash /root/bootstrap-ubuntu.sh
```

Bu adim bir kez calisir.

## 6. Release ve env dosyasini sunucuya kopyala

PowerShell:

```powershell
scp .\zakrom-release.tar.gz root@89.167.7.159:/tmp/zakrom-release.tar.gz
scp .\deploy\env\.env.production.ready root@89.167.7.159:/etc/zakrom/production.env
```

## 7. Cutover

Sunucuda once `deploy/vps/.env.go-live` icindeki `DB_PASSWORD` degerini kontrol et. Ardindan:

```bash
export DB_PASSWORD='PASTE_DB_PASSWORD_FROM_DEPLOY_VPS_DOTENV_GO_LIVE'
export ENV_FILE='/etc/zakrom/production.env'
export REPO_ARCHIVE='/tmp/zakrom-release.tar.gz'
bash /root/cutover-ubuntu.sh
```

## 8. Canli dogrulama

Sunucuda:

```bash
pm2 status
pm2 logs zakrom-web --lines 100
pm2 logs zakrom-python --lines 100
curl --fail http://127.0.0.1:3001/
curl --fail http://127.0.0.1:8000/
nginx -t
systemctl status nginx --no-pager
```

Disaridan:

```bash
curl -I http://89.167.7.159/
curl -I http://89.167.7.159/auth/signin
```

## 9. Anti-bot smoke check

Beklenen durum:

- Normal tarayici istegi cevap vermeli.
- Proxy/VPN olarak isaretlenen IP `403` almali.
- `SECURITY_ANTIBOT_PROXYCHECK_KEY` bos birakilirsa koruma fail-open calisir; bu production icin tavsiye edilmez.

## 10. Sonraki release'ler

Ilk kurulumdan sonra tipik akıs:

```bash
npm run prepare:production-env
tar -czf zakrom-release.tar.gz --exclude=.git --exclude=node_modules --exclude=.next --exclude=.runtime --exclude=python-service/.venv .
scp ./zakrom-release.tar.gz root@89.167.7.159:/tmp/zakrom-release.tar.gz
scp ./deploy/env/.env.production.ready root@89.167.7.159:/etc/zakrom/production.env
ssh root@89.167.7.159
export DB_PASSWORD='PASTE_DB_PASSWORD_FROM_DEPLOY_VPS_DOTENV_GO_LIVE'
export ENV_FILE='/etc/zakrom/production.env'
export REPO_ARCHIVE='/tmp/zakrom-release.tar.gz'
bash /root/cutover-ubuntu.sh
```
