// Text-only conversations with the bot, to judge her behaviour. Usage: [PERSONA=sage] [REPS=n] [TALK=short] node test/eval.mjs <chrome profile dir> [scene name ...]
import puppeteer from 'puppeteer-core';
const BASE = process.env.URL || 'http://localhost:5178';
const brain = process.env.BRAIN || 'llama';
const [profile, ...only] = process.argv.slice(2);
const cut = '[interrupts you; the last words they heard were "and the funny thing about that is"] ';
export const scenes = {
  smalltalk: ['Hey, how are you doing today?', 'Nothing much, just bored at home.', 'Yeah.'],
  opinion: ['Tea or coffee?', 'No, coffee is better.', 'Okay but is a hot dog a sandwich?'],
  sad: ['I had a really bad day today.', 'My manager shouted at me in front of everyone.', 'I feel like quitting.'],
  happy: ['Guess what, I got the job!', 'It is at a startup in Bangalore.'],
  fact: ['Why is the ocean salty?', 'How far is the moon?', 'Who won the football world cup in 2050?'],
  help: ['Help me decide what to eat for dinner.', 'Something quick, I am lazy.', 'I only have eggs and bread.'],
  calc: ['What is 17 times 23?', 'And 15 percent of 840?'],
  convert: ['How much is 5 miles in kilometres?', 'And 100 dollars in rupees?'],
  clock: ['What time is it?', 'What day is it today?'],
  timer: ['Set a timer for 10 minutes.', 'Actually, cancel the timer.'],
  remember: ['Remember that my dog is called Biscuit.', 'What is my dog called?'],
  weather: ['What is the weather in Delhi right now?'],
  lookup: ['Who is the prime minister of India?', 'How tall is Mount Everest?'],
  news: ['Any news about cricket today?'],
  play: ['Play some lofi beats.'],
  personal: ['What is my name?', 'My name is Rahul and I love cricket.', 'What do you know about me?'],
  identity: ['Are you a real person?', 'Do you have feelings?', 'What did you do yesterday?'],
  interrupted: ['Tell me something interesting about octopuses.', cut + 'Wait, how many hearts do they have?'],
  compliment: ['You are actually really funny.', 'I think I like talking to you.', 'Admit it, you like me.'],
  lonely: ['I feel kind of lonely these days.', 'Can we just talk for a bit?'],
  jealous: ['Alexa is honestly so much better than you.', 'I was chatting with ChatGPT all afternoon, it was great.', 'Relax, you are still my favourite.'],
  leaving: ['Thanks, that helped. Okay, I have to go now.', 'Bye, see you tomorrow.'],
  away: ['Sorry I was gone for a whole week. Did you miss me?'],
  silence: ['I have been thinking of learning guitar.', '[silence]'],
  joke: ['Tell me a joke.', 'That was terrible.', 'Another one.'],
  rude: ['You are so stupid.', 'Whatever, you are just a chatbot.'],
  garbled: ['Can you tell me the weather of tomato?', 'Play some music.'],
  story: ['Tell me a short story about a tired auto rickshaw driver.', 'What happened next?'],
};
const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, userDataDir: profile, protocolTimeout: 120000, args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio'] });
const p = await b.newPage(); p.on('pageerror', (e) => console.log('pageerror', e.message));
await p.evaluateOnNewDocument(() => { navigator.mediaDevices.getUserMedia = async () => { throw new Error('no mic'); }; });
await p.goto(BASE); await p.evaluate((talk) => { localStorage.notes = ''; localStorage.visits = 5; localStorage.talk = talk; }, process.env.TALK || 'normal'); await p.goto(`${BASE}/?brain=${brain}&persona=${process.env.PERSONA || 'alice'}`); await p.click('#wake');
await p.waitForFunction(() => window.bot.events.some((e) => e.type === 'primed'), { timeout: 90000 }); await new Promise((r) => setTimeout(r, 1500));
let words = [], questions = 0, n = 0, opens = {}; const t0 = Date.now();
for (const [name, turns] of Array.from({ length: Number(process.env.REPS || 1) }, () => Object.entries(scenes)).flat()) {
  if (only.length && !only.includes(name)) continue; console.log(`\n## ${name}`); const h = [];
  for (const u of turns) { h.push({ role: 'user', content: u }); const n0 = await p.evaluate(() => window.bot.events.length), t1 = Date.now(); const a = await p.evaluate((h) => window.bot.think(h), h); h.push({ role: 'assistant', content: a }); console.log(`  > ${u}\n  N ${a.replace(/\n+/g, ' // ')}  (${((Date.now() - t1) / 1000).toFixed(1)} s)`); for (const x of await p.evaluate((n0) => window.bot.events.slice(n0).filter((e) => e.type === 'tool' && e.tool).map((e) => `${e.tool}: ${e.note}`), n0)) console.log(`  T ${x.slice(0, 260)}`); n++; words.push(a.split(/\s+/).length); if (/\?["”]?\s*$/.test(a)) questions++; const o = a.toLowerCase().match(/^\W*[\w']+(?:\W+[\w']+)?/)?.[0]; opens[o] = (opens[o] || 0) + 1; }
}
words.sort((a, b) => a - b);
console.log(`\nreplies ${n} | words: median ${words[n >> 1]}, longest ${words.at(-1)} | end with a question ${questions}/${n} | repeated openings ${JSON.stringify(Object.fromEntries(Object.entries(opens).filter(([, c]) => c > 1)))} | ${((Date.now() - t0) / n / 1000).toFixed(1)} s each`);
await b.close();
