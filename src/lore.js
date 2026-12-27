// Lorebook and pins: background that reaches her only when it matters, so the prompt stays small.
// A card's "# Lorebook" section has one entry per line:  - keyword, other keyword: what she should know when it comes up

export function parseLore(text) {
  const out = [];
  for (const raw of (text || '').split('\n')) {
    const line = raw.replace(/^\s*[-*•]\s*/, '').trim(); if (!line) continue;
    const m = /^([^:]+?)\s*:\s*(.+)$/.exec(line); if (!m) continue;
    const keys = m[1].split(/[,/|]/).map((k) => k.trim().toLowerCase()).filter(Boolean); if (!keys.length) continue;
    out.push({ keys, text: m[2].trim() });
  }
  return out;
}
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Entries whose keyword appears in the recent lines. `recent` is the newest text first; `depth` lines are scanned.
export function matchLore(lore, recent, { depth = 3, maxChars = 700 } = {}) {
  if (!lore?.length) return [];
  const hay = recent.slice(0, depth).join('\n').toLowerCase(), hits = [];
  for (const e of lore) { const k = e.keys.find((k) => new RegExp(`(?:^|[^\\p{L}\\p{N}])${esc(k)}(?:$|[^\\p{L}\\p{N}])`, 'u').test(hay)); if (k) hits.push({ key: k, text: e.text }); }
  let used = 0; return hits.filter((h) => { const n = h.text.length + h.key.length + 4; if (used + n > maxChars) return false; used += n; return true; });
}
export const loreNote = (hits) => (hits.length ? `[you know this about ${hits.map((h) => h.key).join(' and ')}: ${hits.map((h) => h.text).join(' ')}]` : '');

// Pinned moments go into the system prompt, so they survive however long the chat gets.
export const pinsBlock = (pins) => (pins?.length ? `Moments from this conversation they pinned, so they matter; keep them in mind and never contradict them:\n${pins.map((p) => `- ${p}`).join('\n')}` : '');
