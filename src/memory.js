// Long-term memory. Old stretches of conversation are boiled down to a short summary plus facts, embedded, and
// found again by meaning when something related comes up. Pure functions here; the app supplies the model and the index.

export const SUMMARY_PROMPT = (name) => `You are a careful note-taker for ${name}, a voice assistant. Read the conversation between the user and ${name} and write:
1. A summary of two or three sentences in third person ("the user", "${name}"): what they talked about, what mattered, how it went.
2. Up to five facts about the user that would be worth remembering next time, one per line starting with "- ". Only things they actually said; skip guesses. If there are none, write "- none".
Write nothing else.`;

// Turn the model's note into { summary, facts }.
export function parseSummary(text) {
  const lines = (text || '').replace(/\r/g, '').split('\n').map((l) => l.trim()).filter(Boolean);
  const facts = lines.filter((l) => /^[-*•]\s/.test(l)).map((l) => l.replace(/^(?:[-*•]\s*|\d+[.)]\s*)+/, '').trim()).filter((f) => f && !/^none\b/i.test(f));   // models sometimes double the bullet
  const summary = lines.filter((l) => !/^[-*•]\s/.test(l)).join(' ').replace(/^(?:summary|1)\s*[:.)]\s*/i, '').replace(/\b2\s*[.)]\s*(?:facts?)?\s*:?\s*$/i, '').trim();
  return { summary, facts: facts.slice(0, 5) };
}
// The conversation as plain lines for the summariser (notes in brackets are stripped).
export const transcript = (messages, name) => messages.filter((m) => m.role !== 'system' && !m.prime).map((m) => `${m.role === 'user' ? 'User' : name}: ${m.content.replace(/\[[^\]]*\]\s*/g, '').trim()}`).filter((l) => !/:\s*$/.test(l)).join('\n');

export const cosine = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };   // vectors are normalised
// The memories most like the query. Recent memories get a small edge, so "last time" wins a tie.
export function recall(memories, vector, { k = 2, min = .3, now = Date.now() } = {}) {
  return memories.filter((m) => m.vector?.length === vector.length)
    .map((m) => ({ m, score: cosine(m.vector, vector) + Math.max(0, .06 - (now - m.at) / 864e5 * .002) }))
    .filter((x) => x.score >= min).sort((a, b) => b.score - a.score).slice(0, k).map((x) => x.m);
}
const when = (at, now = Date.now()) => { const d = Math.round((now - at) / 864e5); return d <= 0 ? 'earlier today' : d === 1 ? 'yesterday' : d < 7 ? `${d} days ago` : d < 30 ? `${Math.round(d / 7)} weeks ago` : new Date(at).toLocaleDateString('en-IN', { day: 'numeric', month: 'long' }); };
export const memoryNote = (found, now = Date.now()) => (found.length ? `[you remember from earlier chats: ${found.map((m) => `(${when(m.at, now)}) ${m.summary}${m.facts?.length ? ' Facts: ' + m.facts.join('; ') + '.' : ''}`).join(' ')} Use this only if it fits; do not announce that you looked it up]` : '');
export const indexText = (m) => `${m.summary} ${(m.facts || []).join('. ')}`.trim();
