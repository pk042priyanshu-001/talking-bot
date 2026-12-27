// Drives the real app in Chrome with recorded speech. Usage: node test/e2e.mjs <clips dir> <chrome profile dir>
import puppeteer from 'puppeteer-core';
const BASE = process.env.URL || 'http://localhost:5178'; import { readFileSync } from 'node:fs';
const [clips, profile] = process.argv.slice(2);
const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, userDataDir: profile, protocolTimeout: 240000,
  args: ['--enable-unsafe-webgpu', '--autoplay-policy=no-user-gesture-required', '--mute-audio', '--window-size=1280,800'], defaultViewport: { width: 1280, height: 800 } });
const page = await b.newPage(); page.on('console', (m) => ['error', 'warn'].includes(m.type()) && console.log('  console:', m.text().slice(0, 300))); page.on('pageerror', (e) => console.log('  pageerror:', e.message)); page.on('response', (r) => r.status() >= 400 && console.log('  http', r.status(), r.url()));
await page.evaluateOnNewDocument(() => {
  const c = new AudioContext({ sampleRate: 48000 }), d = c.createMediaStreamDestination();
  const hum = c.createGain(); hum.gain.value = 0.0003; const o = c.createOscillator(); o.connect(hum).connect(d); o.start();
  navigator.mediaDevices.getUserMedia = async () => { await c.resume(); return d.stream; };
  window.sayClip = async (b64) => { const a = await c.decodeAudioData(Uint8Array.from(atob(b64), (x) => x.charCodeAt(0)).buffer); const s = c.createBufferSource(); s.buffer = a; s.connect(d); s.start(); return a.duration; };
});
await page.goto(`${BASE}/?persona=alice${process.env.BRAIN ? `&brain=${process.env.BRAIN}` : ''}`); await page.waitForFunction(() => document.querySelectorAll('#gallery .char').length > 0);
const setNotes = async (t) => { await page.click('#open-notes'); await page.waitForSelector('#notes[open]'); await page.$eval('#notes-text', (e, t) => { e.value = t; }, t); await page.click('#save-notes'); await wait(200); };
const shot = (n) => page.screenshot({ path: `${clips}/${n}.png` });
const ev = () => page.evaluate(() => window.bot.events);
let mark = 0;
const until = async (type, ms = 30000) => { const end = Date.now() + ms; for (;;) { const e = await ev(); const i = e.findIndex((x, k) => k >= mark && x.type === type); if (i >= 0) { mark = i + 1; return e[i]; } if (Date.now() > end) throw new Error(`timed out waiting for ${type}; last: ${JSON.stringify(e.slice(-6))}`); await new Promise((r) => setTimeout(r, 40)); } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const clip = (n) => page.evaluate((x) => window.sayClip(x), readFileSync(`${clips}/${n}.wav`).toString('base64'));
let bad = 0; const check = (n, ok, extra = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', n, extra); };
try {
  await shot('0-asleep'); const t0 = Date.now(); await page.click('#wake'); await wait(1500); await shot('1-loading');
  await until('awake', 150000); await setNotes('My dog is called Biscuit and he is afraid of the mixer.'); console.log('gpu', await page.evaluate(async () => { const i = (await navigator.gpu.requestAdapter()).info; return i.vendor + ' ' + i.architecture + ' ' + i.description; })); console.log('woke in', ((Date.now() - t0) / 1000).toFixed(1), 's'); await until('say'); await wait(1200); await shot('2-greeting'); await until('turn-done');
  await clip('q1'); console.log('heard:', (await until('heard')).text); let a = await until('first-audio'); check('replied', true, a.seconds + ' s'); await wait(900); await shot('3-story');
  await clip('back'); await until('paused-for-you'); let h = await until('heard'); let after = (await ev()).slice(mark)[0]; check('backchannel does not stop it', after?.type === 'backchannel', h.text);
  await wait(1000); await clip('barge'); await until('paused-for-you'); h = await until('heard'); const cut = await until('cut-off'); check('interrupted', cut.heard.length > 0, `heard "${h.text}" | bot remembers saying: "${cut.heard}"`); a = await until('first-audio'); console.log('reply after', a.seconds, 's'); await wait(700); await shot('4-after-interrupt');
  await clip('stop'); await until('stopped'); check('stop works', true); await wait(600);
  await clip('dog'); await until('first-audio').then((x) => console.log('reply after', x.seconds, 's')); mark--; await until('turn-done'); let e = await ev(); let said = e.filter((x) => x.type === 'say').slice(-4).map((x) => x.text).join(' '); check('uses the notes', /biscuit/i.test(said), said);
  await clip('calc'); const tool = await until('tool'); check('calculator fires from speech', tool.tool === 'calc' && /391/.test(tool.note), tool.note); mark--; await until('turn-done'); e = await ev(); said = e.filter((x) => x.type === 'say').slice(-4).map((x) => x.text).join(' '); check('says the answer', /391/.test(said), said);
  await clip('everest'); const t2 = Date.now(); const web = await until('tool', 45000); check('web search fires from speech', web.tool === 'search' && /Everest/.test(web.note), `${((Date.now() - t2) / 1000).toFixed(1)} s for the lookup`); mark--; await until('turn-done', 60000); e = await ev(); said = e.filter((x) => x.type === 'say').slice(-5).map((x) => x.text).join(' '); check('answers from the web', /8[,.]?8\d\d/.test(said), said);
  await clip('half1'); await until('heard'); await wait(250); await clip('half2'); await until('heard'); await until('first-audio'); const you = await page.$eval('#you', (x) => x.textContent); check('joins a paused sentence', /thinking/i.test(you) && /history/i.test(you), you);
  await page.click('#open-notes'); await wait(300); await shot('6-notes'); await page.keyboard.press('Escape'); await page.setViewport({ width: 390, height: 780 }); await wait(500); await shot('7-narrow');
} catch (e) { bad++; console.log('FAIL', e.message); await shot('error'); }
console.log((await ev()).map((e) => JSON.stringify(e)).join('\n'));
await b.close(); process.exit(bad ? 1 : 0);
