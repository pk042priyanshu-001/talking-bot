// Measures clips made by voice-bench.mjs: pitch, spread, loudness, length and whether Whisper hears the right words. Usage: node test/voice-measure.mjs <dir> <jobs.json>
import { readFileSync } from 'node:fs';
import { pipeline, env } from '@huggingface/transformers';
env.allowRemoteModels = false; env.localModelPath = new URL('../models/', import.meta.url).pathname;
const [dir, file] = process.argv.slice(2), jobs = JSON.parse(readFileSync(file, 'utf8'));
const asr = await pipeline('automatic-speech-recognition', 'onnx-community/whisper-base.en', { dtype: { encoder_model: 'fp32', decoder_model_merged: 'q4' } });
const words = (s) => s.toLowerCase().replace(/[^a-z0-9' ]/g, ' ').split(/\s+/).filter(Boolean);
const wer = (a, b) => { const d = Array.from({ length: a.length + 1 }, (_, i) => [i]); for (let j = 1; j <= b.length; j++) d[0][j] = j; for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] !== b[j - 1])); return d[a.length][b.length] / a.length; };
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1] || 0; }, pct = (a, p) => [...a].sort((x, y) => x - y)[Math.floor(a.length * p)] || 0;
console.log('clip'.padEnd(24), 'pitchHz  spread(st)  dB     secs  WER  heard');
for (const j of jobs) {
  let raw; try { raw = readFileSync(`${dir}/${j.name}.wav`); } catch { continue; }
  const n = (raw.length - 44) / 2, x = new Float32Array(n); for (let i = 0; i < n; i++) x[i] = raw.readInt16LE(44 + i * 2) / 32768;
  const y = new Float32Array(Math.floor(n * 16000 / 44100)); for (let i = 0; i < y.length; i++) { const a = i * 44100 / 16000, k = Math.floor(a); let s = 0, c = 0; for (let q = k - 1; q <= k + 1; q++) if (q >= 0 && q < n) { s += x[q]; c++; } y[i] = s / c; }
  const f0 = [], db = []; let first = -1, last = 0;
  for (let i = 0; i + 800 < y.length; i += 160) {
    let e = 0; for (let k = 0; k < 800; k++) e += y[i + k] ** 2; const r = Math.sqrt(e / 800); if (r < .008) continue; if (first < 0) first = i; last = i + 800; db.push(20 * Math.log10(r));
    let best = 0, lag = 0; for (let L = 32; L < 230; L++) { let c = 0, a = 0, b = 0; for (let k = 0; k < 800 - L; k++) { c += y[i + k] * y[i + k + L]; a += y[i + k] ** 2; b += y[i + k + L] ** 2; } const v = c / Math.sqrt(a * b + 1e-9); if (v > best + .01) { best = v; lag = L; } }
    if (best > .7) f0.push(16000 / lag);
  }
  const text = (await asr(y)).text.trim();
  console.log(j.name.padEnd(24), med(f0).toFixed(0).padStart(6), (12 * Math.log2(pct(f0, .9) / pct(f0, .1))).toFixed(1).padStart(9), med(db).toFixed(1).padStart(9), ((last - first) / 16000).toFixed(2).padStart(6), wer(words(j.text), words(text)).toFixed(2).padStart(6), ' ', text.slice(0, 70));
}
