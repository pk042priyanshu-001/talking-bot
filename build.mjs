import { build } from 'esbuild';
import { cpSync, mkdirSync, readdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
const nm = 'node_modules/', out = 'public/';
const copy = (dir, re, to) => { mkdirSync(out + to, { recursive: true }); for (const f of readdirSync(nm + dir)) if (re.test(f)) cpSync(nm + dir + '/' + f, out + to + '/' + f); };
copy('onnxruntime-web/dist', /^ort-wasm-simd-threaded.*\.(wasm|mjs)$/, 'ort');
copy('@ricky0123/vad-web/node_modules/onnxruntime-web/dist', /^ort-wasm-simd-threaded\.(wasm|mjs)$/, 'vad');
copy('@ricky0123/vad-web/dist', /^(silero_vad_v5\.onnx|vad\.worklet\.bundle\.min\.js)$/, 'vad');
mkdirSync(out + 'js/zonos', { recursive: true }); for (const f of ['worker.js', 'codec-worker.js']) cpSync('vendor/zonos3/' + f, out + 'js/zonos/' + f);   // the voice engine, prebuilt from Zyphra's source
copy('@fontsource-variable/bricolage-grotesque/files', /latin-(wght|standard)-normal\.woff2$/, 'fonts');
// WebLLM throws the whole KV cache away after an interrupted or max_tokens-limited reply (one sampled token never made it into the
// cache) and re-reads the entire prompt: ~9 s here. Nova gets cut off all the time, so a one-token gap in her memory is the better deal.
const keepCache = { name: 'keep-kv-cache-after-interrupt', setup(b) { b.onLoad({ filter: /@mlc-ai[\/\\]web-llm[\/\\]lib[\/\\]index\.js$/ }, async (a) => {
  const s = await readFile(a.path, 'utf8'), needle = /previousFinishReason === "abort" \|\|\s*previousFinishReason === "length" \|\|\s*/;
  if (!needle.test(s)) throw new Error('web-llm changed: the KV-cache patch in build.mjs no longer applies');
  return { contents: s.replace(needle, ''), loader: 'js' }; }); } };
await build({
  plugins: [keepCache],
  entryPoints: { app: 'src/app.js', 'llm.worker': 'src/llm.worker.js', 'stt.worker': 'src/stt.worker.js', 'tts.worker': 'src/tts.worker.js', 'embed.worker': 'src/embed.worker.js' },
  bundle: true, format: 'esm', platform: 'browser', target: 'chrome120', outdir: 'public/js', minify: true, logLevel: 'error',
  conditions: ['browser'], loader: { '.md': 'text' },   // personas/alice.md is bundled as the built-in card
});
console.log('built');
