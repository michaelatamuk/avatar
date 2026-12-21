#!/usr/bin/env bash
# Start the Avatar GPU worker on a loopback port.
# Reads worker/.env (AVATAR_WORKER_TOKEN, AVATAR_WORKER_HOST, AVATAR_WORKER_PORT, ...), adds
# pip-installed CUDA libraries to LD_LIBRARY_PATH for CTranslate2, and runs uvicorn.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
WORKER_DIR="$ROOT/worker"
VENV="${AVATAR_WORKER_VENV:-$WORKER_DIR/.venv}"

if [ -f "$WORKER_DIR/.env" ]; then
  set -a
  # shellcheck disable=SC1091
  . "$WORKER_DIR/.env"
  set +a
fi

HOST="${AVATAR_WORKER_HOST:-127.0.0.1}"
PORT="${AVATAR_WORKER_PORT:-8793}"
LOG_LEVEL="${AVATAR_WORKER_LOG_LEVEL:-info}"

# Optional local TripoSR checkout for image-to-3D sculpting (not pip-installable).
if [ -d "$ROOT/third_party/TripoSR" ]; then
  export PYTHONPATH="$ROOT/third_party/TripoSR${PYTHONPATH:+:$PYTHONPATH}"
fi

NV_ROOT="$(echo "$VENV"/lib/python*/site-packages/nvidia)"
if [ -d "$NV_ROOT" ]; then
  LIBS=""
  for lib_dir in "$NV_ROOT"/*/lib; do
    if [ -d "$lib_dir" ]; then
      LIBS="${LIBS:+$LIBS:}$lib_dir"
    fi
  done
  if [ -n "$LIBS" ]; then
    export LD_LIBRARY_PATH="${LIBS}${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
  fi
fi

cd "$WORKER_DIR"
exec "$VENV/bin/uvicorn" avatar_worker.app:app --host "$HOST" --port "$PORT" --log-level "$LOG_LEVEL"
