#!/usr/bin/env bash
set -euo pipefail

APP_DIR="${APP_DIR:-/opt/zakrom}"
DEPLOY_USER="${DEPLOY_USER:-deploy}"
ENV_FILE="${ENV_FILE:-/etc/zakrom/production.env}"
WEB_HEALTH_URL="${WEB_HEALTH_URL:-http://127.0.0.1:3001/}"
PYTHON_HEALTH_URL="${PYTHON_HEALTH_URL:-http://127.0.0.1:8000/}"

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

if [[ ! -f "${ENV_FILE}" ]]; then
  echo "Missing env file: ${ENV_FILE}" >&2
  exit 1
fi

if [[ ! -d "${APP_DIR}" ]]; then
  echo "Missing app dir: ${APP_DIR}" >&2
  exit 1
fi

sudo -u "${DEPLOY_USER}" bash -lc "
  set -a && \
  source '${ENV_FILE}' && \
  set +a && \
  cd '${APP_DIR}' && \
  APP_DIR='${APP_DIR}' pm2 startOrRestart ecosystem.config.js --update-env && \
  pm2 save
"

nginx -t
systemctl reload nginx

wait_for_http "${PYTHON_HEALTH_URL}"
wait_for_http "${WEB_HEALTH_URL}"

PUBLIC_URL="${PUBLIC_URL:-$(grep -E '^PUBLIC_URL=' "${ENV_FILE}" | tail -n 1 | cut -d= -f2- | tr -d '"')}"

echo "Restart complete."
echo "Web internal    : ${WEB_HEALTH_URL}"
echo "Python internal : ${PYTHON_HEALTH_URL}"
if [[ -n "${PUBLIC_URL}" ]]; then
  echo "Public URL      : ${PUBLIC_URL}"
fi
