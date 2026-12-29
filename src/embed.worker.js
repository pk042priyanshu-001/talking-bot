// Two tiny readers on the CPU. MiniLM (23 MB) turns text into 384 numbers, so old chats can be searched by meaning.
// go_emotions (125 MB) scores a line for 28 feelings; src/mood.js makes a mood of them.
import './local-fetch.js';
import { pipeline, env } from '@huggingface/transformers';
env.useBrowserCache = false; env.allowLocalModels = false;
env.backends.onnx.wasm.wasmPaths = '/ort/';
let embed, feel, chain = Promise.resolve();
self.onmessage = ({ data }) => { chain = chain.then(() => handle(data)); };
async function handle(data) {
  try {
    if (data.type === 'load') {
      embed = await pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2', { device: 'wasm', dtype: 'q8' });
      await embed('warm up', { pooling: 'mean', normalize: true });
      feel = await pipeline('text-classification', 'SamLowe/roberta-base-go_emotions-onnx', { device: 'wasm', dtype: 'q8' });
      await feel('warm up', { top_k: null });
      postMessage({ type: 'ready' });
    } else if (data.type === 'feel') {
      const t = performance.now(), r = await feel(data.text.slice(0, 600), { top_k: null });
      postMessage({ type: 'vectors', id: data.id, vectors: Object.fromEntries(r.map((x) => [x.label, x.score])), ms: performance.now() - t });
    } else {
      const t = performance.now();
      const r = await embed(data.texts, { pooling: 'mean', normalize: true });
      const [n, d] = r.dims, vectors = []; for (let i = 0; i < n; i++) vectors.push(Array.from(r.data.slice(i * d, (i + 1) * d)));
      postMessage({ type: 'vectors', id: data.id, vectors, ms: performance.now() - t });
    }
  } catch (e) { postMessage({ type: 'error', id: data.id, message: String(e?.message || e) }); }
}
