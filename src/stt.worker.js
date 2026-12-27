// Ears: Whisper turns a clip of speech into text.
import './local-fetch.js';
import { pipeline, env } from '@huggingface/transformers';
env.useBrowserCache = false; env.allowLocalModels = false;
env.backends.onnx.wasm.wasmPaths = '/ort/';
let asr, chain = Promise.resolve();
self.onmessage = ({ data }) => { chain = chain.then(() => handle(data)); };
async function handle(data) {
  try {
    if (data.type === 'load') {
      asr = await pipeline('automatic-speech-recognition', 'onnx-community/whisper-base.en', {
        device: 'webgpu', dtype: { encoder_model: 'fp32', decoder_model_merged: 'q4' },
        progress_callback: (p) => p.status === 'progress' && postMessage({ type: 'progress', value: p.progress / 100 }),
      });
      await asr(new Float32Array(16000));
      postMessage({ type: 'ready' });
    } else {
      const t = performance.now();
      const r = await asr(data.audio);
      postMessage({ type: 'text', id: data.id, text: r.text.trim(), ms: performance.now() - t });
    }
  } catch (e) { postMessage({ type: 'error', id: data.id, message: String(e?.message || e) }); }
}
