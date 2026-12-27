// Checks the Persona dialog in the real page without waking the models. Usage: [URL=http://localhost:5179] node test/persona-ui.mjs <chrome profile dir> [screenshot dir]
import puppeteer from 'puppeteer-core';
import { writeFileSync, mkdirSync } from 'node:fs';
const BASE = process.env.URL || 'http://localhost:5178';
const [profile, shots] = process.argv.slice(2);
const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, userDataDir: profile, defaultViewport: { width: 1280, height: 860 } });
const p = await b.newPage(); p.on('pageerror', (e) => console.log('pageerror', e.message));
let bad = 0; const check = (n, ok, extra = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', n, extra); };
const shot = async (n) => { if (shots) { mkdirSync(shots, { recursive: true }); await p.screenshot({ path: `${shots}/${n}.png` }); } };
const text = (sel) => p.$eval(sel, (e) => (e.matches('textarea,input,select') ? e.value : e.textContent));
const loaded = () => p.waitForFunction(() => window.bot?.events.some((e) => e.type === 'persona'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
try {
  await p.goto(`${BASE}/?persona=alice`); await loaded();
  check('Alice is the default', (await text('#hello')) === 'Say hello to Alice.' && (await p.title()) === 'Alice' && (await text('#wake')) === 'Wake her up', `${await text('#hello')} | ${await p.title()} | ${await text('#wake')}`);
  await p.click('#open-persona'); await p.waitForSelector('#persona[open]'); await wait(400);
  const opts = await p.$$eval('#persona-file option', (o) => o.map((x) => x.value)); check('folder is listed', opts.includes('alice') && opts.includes('sage'), opts.join(','));
  check('editor shows the card', /^---\nname: Alice/.test(await text('#persona-text')));
  check('a good card is marked good', /Looks good/.test(await text('#persona-check')), await text('#persona-check'));
  await shot('persona-dialog');
  await p.$eval('#persona-text', (e) => { e.value = e.value.replace(/^name: Alice$/m, ''); e.dispatchEvent(new Event('input')); }); await wait(500);
  check('a missing name is caught and Apply is disabled', /needs a name/.test(await text('#persona-check')) && (await p.$eval('#persona-apply', (e) => e.disabled)), await text('#persona-check'));
  await p.select('#persona-file', 'sage'); await p.waitForFunction(() => /name: Sage/.test(document.querySelector('#persona-text').value)); check('picking a file loads it', true);
  // a Tavern card PNG goes through the file picker
  const chunk = (type, data) => { const len = new Uint8Array(4); new DataView(len.buffer).setUint32(0, data.length); return [...len, ...type.split('').map((c) => c.charCodeAt(0)), ...data, 0, 0, 0, 0]; };
  const card = { spec: 'chara_card_v2', data: { name: 'Mira', description: '{{char}} is a ship\'s navigator. She is calm and precise.', first_mes: 'Welcome aboard.', mes_example: '<START>\n{{user}}: Where are we?\n{{char}}: Three days out.' } };
  const b64 = Buffer.from(JSON.stringify(card)).toString('base64'), bytes = [...'chara'].map((c) => c.charCodeAt(0)).concat(0, [...b64].map((c) => c.charCodeAt(0)));
  const png = `${profile}/mira.png`; writeFileSync(png, Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...chunk('IHDR', new Array(13).fill(0)), ...chunk('tEXt', bytes), ...chunk('IEND', [])]));
  await (await p.$('#persona-import')).uploadFile(png); await p.waitForFunction(() => /name: Mira/.test(document.querySelector('#persona-text').value));
  check('a PNG character card imports', /# Personality\nMira is a ship's navigator/.test(await text('#persona-text')) && /she\/her/.test(await text('#persona-text')));
  await p.select('#persona-file', 'sage'); await p.waitForFunction(() => /name: Sage/.test(document.querySelector('#persona-text').value));
  await p.click('#persona-apply'); await p.waitForFunction(() => document.querySelector('#hello').textContent === 'Say hello to Sage.');
  check('Apply changes the page', (await text('#wake')) === 'Wake him up' && (await p.title()) === 'Sage' && (await text('#open-notes')) === 'What he knows' && /^An old friend/.test(await text('#tagline')));
  await shot('sage-intro');
  await p.goto(`${BASE}/`); await loaded(); check('the choice survives a plain visit', (await text('#hello')) === 'Say hello to Sage.', await text('#hello'));
  await p.goto(`${BASE}/?persona=alice`); await loaded(); check('?persona= in the address switches', (await text('#hello')) === 'Say hello to Alice.', await text('#hello'));
  await p.goto(`${BASE}/?persona=nope`); await loaded(); check('an unknown file falls back to Alice', (await text('#hello')) === 'Say hello to Alice.', await text('#hello'));
} catch (e) { bad++; console.log('FAIL', e.message); await shot('error'); }
await b.close(); process.exit(bad ? 1 : 0);
