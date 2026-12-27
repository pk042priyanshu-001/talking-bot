import test from 'node:test'; import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseCard, validate, settle, toMarkdown, uiText, fromCharacterCard, fromPNG, importCard, VOICES } from '../src/persona.js';
import { systemPrompt, hello, cue } from '../src/prompt.js';
import { unaddress } from '../src/tools.js';

const alice = parseCard(readFileSync(new URL('../personas/alice.md', import.meta.url), 'utf8'));
const sage = parseCard(readFileSync(new URL('../personas/sage.md', import.meta.url), 'utf8'));

test('reads the shipped cards', () => {
  assert.equal(alice.name, 'Alice'); assert.equal(alice.pronouns, 'she/her'); assert.equal(alice.voice, 'af_heart'); assert.equal(alice.speed, 1.08); assert.deepEqual(alice.colors, ['#3d7dff', '#5cf0ff', '#1a2fd9']);
  assert.match(alice.personality, /tsundere/); assert.match(alice.rules, /the act drops/); assert.match(alice.style, /jab/);
  assert.match(alice.reactions.rival, /jealous/); assert.match(alice.closeness.close, /clingiest/); assert.match(alice.examples, /Cats or dogs/);
  assert.equal(alice.greetings.first.length, 1); assert.equal(alice.greetings.away.length, 2); assert.equal(alice.greetings.default.length, 3);
  for (const c of [alice, sage]) { const v = validate(c); assert.deepEqual(v.errors, [], c.name); assert.deepEqual(v.warnings, [], c.name); assert.ok(VOICES[c.voice]); }
  assert.equal(sage.pronouns, 'he/him'); assert.equal(sage.reactions.rival, undefined);
});

test('format: front matter, headings in any order, synonyms, prose before the first heading', () => {
  const c = parseCard(`---\nName: "Mr Wick"\nVoice: bm_george\nspeed: 0.95\n---\nA quiet man.\n\n## How he talks\n- Short sentences.\n\n# Backstory\nRetired.\n\n# Hello\n- Good evening.\n- night: It is late.\n\n# Cues\n- leaving: Nod.\n- shrug\n`);
  assert.equal(c.name, 'Mr Wick'); assert.equal(c.voice, 'bm_george'); assert.equal(c.speed, .95); assert.equal(c.pronouns, 'they/them');
  assert.equal(c.personality, 'A quiet man.'); assert.equal(c.style, '- Short sentences.'); assert.deepEqual(c.extras, [['Backstory', 'Retired.']]);
  assert.deepEqual(c.greetings, { default: ['Good evening.'], night: ['It is late.'] }); assert.deepEqual(c.reactions, { leaving: 'Nod.' }); assert.deepEqual(c.strayReactions, ['shrug']);
  const v = validate(c); assert.deepEqual(v.errors, []); assert.ok(v.warnings.some((w) => /Reactions need a key/.test(w)));
  const p = systemPrompt(c, { visits: 1 }); assert.match(p, /You are Mr Wick/); assert.match(p, /Backstory:\nRetired\./); assert.match(p, /- Short sentences\./); assert.match(p, /\[they are leaving\] Nod\./); assert.doesNotMatch(p, /mentioned another assistant/);
});

test('validation catches the real mistakes and falls back for the rest', () => {
  assert.ok(validate(parseCard('# Personality\nNice.')).errors.some((e) => /needs a name/.test(e)));
  assert.ok(validate(parseCard('---\nname: Bob\n---\n')).errors.some((e) => /some words/.test(e)));
  const odd = parseCard(`---\nname: Zed\nvoice: robot9000\nspeed: 3\npronouns: it\n---\n# Personality\n${'A robot. '.repeat(20)}`), v = validate(odd);
  assert.deepEqual(v.errors, []); assert.equal(v.warnings.length, 3);
  const s = settle(odd); assert.equal(s.voice, 'af_heart'); assert.equal(s.speed, 1.05); assert.equal(s.pronouns, 'they/them');
  assert.ok(validate(parseCard(`---\nname: Big\n---\n# Personality\n${'x'.repeat(9500)}`)).errors.some((e) => /characters/.test(e)));
});

test('markdown round-trips', () => {
  const again = parseCard(toMarkdown(alice));
  for (const k of ['name', 'pronouns', 'voice', 'speed', 'colors', 'personality', 'rules', 'style', 'examples', 'reactions', 'closeness', 'greetings', 'extras']) assert.deepEqual(again[k], alice[k], k);
});

test('page words follow the pronouns', () => {
  assert.equal(uiText(alice).wake, 'Wake her up'); assert.equal(uiText(alice).knows, 'What she knows'); assert.equal(uiText(alice).failed, 'She could not wake up.');
  assert.equal(uiText(sage).wake, 'Wake him up'); assert.match(uiText(sage).tagline, /^An old friend/);
  const they = uiText(parseCard('---\nname: Kit\n---\nHi')); assert.equal(they.knows, 'What they know'); assert.match(they.tagline, /They live inside your laptop\. Talk to them/);
});

