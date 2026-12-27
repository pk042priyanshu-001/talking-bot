#!/bin/bash
# Downloads the models into ./models (safe to re-run; skips finished files): Llama 3.2 3B and 3.1 8B with their WebGPU libraries, Whisper, Kokoro and MiniLM
cd "$(dirname "$0")" || exit 1
get() { # repo file
  local out="models/$1/$2"; [ -s "$out" ] && return 0
  mkdir -p "$(dirname "$out")"
  curl -fsSL --retry 3 -C - -o "$out.part" "https://huggingface.co/$1/resolve/main/$2" && mv "$out.part" "$out" || { echo "FAILED $1/$2"; return 1; }
}
export -f get
list() { curl -fsSL "https://huggingface.co/api/models/$1/tree/main?recursive=true" | /usr/bin/python3 -c "import sys,json;[print('$1',f['path']) for f in json.load(sys.stdin) if f['type']=='file']"; }
{
  list mlc-ai/Llama-3.2-3B-Instruct-q4f16_1-MLC | grep -E 'json|bin'
  list mlc-ai/Llama-3.1-8B-Instruct-q4f16_1-MLC | grep -E 'json|bin'
  list Xenova/all-MiniLM-L6-v2 | grep -E ' (config|tokenizer|tokenizer_config|special_tokens_map)\.json$| onnx/model_quantized\.onnx$'
  list onnx-community/whisper-base.en | grep -E ' [^/]*\.(json|txt)$|onnx/(encoder_model|decoder_model_merged_q4)\.onnx(_data)?$'
  list onnx-community/Kokoro-82M-v1.0-ONNX | grep -E ' [^/]*\.json$|onnx/model\.onnx$|voices/(af_heart|af_bella|af_nicole|af_sky|bf_alice|bf_emma|bf_isabella|am_michael|am_adam|am_puck|bm_george|bm_lewis)\.bin$'
} > models.list
wc -l models.list
xargs -P 6 -L 1 bash -c 'get "$0" "$1"' < models.list
lib() { # local-name remote-name: the compiled WebGPU library WebLLM needs next to each model
  local out="models/webllm/$1.wasm"; [ -s "$out" ] && return 0; mkdir -p models/webllm
  curl -fsSL --retry 3 -o "$out.part" "https://raw.githubusercontent.com/mlc-ai/binary-mlc-llm-libs/main/web-llm-models/v0_2_87/base/$2" && mv "$out.part" "$out" || { echo "FAILED $2"; return 1; }
}
lib llama-3.2-3b Llama-3.2-3B-Instruct-q4f16_1_cs1k-webgpu.wasm
lib llama-3.1-8b Llama-3_1-8B-Instruct-q4f16_1_cs1k-webgpu.wasm
du -sh models/*/*; echo DONE
