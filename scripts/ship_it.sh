#!/bin/bash
# =============================================================================
# ship_it.sh  –  Uygulamayı paketler ve VPS'e deploy eder
# =============================================================================

set -e

# Expect kurulu mu kontrol et
if ! command -v expect &>/dev/null; then
    echo "❌ 'expect' kurulu değil. Kurmak için: sudo apt install expect"
    exit 1
fi

echo "📦 Uygulama paketleniyor..."

# Ağır / gizli dosyalar hariç arşiv oluştur
tar --exclude='node_modules' \
    --exclude='.next' \
    --exclude='.git' \
    --exclude='.env' \
    --exclude='tmp' \
    --exclude='logs' \
    --exclude='dist' \
    --exclude='deploy.tar.gz' \
    --exclude='.DS_Store' \
    --exclude='*.log' \
    -czf deploy.tar.gz .

ARCHIVE_SIZE=$(du -sh deploy.tar.gz | cut -f1)
echo "✅ Paket oluşturuldu: deploy.tar.gz ($ARCHIVE_SIZE)"

echo ""
echo "🚀 VPS'e deploy başlıyor..."
echo "   Adımlar: yükle → dur → yedekle → aç → .env → npm ci → prisma → build → pm2"
echo ""

chmod +x scripts/deploy_vps.exp
./scripts/deploy_vps.exp

echo ""
echo "🧹 Geçici dosyalar temizleniyor..."
rm -f deploy.tar.gz

echo ""
echo "✨ Deploy tamamlandı!"
