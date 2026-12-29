#!/bin/bash
# Double-click me. Starts the bot and opens it in Chrome.
cd "$(dirname "$0")" || exit 1
export PATH="$PATH:$HOME/.local/node/bin"
[ -s models/webllm/llama-3.2-3b.wasm ] && [ -s models/Zyphra/ZONOS3-Mini/web/zac/manifest.json ] && [ -s models/SamLowe/roberta-base-go_emotions-onnx/onnx/model_quantized.onnx ] || ./fetch-models.sh
[ -f public/js/zonos/worker.js ] || node build.mjs
(sleep 1; open -a "Google Chrome" http://localhost:5178) &
exec node server.mjs
