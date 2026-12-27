// Voice: Kokoro turns each sentence into audio.
import './local-fetch.js';
import { KokoroTTS, env } from 'kokoro-js';
env.wasmPaths = '/ort-voice/';
let tts, current = 0, chain = Promise.resolve();
const trim = (a, rate) => {
  let s = 0, e = a.length - 1;
  while (s < e && Math.abs(a[s]) < 0.01) s++;
  while (e > s && Math.abs(a[e]) < 0.01) e--;
  return a.slice(Math.max(0, s - rate * 0.02), Math.min(a.length, e + rate * 0.16));
};
self.onmessage = ({ data }) => {
  if (data.type === 'cancel') { current = data.turn; return; }
  chain = chain.then(async () => {
    try {
      if (data.type === 'load') {
        tts = await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', {
          dtype: 'fp32', device: 'webgpu',
          progress_callback: (p) => p.status === 'progress' && postMessage({ type: 'progress', value: p.progress / 100 }),
        });
        await tts.generate('Hello there, warming up.', { voice: 'af_heart' });
        postMessage({ type: 'ready' });
      } else {
        if (data.turn < current) return;
        const t = performance.now();
        const r = await tts.generate(data.text, { voice: data.voice, speed: data.speed });
        const audio = trim(r.audio, r.sampling_rate);
        postMessage({ type: 'audio', turn: data.turn, text: data.text, who: data.who, rate: r.sampling_rate, audio, ms: performance.now() - t }, [audio.buffer]);
      }
    } catch (e) { postMessage({ type: 'error', turn: data.turn, who: data.who, message: String(e?.message || e) }); }
  });
};
