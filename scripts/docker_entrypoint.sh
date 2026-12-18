#!/bin/sh
set -eu

echo "[EQUORA] PostgreSQL bootstrap kontrol ediliyor..."
python /app/db/docker_bootstrap.py --wait-seconds "${BOOTSTRAP_WAIT_SECONDS:-25}"

echo "[EQUORA] FastAPI / Uvicorn baslatiliyor (0.0.0.0:8000)..."
exec uvicorn src.api.main:app --host 0.0.0.0 --port 8000
