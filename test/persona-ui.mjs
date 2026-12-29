// Checks the characters screen and the Persona dialog in the real page without waking the models. Usage: [URL=http://localhost:5179] node test/persona-ui.mjs <chrome profile dir> [screenshot dir]
import puppeteer from 'puppeteer-core';
import { writeFileSync, mkdirSync } from 'node:fs';
const BASE = process.env.URL || 'http://localhost:5178';
const [profile, shots] = process.argv.slice(2);
const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, userDataDir: profile, defaultViewport: { width: 1280, height: 900 } });
const p = await b.newPage(); p.on('pageerror', (e) => console.log('pageerror', e.message));
let bad = 0; const check = (n, ok, extra = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', n, extra); };
const shot = async (n) => { if (shots) { mkdirSync(shots, { recursive: true }); await p.screenshot({ path: `${shots}/${n}.png` }); } };
const text = (sel) => p.$eval(sel, (e) => (e.matches('textarea,input,select') ? e.value : e.textContent));
const loaded = () => p.waitForFunction(() => window.bot?.events.some((e) => e.type === 'persona') && document.querySelectorAll('#gallery .char').length > 0);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
try {
  await p.goto(`${BASE}/?persona=alice`); await loaded();
  check('Alice is the default', (await text('#hello')) === 'Say hello to Alice.' && (await p.title()) === 'Alice' && (await text('#wake')) === 'Wake her up', `${await text('#hello')} | ${await p.title()} | ${await text('#wake')}`);
  const tiles = await p.$$eval('#gallery .char', (o) => o.map((x) => [x.dataset.file, x.getAttribute('aria-pressed')])); check('gallery shows the folder with Alice selected', tiles.some(([f, on]) => f === 'alice' && on === 'true') && tiles.some(([f]) => f === 'sage'), JSON.stringify(tiles));
  await shot('gallery');
  await p.click('#gallery .char[data-file=sage]'); await wait(200);
  check('picking a tile switches the character', (await text('#hello')) === 'Say hello to Sage.' && (await text('#wake')) === 'Wake him up' && (await text('#open-notes')) === 'What he knows', `${await text('#hello')} | ${await text('#wake')} | ${await text('#open-notes')}`);
  await p.click('#group-toggle'); await p.click('#gallery .char[data-file=alice]'); await wait(200);
  check('group pick names them both', (await text('#hello')) === 'Say hello to Sage and Alice.' && (await text('#wake')) === 'Wake them up', `${await text('#hello')} | ${await text('#wake')}`);
  const marks = await p.$$eval('#gallery .char', (o) => Object.fromEntries(o.map((x) => [x.dataset.file, x.querySelector('.mark')?.textContent]))); check('tiles show the order', marks.sage === '1' && marks.alice === '2', JSON.stringify(marks));
  await shot('group-pick');
  await p.click('#group-toggle'); await wait(200); check('switching the group off keeps the first pick', (await text('#hello')) === 'Say hello to Sage.', await text('#hello'));
  check('chat controls stay hidden until she is awake', (await p.$eval('#open-chats', (e) => e.hidden)) && (await p.$eval('#takes', (e) => e.hidden)));
  // persona editor
  await p.click('#gallery .char[data-file=alice]'); await wait(100);
  await p.click('#open-persona'); await p.waitForSelector('#persona[open]'); await wait(400);
  const opts = await p.$$eval('#persona-file option', (o) => o.map((x) => x.value)); check('editor lists the folder', opts.includes('alice') && opts.includes('sage'), opts.join(','));
  check('editor shows the card', /^---\nname: Alice/.test(await text('#persona-text')));
  check('a good card is marked good', /Looks good/.test(await text('#persona-check')), await text('#persona-check'));
  await p.$eval('#persona-text', (e) => { e.value = e.value.replace(/^name: Alice$/m, ''); e.dispatchEvent(new Event('input')); }); await wait(500);
  check('a missing name is caught and Apply is disabled', /needs a name/.test(await text('#persona-check')) && (await p.$eval('#persona-apply', (e) => e.disabled)), await text('#persona-check'));
  await p.select('#persona-file', 'sage'); await p.waitForFunction(() => /name: Sage/.test(document.querySelector('#persona-text').value)); check('picking a file loads it', true);
  const chunk = (type, data) => { const len = new Uint8Array(4); new DataView(len.buffer).setUint32(0, data.length); return [...len, ...type.split('').map((c) => c.charCodeAt(0)), ...data, 0, 0, 0, 0]; };
  const card = { spec: 'chara_card_v2', data: { name: 'Mira', description: '{{char}} is a ship\'s navigator. She is calm and precise.', first_mes: 'Welcome aboard.', mes_example: '<START>\n{{user}}: Where are we?\n{{char}}: Three days out.' } };
  const b64 = Buffer.from(JSON.stringify(card)).toString('base64'), bytes = [...'chara'].map((c) => c.charCodeAt(0)).concat(0, [...b64].map((c) => c.charCodeAt(0)));
  const png = `${profile}/mira.png`; writeFileSync(png, Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...chunk('IHDR', new Array(13).fill(0)), ...chunk('tEXt', bytes), ...chunk('IEND', [])]));
  await (await p.$('#persona-import')).uploadFile(png); await p.waitForFunction(() => /name: Mira/.test(document.querySelector('#persona-text').value));
  check('a PNG character card imports', /# Personality\nMira is a ship's navigator/.test(await text('#persona-text')) && /she\/her/.test(await text('#persona-text')));
  await p.select('#persona-file', 'sage'); await p.waitForFunction(() => /name: Sage/.test(document.querySelector('#persona-text').value));
  await p.click('#persona-apply'); await p.waitForFunction(() => document.querySelector('#hello').textContent === 'Say hello to Sage.');
  check('Apply selects that character', (await text('#wake')) === 'Wake him up' && (await p.title()) === 'Sage' && /^An old friend/.test(await text('#tagline')), `${await text('#wake')} | ${await p.title()} | ${await text('#tagline')}`);
  await p.goto(`${BASE}/`); await loaded(); check('the choice survives a plain visit', (await text('#hello')) === 'Say hello to Sage.', await text('#hello'));
  await p.goto(`${BASE}/?persona=alice`); await loaded(); check('?persona= in the address switches', (await text('#hello')) === 'Say hello to Alice.', await text('#hello'));
  await p.evaluate(() => { document.querySelector('main').style.visibility = 'hidden'; window.bot.orb.wake = 1; window.bot.orb.level = .5; });
  for (const m of ['happy', 'excited', 'flustered', 'angry', 'sad', 'tender', 'scared', 'curious']) { await p.evaluate((m) => window.bot.mood({ mood: m, strength: .9 }), m); await wait(1300); check(`${m} is shown`, (await p.$eval('body', (e) => e.dataset.mood)) === m); await shot(`mood-${m}`); }
  await p.goto(`${BASE}/?persona=nope`); await loaded(); check('an unknown file falls back to Alice', (await text('#hello')) === 'Say hello to Alice.', await text('#hello'));
  await p.setViewport({ width: 390, height: 800 }); await wait(300); await shot('gallery-narrow');
} catch (e) { bad++; console.log('FAIL', e.message); await shot('error'); }
await b.close(); process.exit(bad ? 1 : 0);
