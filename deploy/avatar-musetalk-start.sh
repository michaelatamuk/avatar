#!/usr/bin/env bash
# Start the persistent MuseTalk renderer on a loopback port.
# Requires deploy/setup-musetalk.sh to have created third_party/MuseTalk/.venv and weights, plus
# fastapi/uvicorn/python-multipart installed in that environment.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
MUSE_DIR="${AVATAR_MUSETALK_DIR:-$ROOT/third_party/MuseTalk}"
HOST="${AVATAR_MUSETALK_HOST:-127.0.0.1}"
PORT="${AVATAR_MUSETALK_PORT:-8794}"
LOG_LEVEL="${AVATAR_MUSETALK_LOG_LEVEL:-warning}"

cd "$MUSE_DIR"
export PYTHONPATH="$ROOT/deploy:$MUSE_DIR${PYTHONPATH:+:$PYTHONPATH}"
export FFMPEG_PATH="$MUSE_DIR/ffmpeg-static/ffmpeg"
exec "$MUSE_DIR/.venv/bin/uvicorn" musetalk_server:app --host "$HOST" --port "$PORT" --log-level "$LOG_LEVEL"
