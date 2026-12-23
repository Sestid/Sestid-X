#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
venv=".local/qwen/venv"
if [ ! -x "$venv/bin/python" ]; then
    "${PYTHON:-python3.12}" -m venv "$venv"
fi
py="$venv/bin/python"
"$py" -m pip install --disable-pip-version-check -r scripts/requirements-qwen.txt
"$py" -m pip check
"$py" scripts/fetch-model.py scripts/tts-weights.json scripts/align-weights.json scripts/base-weights.json
"$py" -c "import mlx.core as mx; from mlx_audio.tts import load; from mlx_audio.stt import load as align; print('Qwen /', mx.default_device())"
node src/cli.ts doctor
