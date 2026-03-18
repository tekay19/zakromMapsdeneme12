#!/usr/bin/env bash
set -euo pipefail

APP_DIR="${APP_DIR:-/opt/zakrom}"
DEPLOY_USER="${DEPLOY_USER:-deploy}"
ENV_FILE="${ENV_FILE:-/etc/zakrom/production.env}"
DB_NAME="${DB_NAME:-zakrom}"
DB_USER="${DB_USER:-zakrom}"
DB_PASSWORD="${DB_PASSWORD:?DB_PASSWORD is required}"
REPO_ARCHIVE="${REPO_ARCHIVE:-/tmp/zakrom-release.tar.gz}"

wait_for_http() {
  local url="${1:?url is required}"
  local attempts="${2:-30}"
  local sleep_seconds="${3:-2}"

  for ((i = 1; i <= attempts; i++)); do
    if curl --fail --silent --show-error "${url}" >/dev/null; then
      return 0
    fi
    sleep "${sleep_seconds}"
  done

  echo "Timed out waiting for ${url}" >&2
  return 1
}

if [[ ! -f "${REPO_ARCHIVE}" ]]; then
  echo "Missing release archive: ${REPO_ARCHIVE}" >&2
  exit 1
fi

pm2 delete all || true
docker rm -f pazarlama_maps_redis || true
rm -rf /root/zakrom-backend /root/zakrom-backend_backup_* /var/www/html/*

PG_VERSION="$(psql -V | awk '{print $3}' | cut -d. -f1)"
install -d "/etc/postgresql/${PG_VERSION}/main/conf.d"
cat >"/etc/postgresql/${PG_VERSION}/main/conf.d/99-zakrom-local.conf" <<'EOF'
listen_addresses = '127.0.0.1'
EOF
systemctl restart postgresql
systemctl restart redis-server || true

rm -rf "${APP_DIR}"
install -d -m 755 -o "${DEPLOY_USER}" -g "${DEPLOY_USER}" "${APP_DIR}"
tar -xzf "${REPO_ARCHIVE}" -C "${APP_DIR}"
chown -R "${DEPLOY_USER}:${DEPLOY_USER}" "${APP_DIR}"

sudo -u postgres psql <<SQL
DROP DATABASE IF EXISTS ${DB_NAME};
DROP ROLE IF EXISTS ${DB_USER};
CREATE ROLE ${DB_USER} WITH LOGIN PASSWORD '${DB_PASSWORD}';
CREATE DATABASE ${DB_NAME} OWNER ${DB_USER};
SQL

if [[ ! -f "${ENV_FILE}" ]]; then
  echo "Missing env file: ${ENV_FILE}" >&2
  exit 1
fi

install -d /etc/zakrom
chown "${DEPLOY_USER}:${DEPLOY_USER}" "${ENV_FILE}"
chmod 600 "${ENV_FILE}"
ln -sf "${ENV_FILE}" "${APP_DIR}/.env"
chown -h "${DEPLOY_USER}:${DEPLOY_USER}" "${APP_DIR}/.env"

sudo -u "${DEPLOY_USER}" bash -lc "
  cd '${APP_DIR}' && \
  npm ci && \
  npx prisma generate && \
  npx prisma migrate deploy && \
  npm run build && \
  cd python-service && \
  python3 -m venv .venv && \
  .venv/bin/pip install --upgrade pip && \
  .venv/bin/pip install -r requirements.txt
"

install -m 644 "${APP_DIR}/deploy/nginx/zakrom-ip.conf" /etc/nginx/sites-available/zakrom-ip.conf
rm -f /etc/nginx/sites-enabled/*
ln -sf /etc/nginx/sites-available/zakrom-ip.conf /etc/nginx/sites-enabled/zakrom-ip.conf
nginx -t
systemctl reload nginx

sudo -u "${DEPLOY_USER}" bash -lc "
  set -a && \
  source '${ENV_FILE}' && \
  set +a && \
  cd '${APP_DIR}' && \
  APP_DIR='${APP_DIR}' pm2 start ecosystem.config.js && \
  pm2 save
"

pm2 startup systemd -u "${DEPLOY_USER}" --hp "/home/${DEPLOY_USER}" >/tmp/pm2-startup.txt
systemctl restart nginx

wait_for_http "http://127.0.0.1:8000/"
wait_for_http "http://127.0.0.1:3001/"
