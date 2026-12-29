// Times the ZONOS3-Mini voice on its own in headless Chrome and saves the clips. Usage: [URL=http://localhost:5179] node test/voice-bench.mjs <chrome profile dir> <out dir> [jobs.json]
// jobs: [{ name, text, voice, controls }]. Prints time to first sound, total time and how many times faster than real time.
import puppeteer from 'puppeteer-core';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const BASE = process.env.URL || 'http://localhost:5178', [profile, out, file] = process.argv.slice(2); mkdirSync(out, { recursive: true });
const jobs = file ? JSON.parse(readFileSync(file, 'utf8')) : ['Fine.', "It's the king of heroes.", 'I ask of you: are you my Master?', 'I regret what I could not save. Not the choice. A king who regrets the crown has already abandoned her people.'].map((text, i) => ({ name: `plain-${i}`, text }));
const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, userDataDir: profile, protocolTimeout: 600000, args: ['--enable-unsafe-webgpu', '--mute-audio'] });
const p = await b.newPage(); p.on('console', (m) => ['error', 'warn'].includes(m.type()) && console.log('  console:', m.text().slice(0, 240))); p.on('pageerror', (e) => console.log('  pageerror', e.message));
await p.goto(`${BASE}/style.css`);
console.log('load', await p.evaluate(async () => {
  const t0 = performance.now(), w = new Worker('/js/zonos/worker.js', { type: 'module' }), c = new Worker('/js/zonos/codec-worker.js', { type: 'module' }), ch = new MessageChannel(), jobs = new Map(); let id = 0;
  await new Promise((ok, no) => {
    w.onerror = (e) => no(new Error('worker: ' + e.message)); c.onerror = (e) => no(new Error('codec: ' + e.message));
    w.onmessage = ({ data: m }) => { if (m.type === 'ready') ok(); else if (m.type === 'fatal') no(new Error(m.message)); else if (jobs.has(m.id)) jobs.get(m.id)(m); };
    c.postMessage({ type: 'port' }, [ch.port2]); w.postMessage({ type: 'init', base: `${location.origin}/models/Zyphra/ZONOS3-Mini/web/`, cache: false, voicesPcm: {}, codecPort: ch.port1 }, [ch.port1]);
  });
  window.say = (body) => new Promise((ok, no) => {
    const n = ++id, t = performance.now(), parts = [], at = []; let status = 0;
    jobs.set(n, (m) => {
      if (m.type === 'res') status = m.status;
      else if (m.type === 'chunk') { parts.push(new Uint8Array(m.data)); at.push([Math.round(performance.now() - t), m.data.byteLength / 4 / 44100]); }
      else if (m.type === 'end') { jobs.delete(n); const all = new Uint8Array(parts.reduce((a, x) => a + x.length, 0)); let o = 0; for (const x of parts) { all.set(x, o); o += x.length; }
        if (status !== 200) return no(new Error(new TextDecoder().decode(all).slice(0, 400)));
        let s = ''; for (let i = 0; i < all.length; i += 32768) s += String.fromCharCode(...all.subarray(i, i + 32768)); ok({ at, ms: performance.now() - t, seconds: all.length / 4 / 44100, b64: btoa(s) }); }
    });
    const raw = new TextEncoder().encode(JSON.stringify(body)).buffer; w.postMessage({ type: 'req', id: n, method: 'POST', path: '/v2/generate', headers: { 'content-type': 'application/json' }, body: raw }, [raw]);
  });
  return Math.round(performance.now() - t0) + ' ms';
}));
const wav = (f32) => { const n = f32.length, d = Buffer.alloc(44 + n * 2); d.write('RIFF', 0); d.writeUInt32LE(36 + n * 2, 4); d.write('WAVEfmt ', 8); d.writeUInt32LE(16, 16); d.writeUInt16LE(1, 20); d.writeUInt16LE(1, 22); d.writeUInt32LE(44100, 24); d.writeUInt32LE(88200, 28); d.writeUInt16LE(2, 32); d.writeUInt16LE(16, 34); d.write('data', 36); d.writeUInt32LE(n * 2, 40); for (let i = 0; i < n; i++) d.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(f32[i] * 32767))), 44 + i * 2); return d; };
for (const j of jobs) {
  try {
    const { name, text, voice = 'default_b78b28baf5c31a1d', controls, ...rest } = j;
    const r = await p.evaluate((x) => window.say(x), { text, language: 'en_us', stream: true, speaker_mode: 'embedding', speaker_embedding_id: voice, seed: 7, ...(controls && Object.keys(controls).length ? { controls } : {}), ...rest });
    const raw = Buffer.from(r.b64, 'base64'), f = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)); writeFileSync(`${out}/${name}.wav`, wav(f));
    console.log(`${name.padEnd(22)} first ${String(r.at[0]?.[0]).padStart(5)} ms | all ${Math.round(r.ms).toString().padStart(5)} ms | ${r.seconds.toFixed(2)} s of speech | ${(r.seconds * 1000 / r.ms).toFixed(1)}x | chunks ${r.at.slice(0, 5).map(([a, s]) => `${a}:${s.toFixed(2)}`).join(' ')}`);
  } catch (e) { console.log(j.name, 'FAILED', e.message); }
}
await b.close();
