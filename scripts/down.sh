#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

echo "[catraca] Stopping and removing project containers..."
docker compose down --remove-orphans
echo "[catraca] All project services stopped."
