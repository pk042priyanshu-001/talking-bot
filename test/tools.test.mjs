import test from 'node:test'; import assert from 'node:assert/strict';
import { tools, needsWeb, useTools } from '../src/tools.js';
const find = (name) => tools.find((t) => t.name === name);
const run = (text, ctx = {}) => useTools(text, { act: false, ...ctx });
test('timer', async () => {
  const t = find('timer');
  assert.deepEqual(t.match('Set a timer for 5 minutes.'), { secs: 300, label: '', text: '5 minutes' });
  assert.equal(t.match('remind me in 10 minutes to call mom').label, 'call mom');
  assert.equal(t.match('Remind me to drink water in half an hour').secs, 1800);
  assert.equal(t.match('wake me up in an hour').secs, 3600);
  assert.equal(t.match('I waited 5 minutes for the bus'), null);
  let set; const r = await run('timer for 2 minutes', { setTimer: (ms) => (set = ms) }); assert.equal(set, 120000); assert.match(r.note, /2 minutes/);
});
test('remember', async () => {
  let saved; const r = await run("Remember that my mom's birthday is on 3 March.", { addNote: (f) => (saved = f) });
  assert.equal(saved, "my mom's birthday is on 3 March"); assert.match(r.note, /notebook/);
  assert.equal(find('remember').match('Do you remember my name?'), null);
});
test('open', () => {
  const o = find('open');
  assert.equal(o.match('Play some lofi on YouTube.').url, 'https://www.youtube.com/results?search_query=lofi');
  assert.equal(o.match('open gmail').url, 'https://mail.google.com');
  assert.equal(o.match('open bbc.com').url, 'https://bbc.com');
  assert.match(o.match('open youtube and search for cat videos').url, /search_query=cat%20videos/);
  assert.equal(o.match('do you want to play a game?'), null);
  assert.equal(o.match('I love to play cricket'), null);
});
test('convert', async () => {
  const c = find('convert');
  assert.deepEqual(c.match('How many kilometres is 5 miles?'), null); // phrased the other way round; search handles it
  assert.match((await run('5 miles in km')).note, /5 miles = 8\.05 km/);
  assert.match((await run('what is 100 fahrenheit in celsius')).note, /= 37\.78 celsius/);
  assert.match((await run('2 kg to pounds')).note, /4\.41 pound/);
  assert.deepEqual(c.match('100 dollars in rupees'), { money: true, amount: 100, from: 'USD', to: 'INR' });
  assert.deepEqual(c.match('$50 to inr'), { money: true, amount: 50, from: 'USD', to: 'INR' });
  assert.equal(c.match('I walked 5 km to the shop'), null);
});
test('calc', async () => {
  assert.match((await run('What is 17 percent of 2340?')).note, /= 397\.8\]/);
  assert.match((await run("what's 1,250 plus 375")).note, /= 1,625\]/);
  assert.match((await run('12 times 12')).note, /= 144\]/);
  assert.match((await run('square root of 144')).note, /= 12\]/);
  assert.match((await run('2 to the power of 10')).note, /= 1,024\]/);
  assert.equal(find('calc').match('I have 2 dogs and 3 cats'), null);
  assert.equal(find('calc').match('set a timer for 5 minutes'), null);
});
test('time and battery', () => { assert.ok(find('time').match('What time is it?')); assert.ok(find('battery').match("How's your battery?")); assert.equal(find('battery').match('My phone battery is dead'), null); });
test('weather place', () => {
  const w = find('weather');
  assert.deepEqual(w.match('What is the weather in Delhi today?'), { place: 'Delhi', tomorrow: false });
  assert.deepEqual(w.match('Will it rain tomorrow in New Delhi?'), { place: 'New Delhi', tomorrow: true });
  assert.deepEqual(w.match("What's the weather like?"), { place: '', tomorrow: false });
  assert.equal(w.match('I love rainy songs'), null);
});
test('news topic', () => { assert.equal(find('news').match('Any news about cricket?').topic, 'cricket'); assert.equal(find('news').match("What's the news today?").topic, ''); });
test('needsWeb', () => {
  for (const s of ['Who is the prime minister of India?', 'How many hearts does an octopus have?', 'Why is the sky blue?', 'What was the latest iPhone released?', 'look up the population of Tokyo', 'When did India win the world cup?']) assert.ok(needsWeb(s), s);
  for (const s of ['Tell me a joke.', 'Tea or coffee?', 'What do you think of me?', 'I had a bad day.', 'What is my name?', 'Do you like cats?', 'Yeah.', 'Can you tell me a story about a dragon?']) assert.ok(!needsWeb(s), s);
});
test('order: hurting-free chat falls through', async () => { assert.equal((await run('Tell me a joke.')).tool, null); });

test('speech-recognition shapes and chat that must not search', () => {
  const calc = find('calc'), search = find('search');
  assert.ok(calc.match('What is 17 x 23?'));
  assert.equal(search.match('Hey, can you tell me a long story about a dragon who is afraid of the dark?'), null);
  assert.equal(search.match('Wait, what was the dragon\'s name?'), null);
  assert.equal(search.match('Do you think I should quit my job?'), null);
  assert.ok(search.match('Who is the prime minister of India?'));
  assert.ok(search.match('Tell me who was Nikola Tesla.'));
});
