import test from 'node:test'; import assert from 'node:assert/strict';
import { parseLore, matchLore, loreNote, pinsBlock } from '../src/lore.js';
import { parseSummary, transcript, recall, memoryNote, indexText, cosine } from '../src/memory.js';
import { groupPrompt, splitSpeakers, takeSpeakerTurns, GroupStream } from '../src/group.js';
import { parseCard } from '../src/persona.js';

test('lorebook entries fire on keywords in recent lines only', () => {
  const lore = parseLore('- Biscuit, the dog: Biscuit is their beagle, afraid of the mixer.\n- Pune: they grew up in Pune and miss the vada pav.\nnot an entry\n- : empty keys');
  assert.equal(lore.length, 2); assert.deepEqual(lore[0].keys, ['biscuit', 'the dog']);
  assert.deepEqual(matchLore(lore, ['Is Biscuit okay with loud noises?']).map((h) => h.key), ['biscuit']);
  assert.deepEqual(matchLore(lore, ['Tell me a joke.', 'I was in Pune last week.', 'old line about Biscuit'], { depth: 2 }).map((h) => h.key), ['pune']);
  assert.deepEqual(matchLore(lore, ['Biscuits and tea?']), []);          // whole words only
  assert.equal(matchLore(lore, ['nothing here']).length, 0); assert.equal(loreNote([]), '');
  assert.match(loreNote(matchLore(lore, ['the dog and Pune'])), /^\[you know this about the dog and pune: Biscuit is their beagle/);
  assert.equal(matchLore(lore, ['Pune Biscuit'], { maxChars: 60 }).length, 1);
  const card = parseCard('---\nname: Kit\nportrait: kit.png\n---\n# Personality\nA cat.\n\n# Lorebook\n- fish: Kit loves fish.');
  assert.equal(card.lore.length, 1); assert.equal(card.portrait, 'kit.png'); assert.equal(parseCard('---\nname: K\nportrait: ../x.png\n---\nhi').portrait, '');
  assert.match(pinsBlock(['They are allergic to cats.']), /pinned.*\n- They are allergic to cats\./s); assert.equal(pinsBlock([]), '');
});

test('summaries parse and transcripts drop the notes', () => {
  const r = parseSummary('1. The user told Alice about a job interview at a Bangalore startup and was nervous. Alice teased them and wished them luck.\n2. Facts:\n- Has an interview at a startup in Bangalore\n- Likes cricket\n- none');
  assert.match(r.summary, /^The user told Alice/); assert.doesNotMatch(r.summary, /Facts/); assert.deepEqual(r.facts, ['Has an interview at a startup in Bangalore', 'Likes cricket']);
  assert.deepEqual(parseSummary('Nothing much happened.\n- none'), { summary: 'Nothing much happened.', facts: [] });
  assert.deepEqual(parseSummary('Summary: Short.\nFacts:\n- - Works nights\n- 1. Hates Mondays').facts, ['Works nights', 'Hates Mondays']);
  assert.equal(transcript([{ role: 'user', content: '[calculator: 2+2=4] What is two plus two?' }, { role: 'assistant', content: 'Four. Obviously.' }, { role: 'user', content: '[silence]' }], 'Alice'), 'User: What is two plus two?\nAlice: Four. Obviously.');
});

test('recall ranks by meaning with a small nudge for recent memories', () => {
  const v = (a, b) => { const n = Math.hypot(a, b); return [a / n, b / n]; };
  const now = Date.now(), mem = [
    { id: 'a', at: now - 40 * 864e5, summary: 'They talked about cricket.', facts: ['Likes cricket'], vector: v(1, 0) },
    { id: 'b', at: now - 1 * 864e5, summary: 'They talked about cooking.', facts: [], vector: v(0, 1) },
    { id: 'c', at: now, summary: 'They talked about cricket again.', facts: [], vector: v(1, 0.05) },
    { id: 'd', at: now, summary: 'bad vector', vector: [1, 2, 3] },
  ];
  assert.deepEqual(recall(mem, v(1, 0), { now }).map((m) => m.id), ['c', 'a']);
  assert.deepEqual(recall(mem, v(0, 1), { now, k: 1 }).map((m) => m.id), ['b']);
  assert.deepEqual(recall(mem, v(-1, 0), { now }), []);
  assert.ok(Math.abs(cosine(v(1, 0), v(1, 0)) - 1) < 1e-9);
  const note = memoryNote(recall(mem, v(0, 1), { now, k: 1 }), now); assert.match(note, /^\[you remember from earlier chats: \(yesterday\) They talked about cooking\./);
  assert.equal(indexText(mem[0]), 'They talked about cricket. Likes cricket');
});

test('group chat: shared prompt and speaker splitting', () => {
  const alice = parseCard('---\nname: Alice\n---\n# Personality\nSharp.'), sage = parseCard('---\nname: Sage\npronouns: he/him\n---\n# Personality\nCalm.');
  const p = groupPrompt([alice, sage], { visits: 3, notesFor: (c) => (c.name === 'Alice' ? 'Their dog is Biscuit.' : '') });
  assert.match(p, /^You are voicing 2 characters at once/); assert.match(p, /== Alice ==\nWhen you speak as Alice, you are Alice/); assert.match(p, /== Sage ==/); assert.match(p, /Their dog is Biscuit/);
  assert.deepEqual(splitSpeakers('Alice: Oh, it\'s you.\nSage: Good evening.\nStill me talking.', ['Alice', 'Sage']), [{ name: 'Alice', text: "Oh, it's you." }, { name: 'Sage', text: 'Good evening. Still me talking.' }]);
  assert.deepEqual(splitSpeakers('**Sage:** Hm.\n\nalice: Ha!', ['Alice', 'Sage']), [{ name: 'Sage', text: 'Hm.' }, { name: 'Alice', text: 'Ha!' }]);
  assert.deepEqual(splitSpeakers('No names at all.', ['Alice', 'Sage']), [{ name: 'Alice', text: 'No names at all.' }]);
  assert.deepEqual(takeSpeakerTurns('Alice: One.\nSage: Tw', ['Alice', 'Sage']), [[{ name: 'Alice', text: 'One.' }], 'Sage: Tw']);
  assert.deepEqual(takeSpeakerTurns('Alice: still typ', ['Alice', 'Sage']), [[], 'Alice: still typ']);
  assert.deepEqual(takeSpeakerTurns('Alice: One.\nSage: Two.', ['Alice', 'Sage'], true)[0].length, 2);
});

test('group stream hands out sentences with their speaker as they complete', () => {
  const g = new GroupStream(['Alice', 'Sage']), out = [];
  for (const d of ['Alice: Oh, it', "'s you. Took you long", ' enough.\nSa', 'ge: Good evening', '. Sit down.\n**Alice:** Fine.']) out.push(...g.push(d));
  assert.deepEqual(out.map((x) => [x.name, x.text]), [['Alice', "Oh, it's you."], ['Alice', 'Took you long enough.'], ['Sage', 'Good evening.'], ['Sage', 'Sit down.']]);
  assert.deepEqual(g.end().map((x) => [x.name, x.text]), [['Alice', 'Fine.']]);
  const h = new GroupStream(['Alice', 'Sage']); assert.deepEqual(h.push('No name at all, just words. And more'), [{ name: 'Alice', text: 'No name at all,' }]); assert.deepEqual(h.end(), [{ name: 'Alice', text: 'just words.' }, { name: 'Alice', text: 'And more' }]);   // the first piece may stop at a comma so the voice starts sooner
});
