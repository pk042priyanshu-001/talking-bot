import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { MOODS, moodOf, lineMood, reactionTo, moodColors, voiceControls, tempoFor, tuneDose, isShy, isPraise } from '../src/mood.js';
import { parseCard, settle, validate, toMarkdown, VOICES, VOICE_IDS } from '../src/persona.js';
import { spoken } from '../src/text.js';
const card = (f) => settle(parseCard(readFileSync(new URL(`../personas/${f}.md`, import.meta.url), 'utf8'))), alice = card('alice'), saber = card('saber'), sage = card('sage');
test('scores become a mood, plain lines do not', () => {
  assert.equal(moodOf({ neutral: .95, annoyance: .01 }), null); assert.equal(moodOf({}), null);
  assert.equal(moodOf({ annoyance: .64, disappointment: .26, neutral: .19 }).mood, 'angry'); assert.equal(moodOf({ amusement: .92, joy: .18 }).mood, 'happy'); assert.equal(moodOf({ disappointment: .69, sadness: .31 }).mood, 'sad'); assert.equal(moodOf({ fear: .91 }).mood, 'scared');
  assert.ok(moodOf({ anger: .9 }).strength > moodOf({ anger: .45 }).strength);
});
test('she reacts to their words before she speaks', () => {
  assert.equal(reactionTo('I just won the lottery!', { excitement: .8 }, alice).mood, 'excited'); assert.equal(reactionTo('Tell me a scary ghost story.', {}, alice).mood, 'scared'); assert.equal(reactionTo('What is a ghost pepper?', {}, alice), null);
  for (const c of [alice, saber, sage]) assert.equal(reactionTo('I had a really bad day.', {}, c).mood, 'tender');
  assert.equal(reactionTo('You are kind of cute when you blush.', {}, saber).mood, 'flustered'); assert.equal(reactionTo('You are really funny.', {}, alice).mood, 'flustered'); assert.equal(reactionTo('You are really funny.', {}, sage).mood, 'happy');
  assert.equal(reactionTo('Siri is so much better than you.', { admiration: .9 }, alice).mood, 'angry'); assert.equal(reactionTo('How tall is Mount Everest?', { curiosity: .8 }, alice), null);
  assert.ok(isShy(alice) && isShy(saber) && !isShy(sage)); assert.ok(isPraise('I like talking to you.') && !isPraise('I like tea.') && !isPraise('Are you a real person?'));
});
test('the mood of a line', () => {
  const shy = { mood: 'flustered', strength: .9 }, cross = { mood: 'angry', strength: .7 };
  assert.equal(lineMood('I am a computer, not a cute little thing.', { annoyance: .8 }, { react: shy, card: alice }).mood, 'flustered'); assert.equal(lineMood('Doing just fine, thank you very much.', { gratitude: .97 }, { react: cross, card: alice }).mood, 'angry'); assert.equal(lineMood('Stop it.', { anger: .5 }, { card: alice }).mood, 'flustered');
  const hurt = { mood: 'tender', strength: 1 };
  assert.equal(lineMood('Ha, funny.', { amusement: .9 }, { react: hurt, card: alice }).mood, 'tender');       // never cheerful at someone who is hurting
  assert.equal(lineMood('That is irrelevant to the war.', { disapproval: .58 }, { card: saber }).mood, 'flustered'); assert.equal(lineMood("It's not like I missed you.", {}, { card: alice }).mood, 'flustered'); assert.notEqual(lineMood("It's not like I missed you.", {}, { card: sage })?.mood, 'flustered');
  const after = lineMood('Anyway.', { neutral: .95 }, { prev: { mood: 'happy', strength: 1 }, card: alice }); assert.deepEqual(after, { mood: 'happy', strength: .5 }); assert.equal(lineMood('Right.', { neutral: .95 }, { prev: { mood: 'happy', strength: .25 }, card: alice }), null);   // it lingers, then fades
});
test('colours lean to the mood and stay valid', () => {
  assert.deepEqual(moodColors(alice.colors, null), alice.colors);
  for (const m of Object.keys(MOODS)) { const c = moodColors(alice.colors, { mood: m, strength: 1 }); assert.deepEqual(c, MOODS[m].colors.map((x) => x.toLowerCase())); for (const x of moodColors(sage.colors, { mood: m, strength: .4 })) assert.match(x, /^#[0-9a-f]{6}$/); }
});
test('voice settings become steering doses', () => {
  assert.ok(Math.abs(tempoFor(1)) < .001 && tempoFor(1.2) > .5 && tempoFor(.8) < -.4 && tempoFor(9) === 2 && tempoFor(.1) === -2);
  assert.equal(tuneDose('age', -9), -2); assert.equal(tuneDose('soft', -3), 0); assert.equal(tuneDose('soft', 9), 4);
  const plain = voiceControls(saber, null); assert.equal(plain['identity.age'], -1.2); assert.equal(plain['emotions.angry'], undefined);
  const cross = voiceControls(saber, { mood: 'angry', strength: 1 }); assert.ok(Math.abs(cross['emotions.angry'] - 1.6 * .8) < .011);      // her card turns emotion down to 0.8
  assert.deepEqual(voiceControls({ voice: 'savannah', speed: 1, emotion: 0 }, { mood: 'angry', strength: 1 }), {});
  for (const m of Object.keys(MOODS)) for (const c of [alice, saber, sage]) assert.ok(Math.abs(voiceControls(c, { mood: m, strength: 1 })['delivery.tempo'] || 0) <= 1.5);
});
test('voices, tune and emotion in a card', () => {
  assert.deepEqual(Object.keys(VOICES).sort(), Object.keys(VOICE_IDS).sort());
  const c = parseCard('---\nname: X\nvoice: bf_emma\ntune: age -1, soft 2, british, sparkle 3\nemotion: 0.5\n---\n# Personality\nx'); assert.equal(c.voice, 'imogen'); assert.deepEqual(c.tune, { age: -1, soft: 2, british: 1 }); assert.equal(c.emotion, .5);
  assert.ok(validate(c).warnings.some((w) => /sparkle/.test(w))); const back = parseCard(toMarkdown(c)); assert.deepEqual(back.tune, c.tune); assert.equal(back.emotion, .5);
  for (const c of [alice, saber, sage]) assert.deepEqual(validate(c).warnings, []);
});
test('digits are read as words', () => {
  for (const [a, b] of [['391, Master.', 'three hundred and ninety-one, Master.'], ['8,848.86 meters', 'eight thousand eight hundred and forty-eight point eight six meters'], ['It is 8:46 pm.', 'It is eight forty-six P M.'], ['28°C', 'twenty-eight degrees Celsius'], ['₹1,50,000', 'one hundred and fifty thousand rupees'], ['$4.50', 'four dollars and fifty cents'], ['since 1998', 'since nineteen ninety-eight'], ['the 22nd', 'the twenty-second'], ['5 km', 'five kilometres'], ['3-2', 'three to two'], ['No numbers here.', 'No numbers here.']]) assert.equal(spoken(a), b);
  assert.ok(!/\d/.test(spoken('In 2026, 15% of 1,234,567 people paid $3 million at 9:05 am, 17*23=391, 007.')));
});
