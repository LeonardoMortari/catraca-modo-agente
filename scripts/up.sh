#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

PORT="${APP_PORT:-3000}"

echo "[catraca] Building and starting services..."
docker compose up -d --build --wait

echo "[catraca] Running database migrations..."
docker compose exec -T app npm run migrate

echo "[catraca] Running idempotent seed..."
docker compose exec -T app npm run seed

echo "[catraca] Waiting for http://localhost:${PORT}/health ..."
for i in $(seq 1 30); do
  if curl -sf "http://localhost:${PORT}/health" >/dev/null 2>&1; then
    echo "[catraca] Ready at http://localhost:${PORT}"
    exit 0
  fi
  sleep 1
done

echo "[catraca] ERROR: Service did not become healthy in time." >&2
docker compose logs --tail=50 app >&2
exit 1
