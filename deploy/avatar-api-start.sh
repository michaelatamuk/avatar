#!/usr/bin/env bash
# Start the Avatar API + studio (serving web/dist) on a loopback port.
# Reads backend/.env (AVATAR_WORKER_URL, AVATAR_WORKER_TOKEN, AVATAR_LLM_*, ...).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BACKEND_DIR="$ROOT/backend"
VENV="${AVATAR_API_VENV:-$BACKEND_DIR/.venv}"

if [ -f "$BACKEND_DIR/.env" ]; then
  set -a
  # shellcheck disable=SC1091
  . "$BACKEND_DIR/.env"
  set +a
fi

HOST="${AVATAR_API_HOST:-127.0.0.1}"
PORT="${AVATAR_API_PORT:-8787}"

cd "$BACKEND_DIR"
exec "$VENV/bin/avatar" serve --host "$HOST" --port "$PORT" --web-dist "$ROOT/web/dist"
