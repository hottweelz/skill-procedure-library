#!/usr/bin/env bash
set -euo pipefail
REPO_URL="https://github.com/kyutai-labs/pocket-tts.git"

if command -v uv >/dev/null 2>&1; then
  echo "uv is installed. For ephemeral runs, use:"
  echo "  uvx --with soundfile --from git+${REPO_URL} pocket-tts --help"
  echo
fi

echo "Creating project-local Pocket TTS virtualenv at .pocket-tts-venv"
python3 -m venv .pocket-tts-venv
source .pocket-tts-venv/bin/activate

pip install --upgrade pip
pip install soundfile "git+${REPO_URL}"

echo "Installed Pocket TTS at .pocket-tts-venv/bin/pocket-tts"
echo "The pipeline auto-detects this project-local install."
