#!/usr/bin/env bash
set -euo pipefail
OUT=${1:-/tmp/pocket_test.wav}
TEXT=${2:-"Quick test from explainer-video: hello from pocket-tts"}
VOICE=${3:-}
export POCKET_TTS_URL=${POCKET_TTS_URL:-http://localhost:8000}

echo "Posting to $POCKET_TTS_URL/tts and saving to $OUT"
ARGS=(-sS -f -X POST "$POCKET_TTS_URL/tts" -F "text=$TEXT")
if [[ -n "$VOICE" ]]; then
  if [[ -f "$VOICE" ]]; then
    ARGS+=(-F "voice_wav=@$VOICE")
  else
    ARGS+=(-F "voice_url=$VOICE")
  fi
fi
curl "${ARGS[@]}" -o "$OUT"
echo "Wrote: $OUT"
file "$OUT" || true
