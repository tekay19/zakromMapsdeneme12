#!/usr/bin/env bash
set -euo pipefail

cd python-service

if [[ -x ".venv/bin/python" ]]; then
  exec .venv/bin/python -m uvicorn main:app --host "${PYTHON_HOST:-127.0.0.1}" --port "${PYTHON_PORT:-8000}"
fi

PYTHON_BIN="${PYTHON_BIN:-python3}"
if command -v "${PYTHON_BIN}" >/dev/null 2>&1; then
  exec "${PYTHON_BIN}" -m uvicorn main:app --host "${PYTHON_HOST:-127.0.0.1}" --port "${PYTHON_PORT:-8000}"
fi

if command -v python >/dev/null 2>&1; then
  exec python -m uvicorn main:app --host "${PYTHON_HOST:-127.0.0.1}" --port "${PYTHON_PORT:-8000}"
fi

echo "Python interpreter not found. Set PYTHON_BIN or install python3." >&2
exit 1
