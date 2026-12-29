// Voice: ZONOS3-Mini turns each sentence into audio, steered by the mood of the line.
// The engine itself is Zyphra's (vendor/zonos3): one worker for the model, one for the audio codec. This file talks to it.
import { VOICE_IDS } from './persona.js';
import { voiceControls } from './mood.js';
import { spoken } from './text.js';
const RATE = 44100, BASE = `${self.location.origin}/models/Zyphra/ZONOS3-Mini/web/`;
let engine, codec, current = 0, chain = Promise.resolve(), nextId = 0, running = null;
const jobs = new Map();

function load() {
  return new Promise((ok, no) => {
    engine = new Worker('/js/zonos/worker.js', { type: 'module' }); codec = new Worker('/js/zonos/codec-worker.js', { type: 'module' }); const link = new MessageChannel();
    engine.onerror = codec.onerror = (e) => { const err = new Error(e.message || 'the voice engine stopped'); no(err); for (const j of jobs.values()) j.no(err); jobs.clear(); };
    engine.onmessage = ({ data: m }) => {
      if (m.type === 'progress') return postMessage({ type: 'progress', value: m.loaded / m.total });
      if (m.type === 'ready') return ok();
      if (m.type === 'fatal') { const err = new Error(m.message); no(err); for (const j of jobs.values()) j.no(err); jobs.clear(); return; }
      const j = jobs.get(m.id); if (!j) return;
      if (m.type === 'res') j.status = m.status; else if (m.type === 'chunk') j.parts.push(new Uint8Array(m.data));
      else if (m.type === 'end') { jobs.delete(m.id); const all = new Uint8Array(j.parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of j.parts) { all.set(p, o); o += p.length; } if (j.status === 200) j.ok(new Float32Array(all.buffer)); else j.no(new Error(new TextDecoder().decode(all).slice(0, 200))); }
    };
    codec.postMessage({ type: 'port' }, [link.port2]);
    engine.postMessage({ type: 'init', base: BASE, cache: false, voicesPcm: {}, codecPort: link.port1 }, [link.port1]);   // cache off: the files are already on this disk
  });
}
function generate(body) {
  const id = ++nextId, raw = new TextEncoder().encode(JSON.stringify(body)).buffer; running = id;
  return new Promise((ok, no) => { jobs.set(id, { ok, no, parts: [], status: 0 }); engine.postMessage({ type: 'req', id, method: 'POST', path: '/v2/generate', headers: { 'content-type': 'application/json' }, body: raw }, [raw]); }).finally(() => { if (running === id) running = null; });
}
// The engine very rarely stops answering. She must not go mute for good, so a line gets a time limit; then the engine is started afresh and the line tried once more.
const within = (p, ms, what) => { let timer; return Promise.race([p, new Promise((_, no) => { timer = setTimeout(() => no(Object.assign(new Error(`${what} took longer than ${ms / 1000} s`), { stalled: true })), ms); })]).finally(() => clearTimeout(timer)); };
async function start() {
  for (let left = 2; ; left--) {
    engine?.terminate(); codec?.terminate(); jobs.clear(); running = null;
    try { return await within(load().then(() => generate(request({ text: 'Hello there, warming up.', card: { voice: 'savannah', speed: 1 } }))), 45000, 'starting the voice'); } catch (e) { if (left <= 1 || !e.stalled) throw e; }
  }
}
async function voice(d) {
  const limit = 5000 + d.text.length * 60;   // she needs under a second as a rule, a few when the brain is busy too
  try { return await within(generate(request(d)), limit, 'a line'); }
  catch (e) { if (!e.stalled) throw e; postMessage({ type: 'restarted', message: e.message }); await start(); if (d.turn < current) return new Float32Array(0); return within(generate(request(d)), limit, 'a line, again,'); }
}
// Cut the silence at both ends and bring every line to about the same loudness; a quarter of the difference stays, so a hush is still a hush.
export function finish(a) {
  let s = 0, e = a.length - 1, sum = 0, n = 0;
  while (s < e && Math.abs(a[s]) < .008) s++; while (e > s && Math.abs(a[e]) < .008) e--;
  const out = a.slice(Math.max(0, s - RATE * .02), Math.min(a.length, e + RATE * .14));
  for (let i = 0; i + 882 <= out.length; i += 882) { let q = 0; for (let k = 0; k < 882; k++) q += out[i + k] ** 2; if (q / 882 > 1e-4) { sum += q; n += 882; } }
  if (n) { const db = 10 * Math.log10(sum / n); let g = 10 ** ((-19 - db) * .75 / 20), peak = 0; for (const v of out) peak = Math.max(peak, Math.abs(v)); g = Math.min(g, .95 / (peak || 1), 6); for (let i = 0; i < out.length; i++) out[i] *= g; }
  return out;
}
const request = (d) => ({ text: spoken(d.text), language: 'en_us', stream: true, speaker_mode: 'embedding', speaker_embedding_id: VOICE_IDS[d.card.voice], controls: voiceControls(d.card, d.mood) });
self.onmessage = ({ data }) => {
  if (data.type === 'cancel') { current = data.turn; if (running) engine.postMessage({ type: 'abort', id: running }); return; }
  chain = chain.then(async () => {
    const who = { turn: data.turn, n: data.n, who: data.who };
    try {
      if (data.type === 'load') { await start(); return postMessage({ type: 'ready' }); }
      if (data.turn < current) return;
      const t = performance.now(), audio = finish(await voice(data));
      if (data.turn < current) return;
      postMessage({ type: 'audio', ...who, text: data.text, mood: data.mood, rate: RATE, audio, ms: performance.now() - t }, [audio.buffer]);
    } catch (e) { postMessage({ type: 'error', ...who, message: String(e?.message || e) }); }
  });
};
