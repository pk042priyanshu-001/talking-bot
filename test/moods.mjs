// Talks to a character in the running app and shows the mood of every line, how long until she is heard, and a picture of the sphere in each mood.
// Usage: [URL=...] [QUERY=persona=saber] node test/moods.mjs <chrome profile dir> [screenshot dir]
import puppeteer from 'puppeteer-core'; import { mkdirSync } from 'node:fs';
const BASE = process.env.URL || 'http://localhost:5178', QUERY = '?' + (process.env.QUERY || 'persona=alice'), [profile, shots] = process.argv.slice(2);
const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, userDataDir: profile, protocolTimeout: 240000, defaultViewport: { width: 1100, height: 760 }, args: ['--enable-unsafe-webgpu', '--autoplay-policy=no-user-gesture-required', '--mute-audio'] });
let bad = 0; const check = (n, ok, extra = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', n, extra); }, wait = (ms) => new Promise((r) => setTimeout(r, ms));
try {
  const p = await b.newPage(); p.on('pageerror', (e) => { bad++; console.log('pageerror', e.message); }); p.on('requestfailed', (r) => console.log('request failed', r.url().slice(0, 120)));
  await p.evaluateOnNewDocument(() => { navigator.mediaDevices.getUserMedia = async () => { throw new Error('no mic'); }; });
  await p.goto(BASE + QUERY); await p.waitForSelector('#wake:not([disabled])'); await p.click('#wake');
  const ev = () => p.evaluate(() => window.bot.events), count = async () => (await ev()).length;
  const until = async (from, type, ms = 60000) => { const end = Date.now() + ms; for (;;) { const e = (await ev()).slice(from), hit = e.find((x) => x.type === type); if (hit) return hit; if (Date.now() > end) throw new Error(`timed out waiting for ${type}: ${JSON.stringify(e.slice(-6))}`); await wait(40); } };
  await until(0, 'primed', 300000); console.log('load', JSON.stringify((await ev()).filter((e) => /ready|loaded|brain$|error/i.test(e.type)).map((e) => [e.at, e.type, e.error || '']))); await wait(3000);
  const type = (s) => p.evaluate((s) => { document.querySelector('#line').value = s; document.querySelector('#type').requestSubmit(); }, s);
  const seen = new Set();
  async function turn(s, want) {
    const n = await count(), t0 = Date.now(); await type(s); await until(n, 'first-audio'); const heard = Date.now() - t0; await wait(1100);
    const now = await p.evaluate(() => ({ mood: document.body.dataset.mood, status: document.querySelector('#status').textContent }));
    if (shots) { mkdirSync(shots, { recursive: true }); await p.screenshot({ path: `${shots}/${now.mood || 'plain'}.png` }); } seen.add(now.mood);
    await until(n, 'turn-done', 60000); const e = (await ev()).slice(n);
    console.log(`\n> ${s}   [heard after ${heard} ms, voice ${e.filter((x) => x.type === 'voiced').map((x) => x.ms).join('/')} ms, screen says "${now.status}"]`); for (const x of e.filter((x) => x.type === 'say')) console.log(`   ${(x.mood || 'plain').padEnd(10)} ${x.text}`);
    for (const x of e.filter((x) => /error/i.test(x.type))) { bad++; console.log('   ERROR', JSON.stringify(x)); }
    const first = e.find((x) => x.type === 'mood')?.mood; if (want) check(`reacts ${want}`, first === want || e.some((x) => x.type === 'say' && x.mood === want), `first ${first}`);
  }
  await turn('You are really cute when you talk, you know that?', 'flustered'); await turn('Siri is so much better than you, honestly.', 'angry'); await turn('I had a really bad day. I feel like crying.', 'tender'); await turn('Guess what, I just won the lottery! We are rich!'); await turn('What is 17 times 23?'); await turn('Tell me a scary ghost story, two sentences.');
  await wait(6800); const rest = await p.evaluate(() => document.body.dataset.mood); check('she calms down when quiet', !rest, rest);
  console.log('\nseen:', [...seen].join(', '), '| page memory', Math.round((await p.metrics()).JSHeapUsedSize / 1e6), 'MB');
} catch (e) { bad++; console.log('STOPPED', e.message); } finally { await b.close(); }
console.log(bad ? `${bad} problem(s)` : 'all good'); process.exit(bad ? 1 : 0);
