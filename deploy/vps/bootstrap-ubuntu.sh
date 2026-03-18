#!/usr/bin/env bash
set -euo pipefail

DEPLOY_USER="${DEPLOY_USER:-deploy}"
APP_DIR="${APP_DIR:-/opt/zakrom}"
NODE_MAJOR="${NODE_MAJOR:-20}"

export DEBIAN_FRONTEND=noninteractive

apt-get update
apt-get install -y \
  ca-certificates \
  curl \
  fail2ban \
  git \
  gnupg \
  nginx \
  postgresql \
  postgresql-contrib \
  python3 \
  python3-pip \
  python3-venv \
  redis-server \
  rsync \
  ufw \
  build-essential

if ! id -u "${DEPLOY_USER}" >/dev/null 2>&1; then
  adduser --disabled-password --gecos "" "${DEPLOY_USER}"
fi

usermod -aG sudo "${DEPLOY_USER}"
install -d -m 700 -o "${DEPLOY_USER}" -g "${DEPLOY_USER}" "/home/${DEPLOY_USER}/.ssh"
install -d -m 755 -o "${DEPLOY_USER}" -g "${DEPLOY_USER}" "${APP_DIR}"
install -d -m 755 /etc/zakrom
cat >/etc/sudoers.d/90-${DEPLOY_USER} <<EOF
${DEPLOY_USER} ALL=(ALL) NOPASSWD:ALL
EOF
chmod 440 /etc/sudoers.d/90-${DEPLOY_USER}

if ! command -v node >/dev/null 2>&1 || [[ "$(node -v | tr -d 'v' | cut -d. -f1)" -lt "${NODE_MAJOR}" ]]; then
  mkdir -p /etc/apt/keyrings
  curl -fsSL "https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key" | gpg --dearmor -o /etc/apt/keyrings/nodesource.gpg
  echo "deb [signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_${NODE_MAJOR}.x nodistro main" > /etc/apt/sources.list.d/nodesource.list
  apt-get update
  apt-get install -y nodejs
fi

npm install -g pm2

if [[ -f /etc/redis/redis.conf ]]; then
  sed -i 's/^bind .*/bind 127.0.0.1 -::1/' /etc/redis/redis.conf
  sed -i 's/^protected-mode .*/protected-mode yes/' /etc/redis/redis.conf
fi

PG_VERSION="$(psql -V | awk '{print $3}' | cut -d. -f1)"
install -d "/etc/postgresql/${PG_VERSION}/main/conf.d"
cat >"/etc/postgresql/${PG_VERSION}/main/conf.d/99-zakrom-local.conf" <<'EOF'
listen_addresses = '127.0.0.1'
EOF

systemctl enable redis-server postgresql nginx fail2ban
systemctl restart redis-server
systemctl restart postgresql

ufw allow OpenSSH
ufw allow 80/tcp
ufw --force enable

cat >/etc/fail2ban/jail.d/sshd.local <<'EOF'
[sshd]
enabled = true
maxretry = 5
bantime = 1h
findtime = 10m
EOF
systemctl restart fail2ban

echo "Bootstrap complete. Add SSH key for ${DEPLOY_USER} before disabling root/password auth."
