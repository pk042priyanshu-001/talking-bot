// How long from pressing Enter until she is heard, step by step, for short typed turns. Run it with nothing else using the graphics chip.
// Usage: [URL=...] [QUERY=brain=llama8b] node test/heard.mjs <chrome profile dir>
import puppeteer from 'puppeteer-core'; import { execSync } from 'node:child_process';
const BASE = process.env.URL || 'http://localhost:5178', QUERY = '?' + (process.env.QUERY || ''), [profile] = process.argv.slice(2), wait = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, userDataDir: profile, protocolTimeout: 240000, args: ['--enable-unsafe-webgpu', '--autoplay-policy=no-user-gesture-required', '--mute-audio'] });
const p = await b.newPage(); p.on('pageerror', (e) => console.log('pageerror', e.message)); await p.evaluateOnNewDocument(() => { navigator.mediaDevices.getUserMedia = async () => { throw new Error('no mic'); }; });
await p.goto(BASE + QUERY); await p.waitForSelector('#wake:not([disabled])'); const w0 = Date.now(); await p.click('#wake');
const ev = () => p.evaluate(() => window.bot.events); const until = async (from, type, ms = 90000) => { const end = Date.now() + ms; for (;;) { const e = (await ev()).slice(from), h = e.find((x) => x.type === type); if (h) return h; if (Date.now() > end) throw new Error('timed out: ' + type); await wait(40); } };
await until(0, 'primed', 200000); console.log(`awake and primed after ${((Date.now() - w0) / 1000).toFixed(1)} s, brain ${(await ev()).find((e) => e.type === 'brain')?.id || ''}`);
for (const s of process.env.SAY ? process.env.SAY.split('|') : ['Hi there.', 'Tell me a joke.', 'What is 17 times 23?', 'Do you like rain?', 'Explain how black holes form, in detail.']) {
  await wait(1200); const n = (await ev()).length, t0 = Date.now(); await p.evaluate((s) => { document.querySelector('#line').value = s; document.querySelector('#type').requestSubmit(); }, s);
  const a = await until(n, 'first-audio'), wall = Date.now() - t0; await until(n, 'turn-done', 150000); const e = (await ev()).slice(n), at0 = e[0].at;
  const says = e.filter((x) => x.type === 'say'), voiced = e.filter((x) => x.type === 'voiced'), gaps = says.slice(1).map((x, i) => Math.max(0, x.at - says[i].at - voiced[i].seconds * 1000));   // silence she leaves while the next line is still being made
  if (says.length > 1) console.log(`         silences between ${says.length} lines: ${gaps.map((g) => (g / 1000).toFixed(1)).join(' ')} s | brain wrote ${e.find((x) => x.type === 'usage')?.decode_tps} tokens/s`);
  console.log(`${String(wall).padStart(5)} ms | ${e.filter((x) => ['asking', 'mood', 'first-token', 'voiced', 'first-audio', 'brain-done'].includes(x.type)).slice(0, 7).map((x) => `${x.type}${x.type === 'voiced' ? `(${x.ms})` : ''} +${x.at - at0}`).join('  ')} | read ${e.find((x) => x.type === 'usage')?.prefilled} tokens at ${e.find((x) => x.type === 'usage')?.prefill_tps}/s${e.some((x) => x.type === 'error') ? ' ERROR ' + JSON.stringify(e.find((x) => x.type === 'error')) : ''} | ${s}`);
}
for (const x of (await ev()).filter((x) => x.type === 'error')) console.log('ERROR', JSON.stringify(x)); console.log('Chrome memory', execSync(`ps -axo rss,command | grep -F -- "${profile}" | grep -v grep | awk '{s+=$1} END {print int(s/1024)}'`).toString().trim(), 'MB,', execSync('memory_pressure | tail -1').toString().trim());
await b.close();
