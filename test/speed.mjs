// Typed questions, to time the brain and voice. Usage: node test/speed.mjs <chrome profile dir> [slow-orb]
import puppeteer from 'puppeteer-core';
const [profile, slow] = process.argv.slice(2);
const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, userDataDir: profile, args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio', ...(process.env.OFFLINE ? ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost'] : [])], defaultViewport: { width: 1440, height: 860, deviceScaleFactor: 2 } });
const page = await b.newPage(); page.on('pageerror', (e) => console.log('pageerror', e.message));
await page.evaluateOnNewDocument((slow) => { navigator.mediaDevices.getUserMedia = async () => { throw new Error('no mic in this test'); }; let n = 0; const raf = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = (f) => { n++; return slow ? setTimeout(() => f(performance.now()), 250) : raf(f); }; window.frames_ = () => n; }, slow);
await page.goto(`http://localhost:5178/?brain=${process.env.BRAIN || ''}`); await page.click('#wake');
const done = (n) => page.waitForFunction((n) => window.bot.events.filter((e) => e.type === 'turn-done').length >= n, { timeout: 60000, polling: 50 }, n);
await done(1); let k = 1;
for (const q of ['What is your favourite food?', 'Why do cats knock things off tables?', 'Give me a fun fact about the moon.', 'I have a job interview tomorrow and I am nervous.', 'What did I ask you first?']) { await page.type('#line', q); await page.keyboard.press('Enter'); await done(++k); }
const e = await page.evaluate(() => window.bot.events); const fps = await page.evaluate(async () => { const a = window.frames_(); await new Promise((r) => setTimeout(r, 1000)); return (window.frames_() - a) / 2; });
console.log(slow ? 'orb slowed' : 'orb normal', 'fps', fps);
console.log('first token', e.filter((x) => x.type === 'first-token').map((x) => x.ms), 'first sentence', e.filter((x) => x.type === 'first-sentence').map((x) => x.ms), 'typed-to-voice s', e.filter((x) => x.type === 'first-audio').map((x) => x.seconds));
console.log('  primed:', e.find((x) => x.type === 'primed')?.text); let line = ''; for (const x of e) { if (x.type === 'say') line += x.text + ' '; if (x.type === 'turn-done') { console.log('  -', line); line = ''; } } await b.close();
