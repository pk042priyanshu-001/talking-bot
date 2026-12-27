// Typed turns against the running app, printing first-token latency per turn (tool turns and an interruption included). Usage: node test/latency.mjs <chrome profile dir>
import puppeteer from 'puppeteer-core';
const BASE = process.env.URL || 'http://localhost:5178', QUERY = process.env.QUERY ? '?' + process.env.QUERY : '';   // QUERY=brain=llama8b&ctx=8192
const [profile] = process.argv.slice(2);
const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, userDataDir: profile, protocolTimeout: 240000, args: ['--enable-unsafe-webgpu', '--autoplay-policy=no-user-gesture-required', '--mute-audio'] });
const p = await b.newPage(); p.on('pageerror', (e) => console.log('pageerror', e.message));
await p.evaluateOnNewDocument(() => { navigator.mediaDevices.getUserMedia = async () => { throw new Error('no mic'); }; });
await p.goto(BASE + QUERY); await p.evaluate(() => { localStorage.notes = 'My dog is called Biscuit.'; localStorage.visits = 5; localStorage.talk = 'normal'; }); await p.goto(BASE + QUERY); await p.click('#wake');
const ev = () => p.evaluate(() => window.bot.events);
let mark = 0; const until = async (type, ms = 60000) => { const end = Date.now() + ms; for (;;) { const e = await ev(); const i = e.findIndex((x, k) => k >= mark && x.type === type); if (i >= 0) { mark = i + 1; return e[i]; } if (Date.now() > end) throw new Error('timed out waiting for ' + type); await new Promise((r) => setTimeout(r, 50)); } };
await until('primed', 300000); console.log('brain', JSON.stringify((await ev()).find((e) => e.type === 'brain'))); await new Promise((r) => setTimeout(r, 1500));
const type = (s) => p.evaluate((s) => { document.querySelector('#line').value = s; document.querySelector('#type').requestSubmit(); }, s);
async function turn(s, interruptAfterMs) {
  const m0 = (await ev()).length; await type(s);
  if (interruptAfterMs) { await until('first-audio'); await new Promise((r) => setTimeout(r, interruptAfterMs)); }
  else { const ft = await until('first-token'); await until('turn-done'); const e = (await ev()).slice(m0); const tool = e.find((x) => x.type === 'tool'), u = e.find((x) => x.type === 'usage'); console.log(`${String(ft.ms).padStart(5)} ms first token | prefilled ${u?.prefilled} tok @ ${u?.prefill_tps}/s | ${tool ? 'tool ' + tool.tool : 'no tool'} | ${JSON.stringify(s)} -> ${e.filter((x) => x.type === 'say').map((x) => x.text).join(' ').slice(0, 70)}`); }
}
await turn('Tell me a joke.'); await turn('Another one.'); await turn('What is 17 times 23?'); await turn('And 15 percent of 840?'); await turn('What do you think about cats?');
await turn('Tell me a long story about a dragon.', 1500); await new Promise((r) => setTimeout(r, 300)); console.log('after cut-off:', JSON.stringify(await p.evaluate(async () => { const h = window.bot.history, m = await window.bot.engine.getMessage(); return { last: h.slice(-3).map((x) => [x.role, x.content.length, x.content.slice(0, 50)]), engineMessage: [m.length, m.slice(0, 50)], same: h.at(-1).content === m }; }))); const m1 = (await ev()).length; await turn("Wait, what was the dragon's name?"); console.log((await ev()).slice(m1).filter((x) => ['cut-off', 'brain-done', 'asking', 'first-token', 'usage'].includes(x.type)).map((x) => `${x.at} ${x.type} ${JSON.stringify({ ...x, at: undefined, type: undefined, heard: undefined })}`).join('\n')); await turn('Okay, carry on.');
await turn('Who is the prime minister of India?'); await turn('Thanks. What is my dog called?');
await b.close();
