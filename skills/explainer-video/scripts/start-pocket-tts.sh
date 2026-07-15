#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
HOST="${POCKET_TTS_HOST:-localhost}"
PORT="${POCKET_TTS_PORT:-8000}"
LANGUAGE="${POCKET_TTS_LANGUAGE:-english}"

if [[ -x "$ROOT/.pocket-tts-venv/bin/pocket-tts" ]]; then
  CMD=("$ROOT/.pocket-tts-venv/bin/pocket-tts")
elif command -v pocket-tts >/dev/null 2>&1; then
  CMD=("pocket-tts")
elif command -v uvx >/dev/null 2>&1; then
  CMD=("uvx" "--with" "soundfile" "pocket-tts")
else
  echo "pocket-tts not found. Run scripts/install-pocket-tts.sh or install uv." >&2
  exit 1
fi

echo "Starting pocket-tts server on http://${HOST}:${PORT}"
"${CMD[@]}" serve --host "$HOST" --port "$PORT" --language "$LANGUAGE"
