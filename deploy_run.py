#!/usr/bin/env python3
"""
Deploy scripti — pexpect ile SSH/SCP üzerinden sıralı deployment.
"""
import os
import pexpect
import sys
import time

# Kimlik bilgileri asla bu dosyaya yazilmaz; ortam degiskenlerinden okunur:
#   DEPLOY_HOST=1.2.3.4 DEPLOY_USER=root DEPLOY_PASSWORD='...' python deploy_run.py
# Tercihen SSH anahtari kullanin ve DEPLOY_PASSWORD'u bos birakin.
IP       = os.environ.get("DEPLOY_HOST", "")
USER     = os.environ.get("DEPLOY_USER", "root")
PASSWORD = os.environ.get("DEPLOY_PASSWORD", "")
APP_DIR  = os.environ.get("DEPLOY_APP_DIR", "/root/zakrom-backend")
REMOTE   = "/root"
ARCHIVE  = "deploy.tar.gz"   # script proje kök dizininden çalıştırılmalı

if not IP:
    print("HATA: DEPLOY_HOST ortam degiskeni tanimli degil.", file=sys.stderr)
    sys.exit(2)

SSH_OPTS = "-o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null -o ConnectTimeout=15"

DONE     = "~~DONE~~"
PROMPT   = r"[#\$] "  # root prompt

def log(msg):
    print(msg, flush=True)

def expect_done(child, timeout=600):
    """DONE marker'ı ve ardından shell prompt'u bekle."""
    child.expect(DONE, timeout=timeout)
    child.expect(PROMPT, timeout=30)

def run_cmd(child, cmd, label, timeout=60):
    log(f"\n  → {label}...")
    full = f"{cmd}; echo {DONE}\r"
    child.sendline(full)
    try:
        expect_done(child, timeout=timeout)
        log(f"  ✅ {label} tamamlandı")
    except pexpect.TIMEOUT:
        log(f"  ❌ TIMEOUT: {label}")
        raise
    except pexpect.EOF:
        log(f"  ❌ EOF: {label}")
        raise

# ─────────────────────────────────────────────
# 1. SCP ile arşivi yükle
# ─────────────────────────────────────────────
log("\n📦 Arşiv VPS'e yükleniyor...")
scp_cmd = f"scp {SSH_OPTS} {ARCHIVE} {USER}@{IP}:{REMOTE}/deploy.tar.gz"
child = pexpect.spawn(scp_cmd, timeout=120, encoding="utf-8")
child.logfile_read = sys.stdout

idx = child.expect(["password:", "100%", pexpect.EOF, pexpect.TIMEOUT])
if idx == 0:
    if not PASSWORD:
        print("HATA: sunucu sifre istiyor ama DEPLOY_PASSWORD tanimli degil.", file=sys.stderr)
        sys.exit(2)
    child.sendline(PASSWORD)
    child.expect(["100%", pexpect.EOF], timeout=120)
child.close()
log("✅ Arşiv yüklendi!")

# ─────────────────────────────────────────────
# 2. SSH ile bağlan
# ─────────────────────────────────────────────
log("\n🔌 VPS'e SSH bağlantısı kuruluyor...")
ssh_cmd = f"ssh {SSH_OPTS} {USER}@{IP}"
child = pexpect.spawn(ssh_cmd, timeout=30, encoding="utf-8")
child.logfile_read = sys.stdout

idx = child.expect(["password:", PROMPT])
if idx == 0:
    if not PASSWORD:
        print("HATA: sunucu sifre istiyor ama DEPLOY_PASSWORD tanimli degil.", file=sys.stderr)
        sys.exit(2)
    child.sendline(PASSWORD)
    child.expect(PROMPT, timeout=30)

log("✅ Bağlantı kuruldu!\n")

# ─────────────────────────────────────────────
# 3. Deploy adımları (sıralı, her biri bitmesini bekler)
# ─────────────────────────────────────────────

# Timestamp ile yedek dizini
ts = time.strftime("%Y%m%d_%H%M%S")
backup_dir = f"/root/zakrom-backend_backup_{ts}"

run_cmd(child, "pm2 stop all 2>/dev/null || true", "PM2 durduruldu", timeout=30)
run_cmd(child, f"mv {APP_DIR} {backup_dir} || true", "Yedek alındı", timeout=30)
run_cmd(child, f"mkdir -p {APP_DIR}", "Dizin oluşturuldu", timeout=10)
run_cmd(child, f"tar -xzf {REMOTE}/deploy.tar.gz -C {APP_DIR}", "Arşiv açıldı", timeout=60)
run_cmd(child, f"cp {backup_dir}/.env {APP_DIR}/.env", ".env kopyalandı", timeout=10)

# Uzun süren adımlar
run_cmd(child, f"cd {APP_DIR} && npm ci --prefer-offline", "npm ci", timeout=600)
run_cmd(child, f"cd {APP_DIR} && npx prisma generate", "Prisma generate", timeout=120)
run_cmd(child, f"cd {APP_DIR} && npx prisma db push --accept-data-loss", "Prisma DB push", timeout=120)
run_cmd(child, f"cd {APP_DIR} && npm run build", "Next.js build", timeout=900)

# PM2 servisleri başlat
run_cmd(child,
    f"cd {APP_DIR} && (pm2 describe zakrom-web > /dev/null 2>&1 && pm2 restart zakrom-web || pm2 start ecosystem.config.js)",
    "PM2 başlatıldı", timeout=60)
run_cmd(child, "pm2 save", "PM2 kaydedildi", timeout=30)

# Temizlik
run_cmd(child, f"rm -f {REMOTE}/deploy.tar.gz", "Geçici dosya silindi", timeout=10)

# ─────────────────────────────────────────────
# 4. Durum raporu
# ─────────────────────────────────────────────
log("\n📊 Servis Durumu:")
child.sendline(f"pm2 list; echo {DONE}\r")
child.expect(DONE, timeout=30)
child.expect(PROMPT, timeout=10)

log("\n🔌 Port Durumu (3001, 8000):")
child.sendline(f"netstat -tulnp 2>/dev/null | grep -E '3001|8000' || ss -tulnp | grep -E '3001|8000'; echo {DONE}\r")
child.expect(DONE, timeout=30)
child.expect(PROMPT, timeout=10)

log("\n📋 Son loglar (web):")
child.sendline(f"pm2 logs zakrom-web --lines 20 --nostream 2>/dev/null; echo {DONE}\r")
child.expect(DONE, timeout=30)
child.expect(PROMPT, timeout=10)

child.sendline("exit\r")
child.expect(pexpect.EOF, timeout=10)

log("\n✅ DEPLOY TAMAMLANDI!")
