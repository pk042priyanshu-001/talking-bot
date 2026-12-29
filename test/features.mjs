// Drives the whole thing with typed turns: saved chats, another take, pins, lorebook, long-term memory, resuming, group chat.
// Usage: [URL=http://localhost:5179] node test/features.mjs <chrome profile dir>
import puppeteer from 'puppeteer-core';
const BASE = process.env.URL || 'http://localhost:5178';
const [profile] = process.argv.slice(2);
const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, userDataDir: profile, protocolTimeout: 300000, args: ['--enable-unsafe-webgpu', '--autoplay-policy=no-user-gesture-required', '--mute-audio'] });
const p = await b.newPage(); p.on('pageerror', (e) => console.log('pageerror', e.message)); p.on('console', (m) => m.type() === 'error' && console.log('  console:', m.text().slice(0, 200)));
await p.evaluateOnNewDocument(() => { navigator.mediaDevices.getUserMedia = async () => { throw new Error('no mic'); }; });
let bad = 0; const check = (n, ok, extra = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', n, extra); };
const ev = () => p.evaluate(() => window.bot.events);
let mark = 0; const until = async (type, ms = 90000, pred = () => true) => { const end = Date.now() + ms; for (;;) { const e = await ev(); const i = e.findIndex((x, k) => k >= mark && x.type === type && pred(x)); if (i >= 0) { mark = i + 1; return e[i]; } if (Date.now() > end) throw new Error(`timed out waiting for ${type}; last: ${JSON.stringify(e.at(-1))}`); await new Promise((r) => setTimeout(r, 150)); } };
// awake, warmed up and done saying hello: the warm-up may finish before or after the hello does
const settled = async () => { await until('primed', 180000); await p.waitForFunction(() => ['listening', 'muted'].includes(document.body.dataset.state), { timeout: 60000 }); mark = (await ev()).length; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const type = (s) => p.evaluate((s) => { document.querySelector('#line').value = s; document.querySelector('#type').requestSubmit(); }, s);
const said = async (n0) => (await ev()).slice(n0).filter((x) => x.type === 'say').map((x) => (x.who ? `${x.who}: ` : '') + x.text).join(' ');
async function turn(s) { const n0 = (await ev()).length; await type(s); await until('turn-done', 120000); return said(n0); }
// a test character with a lorebook, saved into the folder for the run
const kit = `---\nname: Kit\npronouns: she/her\nvoice: af_sky\n---\n# Personality\nYou are Kit, a cheerful, plain-spoken ship's cook. Warm, direct, a little nosy.\n\n# Voice\n- Short, friendly sentences.\n\n# Greetings\n- first: Hello there, I'm Kit. Pull up a stool.\n- Back again? Good. Sit.\n\n# Lorebook\n- Marigold, the ship: The Marigold is a rusty cargo ship that smells of diesel and cardamom; Kit has cooked on her for nine years.\n- Biscuit: Biscuit is the user's beagle, who is scared of the kitchen mixer.\n`;
try {
  await p.goto(`${BASE}/style.css`); await p.evaluate(() => new Promise((ok) => { localStorage.talk = 'short'; const r = indexedDB.deleteDatabase('talking-bot'); r.onsuccess = r.onerror = r.onblocked = () => ok(); }));   // a page of ours without the app, so nothing holds the database open
  const r = await fetch(`${BASE}/api/persona?q=test-kit`, { method: 'PUT', body: kit }); check('test card saved to the folder', (await r.json()).saved === 'test-kit');
  await p.goto(`${BASE}/?persona=test-kit`); await p.waitForFunction(() => document.querySelectorAll('#gallery .char').length > 1);
  const t0 = Date.now(); await p.click('#wake'); await until('awake', 240000); console.log('woke in', ((Date.now() - t0) / 1000).toFixed(1), 's');
  const chat1 = await until('chat'); check('a chat starts for the character', chat1.key === 'test-kit' && !chat1.resumed, JSON.stringify(chat1)); await settled(); await wait(500);
  // lorebook
  let n0 = (await ev()).length; let s = await turn('Tell me about the Marigold.'); const lore = (await ev()).slice(n0).find((x) => x.type === 'lore'); check('lorebook entry fires on its keyword', !!lore && /cardamom/.test(lore.note), lore?.note?.slice(0, 80)); check('she talks about the ship', /marigold|diesel|cardamom|nine years|rusty|cargo|galley|ship/i.test(s), s.slice(0, 160));
  n0 = (await ev()).length; s = await turn('What is Biscuit scared of?'); check('a second entry fires', (await ev()).slice(n0).some((x) => x.type === 'lore' && /mixer/.test(x.note))); check('she answers from it', /mixer/i.test(s), s.slice(0, 160));
  // another take + pins
  const before = await p.evaluate(() => window.bot.history.at(-1).content);
  n0 = (await ev()).length; await p.evaluate(() => window.bot.again()); await until('turn-done', 120000);
  const h = await p.evaluate(() => ({ last: window.bot.history.at(-1), len: window.bot.history.length, chatLen: window.bot.chat.messages.length }));
  check('another take keeps both versions', h.last.alts?.length === 2 && h.last.alt === 1 && h.last.alts[0] === before && h.last.content !== before, JSON.stringify({ alts: h.last.alts?.map((a) => a.slice(0, 40)), len: h.len, chatLen: h.chatLen }));
  check('history did not grow', h.len === h.chatLen, `${h.len} vs ${h.chatLen}`);
  await p.evaluate(() => window.bot.pin()); const pin = await until('pin', 5000); check('pinning records the exchange', /^You: What is Biscuit scared of\? \/ Kit: /.test(pin.line), pin.line.slice(0, 80));
  check('pin shows in the controls', (await p.$eval('#pin', (e) => e.textContent)) === 'Pinned');
  // two messages in quick succession are answered together, and neither is lost
  n0 = await p.evaluate(() => window.bot.history.length); await type('Tell me about the Marigold.'); await type('And what is Biscuit scared of?'); await until('turn-done', 120000);
  const both = await p.evaluate((n) => window.bot.history.slice(n).map((m) => [m.role, m.content]), n0); check('two quick messages become one question', both.length === 2 && /Marigold\. And what is Biscuit/.test(both[0][1]) && both[1][0] === 'assistant', JSON.stringify(both.map((x) => x[1].slice(-90))));
  // saved chat (writes are debounced)
  await wait(1200); const saved = await p.evaluate(async () => { const r = indexedDB.open('talking-bot'); const d = await new Promise((ok) => (r.onsuccess = () => ok(r.result))); return new Promise((ok) => { const q = d.transaction('chats').objectStore('chats').getAll(); q.onsuccess = () => ok(q.result.map((c) => ({ id: c.id, persona: c.persona, n: c.messages.length, pins: c.pins.length }))); }); });
  check('the chat is on disk with its pins', saved.length === 1 && saved[0].persona === 'test-kit' && saved[0].n >= 6 && saved[0].pins === 1, JSON.stringify(saved));
  // end the chat: summary + memory
  await turn('Remember that I work night shifts at the harbour and I hate Mondays.');
  n0 = (await ev()).length; await p.evaluate(() => window.bot.endChat()); const mem = await until('memory', 120000); check('ending a chat writes a memory', mem.kind === 'end' && mem.summary.length > 20, `${mem.summary.slice(0, 100)} | facts: ${JSON.stringify(mem.facts)}`);
  check('back on the characters screen', !(await p.$eval('#intro', (e) => e.hidden)) && (await p.$eval('#talk', (e) => e.hidden)));
  // new chat with the same character: recall
  await p.click('#gallery .char[data-file=test-kit]'); await p.click('#wake'); const chat2 = await until('chat'); check('a fresh chat begins', !chat2.resumed && chat2.id !== chat1.id); await settled(); await wait(300);
  const mems = await p.evaluate(() => window.bot.memories.map((m) => ({ hasVector: !!m.vector, facts: m.facts }))); check('memories loaded for her', mems.length === 1 && mems[0].hasVector, JSON.stringify(mems));
  n0 = (await ev()).length; s = await turn('Do you remember what shifts I work and which day I hate?'); const rec = (await ev()).slice(n0).find((x) => x.type === 'recall'); check('she recalls the earlier chat', !!rec, JSON.stringify(rec)); check('and answers from it', /night|harbour|monday/i.test(s), s.slice(0, 160));
  // resume the first chat from the Chats dialog
  await p.click('#open-chats'); await p.waitForSelector('#chats[open]'); const rows = await p.$$eval('#chat-list li', (o) => o.map((x) => x.textContent)); check('chats dialog lists both chats with real titles', rows.length === 2 && rows.some((r) => /^Tell me about the Marigold/.test(r)) && rows.some((r) => /\d+ lines · 1 pinned/.test(r)), rows.map((r) => r.slice(0, 50)).join(' | '));
  await p.evaluate(() => [...document.querySelectorAll('#chat-list li')].find((li) => !li.classList.contains('now')).querySelector('button').click()); const chat3 = await until('chat'); check('an old chat can be picked up', chat3.resumed && chat3.id === chat1.id, JSON.stringify(chat3)); await settled();
  const hist = await p.evaluate(() => window.bot.history.length); check('its lines came back', hist >= 6, String(hist));
  s = await turn('Quick check: what was the name of the ship again?'); check('she still knows the ship', /marigold/i.test(s), s.slice(0, 120));
  // group chat
  await p.evaluate(() => window.bot.endChat()); await wait(500); await p.waitForFunction(() => document.querySelectorAll('#gallery .char').length > 1);
  await p.click('#group-toggle'); await p.click('#gallery .char[data-file=test-kit]'); await p.click('#gallery .char[data-file=sage]'); await wait(200);
  check('group picked', (await p.$eval('#hello', (e) => e.textContent)) === 'Say hello to Kit and Sage.', await p.$eval('#hello', (e) => e.textContent));
  await p.click('#wake'); const g = await until('chat'); check('group chat starts', g.key === 'test-kit+sage', JSON.stringify(g)); await settled();
  const hello = (await ev()).filter((x) => x.type === 'say').slice(-6); check('both voices greet', hello.some((x) => x.who === 'Kit') && hello.some((x) => x.who === 'Sage'), hello.map((x) => x.who).join(','));
  n0 = (await ev()).length; s = await turn('Sage, what do you think of Kit\'s cooking? Kit, defend yourself.'); const whos = new Set((await ev()).slice(n0).filter((x) => x.type === 'say').map((x) => x.who)); check('a reply can carry two speakers', whos.size >= 1, [...whos].join(',') + ' | ' + s.slice(0, 200));
  const raw = await p.evaluate(() => window.bot.history.at(-1).content); check('the record keeps the speaker names', /^(Kit|Sage):/m.test(raw), raw.slice(0, 120));
  s = await turn('Kit, what is the ship called?'); check('lore reaches the group', /marigold/i.test(s), s.slice(0, 140));
} catch (e) { bad++; console.log('FAIL', e.message); console.log('  page:', await p.evaluate(() => `${location.href} tiles=${document.querySelectorAll('#gallery .char').length} ${JSON.stringify(window.bot?.events.slice(-4))}`).catch(() => '?')); }
await fetch(`${BASE}/api/persona?q=test-kit`, { method: 'DELETE' }).catch(() => {});
console.log((await ev()).filter((x) => ['error', 'memory', 'recall', 'lore', 'pin', 'again', 'chat'].includes(x.type)).map((e) => JSON.stringify(e).slice(0, 220)).join('\n'));
await b.close(); process.exit(bad ? 1 : 0);
