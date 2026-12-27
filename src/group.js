// Group chat: one model plays several characters from a single prompt. Each reply is one or more "Name: words" lines.
import { systemPrompt } from './prompt.js';
import { takeSentences } from './text.js';

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// The shared brief: every card in full, then the rules of the room.
export function groupPrompt(cards, opts = {}) {
  const names = cards.map((c) => c.name);
  const briefs = cards.map((c) => systemPrompt(c, { ...opts, notes: opts.notesFor?.(c) ?? '' }).replace(/^You are /, `== ${c.name} ==\nWhen you speak as ${c.name}, you are `)).join('\n\n');
  return `You are voicing ${names.length} characters at once in one spoken conversation with the user: ${names.join(', ')}. Each has a full brief below. The user talks to the room; the characters also react to each other.

How a reply is written:
- Every line starts with the speaker's name and a colon, exactly like "${names[0]}: ..." or "${names[1]}: ...". Nothing else goes outside those lines.
- Usually one character answers (the one the user addressed, or the one who would jump in first). About one time in three a second character adds a line of their own: a reaction, a disagreement, a tease. Never more than three lines in one reply.
- Each character keeps their own voice, opinions and rules from their brief, and they can disagree with each other. They know each other and are in the same room.
- The user's notes in brackets apply to whoever is speaking.

${briefs}`;
}
const lineRe = (names) => new RegExp(`^\\s*\\**\\s*(${names.map(esc).join('|')})\\s*\\**\\s*:\\s*\\**\\s*(.*)$`, 'i');
// Split what the model wrote into [{ name, text }]. Text before the first name goes to the first character.
export function splitSpeakers(text, names) {
  const re = lineRe(names), out = []; let cur = null;
  for (const line of text.replace(/\r/g, '').split('\n')) {
    const m = re.exec(line);
    if (m) { cur = { name: names.find((n) => n.toLowerCase() === m[1].toLowerCase()), text: m[2].trim() }; out.push(cur); }
    else if (line.trim()) { if (!cur) { cur = { name: names[0], text: line.trim() }; out.push(cur); } else cur.text += ' ' + line.trim(); }
  }
  return out.filter((s) => s.text.trim());
}
// Streaming helper: hand back complete speaker turns as they finish, keeping the open one.
export function takeSpeakerTurns(buf, names, flush = false) {
  const parts = splitSpeakers(buf, names);
  if (!parts.length) return [[], buf];
  if (flush) return [parts, ''];
  const last = parts.at(-1), done = parts.slice(0, -1);
  const idx = buf.toLowerCase().lastIndexOf(`${last.name.toLowerCase()}:`);
  return [done, idx >= 0 ? buf.slice(idx) : buf];
}
// Feeds the model's stream in, hands sentences out with the name of who says them, as soon as each is complete.
export class GroupStream {
  constructor(names) { this.names = names; this.name = names[0]; this.buf = ''; this.first = true; this.tail = Math.max(...names.map((n) => n.length)) + 4; this.switch = new RegExp(`(?:^|\\n|\\s)\\**\\s*(${names.map(esc).join('|')})\\s*\\**\\s*:\\s*\\**\\s*`, 'i'); }
  push(delta, flush = false) {
    this.buf += delta; const out = [];
    for (;;) {
      const m = this.switch.exec(this.buf);
      if (!m) break;
      const before = this.buf.slice(0, m.index);
      if (before.trim()) for (const s of takeSentences(before + ' ', this.first, true)[0]) { out.push({ name: this.name, text: s }); this.first = false; }
      this.name = this.names.find((n) => n.toLowerCase() === m[1].toLowerCase()); this.buf = this.buf.slice(m.index + m[0].length);
    }
    // keep a short tail unspoken in case it is the start of "Name:"
    const safe = flush ? this.buf : this.buf.slice(0, Math.max(0, this.buf.length - this.tail)), held = flush ? '' : this.buf.slice(safe.length);
    const [ready, rest] = takeSentences(safe, this.first, flush); this.buf = rest + held;
    for (const s of ready) { out.push({ name: this.name, text: s }); this.first = false; }
    return out;
  }
  end() { return this.push('', true); }
}