test('prompt, cues and greetings come from the card', () => {
  const p = systemPrompt(alice, { notes: 'My dog is Biscuit.', visits: 12, length: 'short' });
  assert.match(p, /^You are Alice, a voice and mind/); assert.match(p, /15 to 30 words/); assert.match(p, /\[they mentioned another assistant\] Be jealous/); assert.match(p, /clingiest/); assert.match(p, /My dog is Biscuit/); assert.match(p, /Today is/);
  assert.equal(cue(alice, 'Alexa is better than you'), '[they mentioned another assistant] '); assert.equal(cue(sage, 'Alexa is better than you'), '');
  assert.equal(cue(sage, 'Okay bye, good night'), '[they are leaving] '); assert.match(cue(sage, 'I had a really bad day'), /^\[they sound hurt/);
  assert.match(hello(alice, 1, null, 12), /^Oh\. A person\. I'm Alice/); assert.ok(alice.greetings.away.includes(hello(alice, 5, 100, 12))); assert.ok(alice.greetings.night.includes(hello(alice, 5, 2, 3)));
  assert.equal(hello(parseCard('---\nname: Kit\n---\nHi'), 1, null, 12), "Hi. I'm Kit. What's on your mind?");
});

test('imports SillyTavern cards (v2 JSON and a PNG with the card inside)', () => {
  const v2 = { spec: 'chara_card_v2', spec_version: '2.0', data: { name: 'Mira', description: '{{char}} is a ship\'s navigator. She is calm and precise, and she likes {{user}}.', personality: 'calm, precise', scenario: 'A long voyage.', first_mes: 'Welcome aboard, {{user}}.\nMind the step.', mes_example: '<START>\n{{user}}: Where are we?\n{{char}}: Three days out. Why, bored already?', system_prompt: 'Stay in character.', alternate_greetings: ['Oh, it is you again.'], tags: ['sci-fi', 'calm'] } };
  const c = fromCharacterCard(v2);
  assert.equal(c.name, 'Mira'); assert.equal(c.pronouns, 'she/her'); assert.equal(c.voice, 'af_heart'); assert.equal(c.tags, 'sci-fi, calm');
  assert.match(c.personality, /^Mira is a ship's navigator\. She is calm and precise, and she likes the user\./); assert.match(c.personality, /Personality: calm, precise/); assert.match(c.personality, /Scenario: A long voyage\./);
  assert.equal(c.examples, 'User: Where are we?\nMira: Three days out. Why, bored already?'); assert.equal(c.rules, 'Stay in character.');
  assert.deepEqual(c.greetings, { default: ['Welcome aboard, the user. Mind the step.', 'Oh, it is you again.'], first: ['Welcome aboard, the user. Mind the step.'] });
  const md = toMarkdown(c), back = parseCard(md); assert.equal(back.name, 'Mira'); assert.deepEqual(validate(back).errors, []); assert.match(systemPrompt(back), /You are Mira/);
  assert.equal(fromCharacterCard({ name: 'Old', description: 'He is old.', first_mes: 'Hm.' }).voice, 'am_michael');      // v1 flat card, male guess
  assert.throws(() => fromCharacterCard({ spec: 'chara_card_v2', data: {} }), /not a character card/);
  // a minimal PNG: signature, IHDR, a tEXt chunk "chara" with base64 JSON, IEND (CRCs are not checked)
  const chunk = (type, data) => { const len = new Uint8Array(4); new DataView(len.buffer).setUint32(0, data.length); return [...len, ...type.split('').map((ch) => ch.charCodeAt(0)), ...data, 0, 0, 0, 0]; };
  const text = (k, v) => chunk('tEXt', [...k.split('').map((ch) => ch.charCodeAt(0)), 0, ...v.split('').map((ch) => ch.charCodeAt(0))]);
  const b64 = Buffer.from(JSON.stringify(v2)).toString('base64');
  const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...chunk('IHDR', new Array(13).fill(0)), ...text('chara', b64), ...chunk('IEND', [])]);
  assert.equal(fromPNG(png).data.name, 'Mira');
  assert.match(importCard(png, 'mira.png'), /^---\nname: Mira\n/); assert.match(importCard(new TextEncoder().encode(JSON.stringify(v2)), 'mira.json'), /name: Mira/);
  assert.equal(importCard(new TextEncoder().encode('---\nname: Raw\n---\nHi'), 'raw.md'), '---\nname: Raw\n---\nHi');
  assert.throws(() => fromPNG(Uint8Array.from([1, 2, 3])), /Not a PNG/); assert.throws(() => fromPNG(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...chunk('IEND', [])])), /no character card/);
});

test('the name is stripped before the tools look', () => {
  assert.equal(unaddress('Hey Alice, what is 17 times 23?', 'Alice'), 'what is 17 times 23?');
  assert.equal(unaddress('So, Alice. Who is the prime minister of India?', 'Alice'), 'Who is the prime minister of India?');
  assert.equal(unaddress('Alice is my sister', 'Alice'), 'is my sister');   // a known cost of the simple rule: only at the very start
  assert.equal(unaddress('Tell Alice I said hi', 'Alice'), 'Tell Alice I said hi'); assert.equal(unaddress('Hey Alice, play some lofi', ''), 'Hey Alice, play some lofi');
});
