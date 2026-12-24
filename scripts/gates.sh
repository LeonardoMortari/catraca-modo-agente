#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

STARTED_DB=0
cleanup() {
  if [ "$STARTED_DB" -eq 1 ]; then
    echo "[catraca] Stopping temporary test database..."
    docker compose down --remove-orphans >/dev/null 2>&1 || true
  fi
}
trap cleanup EXIT

if [ -z "$(docker compose ps -q db 2>/dev/null || true)" ]; then
  echo "[catraca] Starting PostgreSQL for gates..."
  docker compose up -d --wait db
  STARTED_DB=1
fi

echo "[catraca] Ensuring isolated test database (catraca_test)..."
docker compose exec -T db psql -U "${POSTGRES_USER:-catraca}" -d postgres -tc \
  "SELECT 1 FROM pg_database WHERE datname = 'catraca_test'" | grep -q 1 || \
  docker compose exec -T db psql -U "${POSTGRES_USER:-catraca}" -d postgres -c "CREATE DATABASE catraca_test"

echo "[catraca] Building app image for gates..."
docker compose build app

echo "[catraca] Running typecheck, lint, and automated tests..."
docker compose run --rm --no-deps \
  -e NODE_ENV=test \
  -e DATABASE_URL="postgresql://${POSTGRES_USER:-catraca}:${POSTGRES_PASSWORD:-catraca}@db:5432/catraca_test" \
  -e SESSION_SECRET="catraca-test-secret" \
  -e PARTNER_API_KEY="catraca-partner-key-2026" \
  -e GATEWAY_MODE="simulated" \
  -e GATEWAY_FAST_MIN_MS="50" \
  -e GATEWAY_FAST_MAX_MS="100" \
  -e GATEWAY_SLOW_MIN_MS="300" \
  -e GATEWAY_SLOW_MAX_MS="500" \
  app npm run gates:internal

echo "[catraca] All gates passed!"
