// Memory index: a tiny sentence-embedding model (MiniLM, 23 MB) turns text into 384 numbers, so old chats can be searched by meaning.
import './local-fetch.js';
import { pipeline, env } from '@huggingface/transformers';
env.useBrowserCache = false; env.allowLocalModels = false;
env.backends.onnx.wasm.wasmPaths = '/ort/';
let embed, chain = Promise.resolve();
self.onmessage = ({ data }) => { chain = chain.then(() => handle(data)); };
async function handle(data) {
  try {
    if (data.type === 'load') {
      embed = await pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2', { device: 'wasm', dtype: 'q8' });
      await embed('warm up', { pooling: 'mean', normalize: true });
      postMessage({ type: 'ready' });
    } else {
      const t = performance.now();
      const r = await embed(data.texts, { pooling: 'mean', normalize: true });
      const [n, d] = r.dims, vectors = []; for (let i = 0; i < n; i++) vectors.push(Array.from(r.data.slice(i * d, (i + 1) * d)));
      postMessage({ type: 'vectors', id: data.id, vectors, ms: performance.now() - t });
    }
  } catch (e) { postMessage({ type: 'error', id: data.id, message: String(e?.message || e) }); }
}
