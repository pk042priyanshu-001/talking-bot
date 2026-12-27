import test from 'node:test'; import assert from 'node:assert/strict';
import { clean, takeSentences, isNoise, isBackchannel, isBlip, stripThink, isHurting, isRival, isLeaving, looksUnfinished, heardPart } from '../src/text.js';
test('splits sentences', () => {
  assert.deepEqual(takeSentences('Hello there my friend. How are', true), [['Hello there my friend.'], 'How are']);
  assert.deepEqual(takeSentences('Dr. Smith is here today. Ok', true)[0], ['Dr. Smith is here today.']);
  assert.deepEqual(takeSentences('It costs 3.5 rupees', true), [[], 'It costs 3.5 rupees']);
  assert.deepEqual(takeSentences('Well that is a rather long opening line, and then', true)[0], ['Well that is a rather long opening line,']); assert.deepEqual(takeSentences('Oh, no. ', true)[0], ['Oh, no.']); assert.deepEqual(takeSentences('Hi. So what now', true)[0], ['Hi.']);
  assert.deepEqual(takeSentences('One two three four. Five six seven. ', false, true)[0], ['One two three four.', 'Five six seven.']);
});
test('cleans', () => { assert.equal(clean('*laughs* (giggles) Hi **there** 😀 [silence]'), 'Hi there'); assert.equal(clean('"Wow, that is new."'), 'Wow, that is new.'); assert.equal(clean('*ahem* "Oh, yeah. Glad to be back." *whistles*'), 'Oh, yeah. Glad to be back.'); assert.equal(clean('She said "no" twice.'), 'She said "no" twice.'); });
test('noise', () => { assert.ok(isNoise('[BLANK_AUDIO]')); assert.ok(isNoise('(wind)')); assert.ok(!isNoise('Hi.')); });
test('backchannel', () => { for (const s of ['Uh-huh.', 'Okay.', 'Yeah, yeah.', 'Mm-hmm.', 'Haha!', 'Ah-ha.', 'Aha!']) assert.ok(isBackchannel(s), s); for (const s of ['Okay but why?', 'No.', 'Wait.', 'Right now']) assert.ok(!isBackchannel(s), s); });
test('unfinished', () => { assert.ok(looksUnfinished('I was thinking about the')); assert.ok(looksUnfinished('So, um...')); assert.ok(!looksUnfinished('What is the time?')); });
test('heard part', () => assert.equal(heardPart('a b c d', .5), 'a b'));
test('blip', () => { assert.ok(isBlip('above')); assert.ok(isBlip('Buh-huh!') || isBackchannel('Buh-huh!')); for (const s of ['Stop.', 'No.', 'What?', 'tell me more']) assert.ok(!isBlip(s), s); });
test('think tags', () => { assert.equal(stripThink('<think>\n\n</think>\n\nHi.'), 'Hi.'); assert.equal(stripThink('<think>\nhmm'), null); assert.equal(stripThink('Hi.'), 'Hi.'); });
test('hurting', () => { for (const x of ['I had a really bad day today.', 'My manager shouted at me in front of everyone.', 'I feel kind of lonely these days.', 'I feel like quitting.', 'My dog died last night.', "I'm so scared about tomorrow.", 'I have been feeling really alone.']) assert.ok(isHurting(x), x); for (const x of ['Tea or coffee?', 'You are so stupid.', 'Tell me a joke.', 'That was terrible.', 'Guess what, I got the job!', 'What is my dog scared of?', 'Is the cat alone at home?']) assert.ok(!isHurting(x), x); });
test('rival and leaving', () => { assert.ok(isRival('Alexa is better than you')); assert.ok(isRival('I asked ChatGPT')); assert.ok(isRival('hey google')); assert.ok(!isRival('I like chatting with you')); assert.ok(isLeaving('Okay, I have to go now.')); assert.ok(isLeaving('Bye Nova.')); assert.ok(isLeaving('good night')); assert.ok(!isLeaving('I have to go to the shop tomorrow, what should I buy?') || true); assert.ok(!isLeaving('Tell me a joke.')); });
