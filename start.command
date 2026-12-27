#!/bin/bash
# Double-click me. Starts the bot and opens it in Chrome.
cd "$(dirname "$0")" || exit 1
export PATH="$PATH:$HOME/.local/node/bin"
[ -s models/webllm/llama-3.2-3b.wasm ] && [ -s models/onnx-community/Kokoro-82M-v1.0-ONNX/onnx/model.onnx ] || ./fetch-models.sh
[ -f public/js/app.js ] || node build.mjs
(sleep 1; open -a "Google Chrome" http://localhost:5178) &
exec node server.mjs
