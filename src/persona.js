// Persona cards. Who the bot is lives in a small Markdown file (see personas/alice.md), not in code:
// a front matter block for the settings, then headed sections of plain prose. This file reads, checks,
// writes and imports those cards. SillyTavern character cards (JSON, or PNG with the card inside) import too.

import { parseLore } from './lore.js';
import { TUNES } from './mood.js';

export const VOICES = {
  savannah: 'Savannah, American woman', imogen: 'Imogen, British woman', sakura: 'Sakura, anime girl', morgana: 'Morgana, witch', willow: 'Willow, whispering woman',
  wyatt: 'Wyatt, American man', rupert: 'Rupert, British man', cillian: 'Cillian, Irish man', jett: 'Jett, energetic man', thaddeus: 'Thaddeus, announcer',
};
// ZONOS3-Mini's ids for them (models/Zyphra/ZONOS3-Mini/web/voices/voices.json).
export const VOICE_IDS = { savannah: 'default_de4d191ca7574982', imogen: 'default_b78b28baf5c31a1d', sakura: 'default_c5e098c322aae901', morgana: 'default_40a3ba1017bfb68a', willow: 'default_940eaff39a929da0', wyatt: 'default_34370fd91e3484ef', rupert: 'default_3765f0d1140c05c0', cillian: 'default_2c5123a959875341', jett: 'default_c95cf57259ed7313', thaddeus: 'default_3c00e421e684f949' };
// Cards written for the earlier Kokoro voices still work: af_ = American woman, bm_ = British man, and so on.
const OLD_VOICES = { af: 'savannah', bf: 'imogen', am: 'wyatt', bm: 'rupert' };
const voiceName = (v) => { const k = (v || '').trim().toLowerCase(), old = /^([ab][fm])_[a-z]+$/.exec(k); return old ? OLD_VOICES[old[1]] : k; };
export const PRONOUNS = { 'she/her': { s: 'she', o: 'her', p: 'her' }, 'he/him': { s: 'he', o: 'him', p: 'his' }, 'they/them': { s: 'they', o: 'them', p: 'their' } };
export const DEFAULTS = { pronouns: 'they/them', voice: 'savannah', speed: 1.05, emotion: 1, colors: ['#3d7dff', '#5cf0ff', '#1a2fd9'] };
const MAX_CHARS = 9000;   // the card shares a 4,096-token window with the conversation

// Section headings people may write, mapped to what the engine calls them.
const SECTIONS = {
  personality: /^(?:personality|who (?:she|he|they|you) (?:is|are)|character|about|description)$/i,
  rules: /^(?:rules?|hard rules?|always|never|boundaries)$/i,
  style: /^(?:voice|style|how (?:she|he|they|you) talks?|speech|way of talking|manner)$/i,
  reactions: /^(?:reactions?|cues|moments|when\b.*)$/i,
  closeness: /^(?:closeness|warmth|over time|familiarity)$/i,
  examples: /^(?:examples?|example lines|sample lines|lines|dialogue)$/i,
  greetings: /^(?:greetings?|hello|openers|wake-?up lines)$/i,
  lore: /^(?:lore ?book|lore|world|world info|background facts)$/i,
};
export const REACTIONS = ['hurt', 'rival', 'leaving', 'interrupted', 'silence'];
export const CLOSENESS = ['new', 'familiar', 'close'];
export const GREETINGS = ['first', 'away', 'soon', 'night', 'default'];

const sectionKey = (h) => Object.keys(SECTIONS).find((k) => SECTIONS[k].test(h.trim())) || `extra:${h.trim()}`;
const unquote = (s) => s.trim().replace(/^(["'])(.*)\1$/, '$2').trim();
// "- key: text" lines. Lines without a known key go under `fallback` (or are dropped when fallback is null).
function keyed(text, keys, fallback) {
  const out = {}, stray = [];
  for (const raw of text.split('\n')) {
    const line = raw.replace(/^\s*[-*•]\s*/, '').trim(); if (!line) continue;
    const m = /^([a-z][a-z -]*?)\s*:\s*(.+)$/i.exec(line), k = m && m[1].toLowerCase().replace(/\s+/g, ' ');
    if (k && keys.includes(k)) (out[k] ??= []).push(unquote(m[2]));
    else if (fallback) (out[fallback] ??= []).push(unquote(line));
    else stray.push(line);
  }
  return [out, stray];
}

export function parseCard(text) {
  text = String(text || '').replace(/\r\n?/g, '\n').replace(/^\uFEFF/, '');
  const meta = {}; let body = text;
  const fm = /^---[ \t]*\n([\s\S]*?)\n---[ \t]*(?:\n|$)/.exec(text);
  if (fm) { for (const line of fm[1].split('\n')) { const m = /^([\w-]+)\s*:\s*(.*)$/.exec(line); if (m) meta[m[1].toLowerCase()] = unquote(m[2]); } body = text.slice(fm[0].length); }
  const sections = {}; let key = 'personality', buf = [];
  const flush = () => { const t = buf.join('\n').trim(); if (t) sections[key] = sections[key] ? `${sections[key]}\n${t}` : t; buf = []; };
  for (const line of body.split('\n')) { const h = /^#{1,3}\s+(.+?)\s*#*\s*$/.exec(line); if (h) { flush(); key = sectionKey(h[1]); } else buf.push(line); }
  flush();
  const [reactions, strayReactions] = keyed(sections.reactions || '', REACTIONS, null);
  const [closeness] = keyed(sections.closeness || '', CLOSENESS, null);
  const [greetings] = keyed(sections.greetings || '', GREETINGS, 'default');
  const colors = (meta.colors || meta.colours || '').split(/[,\s]+/).filter((c) => /^#[0-9a-f]{6}$/i.test(c));
  const speed = parseFloat(meta.speed), emotion = parseFloat(meta.emotion);
  // tune: "age -1, soft 2, british 1" shapes the chosen voice
  const tune = {}, strayTunes = []; for (const part of (meta.tune || '').split(',').map((x) => x.trim()).filter(Boolean)) { const m = /^([a-z]+)\s*:?\s*([+-]?\d*\.?\d+)?$/i.exec(part), k = m?.[1].toLowerCase(); if (m && TUNES[k]) tune[k] = m[2] === undefined ? 1 : parseFloat(m[2]); else strayTunes.push(part); }
  const card = {
    name: (meta.name || '').slice(0, 40), portrait: /^[\w.-]+\.(?:png|jpe?g|webp|gif)$/i.test(meta.portrait || '') ? meta.portrait : '', pronouns: meta.pronouns?.toLowerCase().replace(/\s/g, '') || DEFAULTS.pronouns, voice: voiceName(meta.voice) || DEFAULTS.voice, tune, strayTunes, emotion: Number.isFinite(emotion) ? emotion : DEFAULTS.emotion,
    speed: Number.isFinite(speed) ? speed : DEFAULTS.speed, colors: colors.length === 3 ? colors : DEFAULTS.colors, tagline: meta.tagline || '', tags: meta.tags || '',
    personality: sections.personality || '', rules: sections.rules || '', style: sections.style || '', examples: sections.examples || '', loreText: sections.lore || '', lore: parseLore(sections.lore || ''),
    reactions: Object.fromEntries(Object.entries(reactions).map(([k, v]) => [k, v.join(' ')])), closeness: Object.fromEntries(Object.entries(closeness).map(([k, v]) => [k, v.join(' ')])), greetings,
    extras: Object.entries(sections).filter(([k]) => k.startsWith('extra:')).map(([k, v]) => [k.slice(6), v]),
    strayReactions, raw: text,
  };
  return card;
}

export const pronounsOf = (card) => PRONOUNS[card.pronouns] || PRONOUNS[DEFAULTS.pronouns];
const cap1 = (s) => s[0].toUpperCase() + s.slice(1);
// Words the page shows, so "her" becomes "him" or "them" when the card says so.
export function uiText(card) {
  const { s, o } = pronounsOf(card), name = card.name || 'your bot';
  return {
    title: name, hello: `Say hello to ${name}.`, wake: `Wake ${o} up`, knows: `What ${s} know${s === 'they' ? '' : 's'}`, failed: `${cap1(s)} could not wake up.`,
    tagline: card.tagline || `${cap1(s)} live${s === 'they' ? '' : 's'} inside your laptop. Talk to ${o}, and interrupt whenever you like. Your voice never leaves this computer; only the things ${s} look${s === 'they' ? '' : 's'} up for you do.`,
    notesHelp: `Write anything: facts about you, a menu, your shop's timings, an inside joke. ${cap1(s)} will use these when they fit.`,
    brainTripped: 'My brain tripped. Say that again?',
  };
}

export function validate(card) {
  const errors = [], warnings = [];
  if (!card.name) errors.push('The card needs a name: add "name: Alice" in the --- block at the top.');
  else if (!/^[\p{L}\p{N}][\p{L}\p{N} .'’-]*$/u.test(card.name)) errors.push('The name should be plain letters, like "Alice" or "Mr Wick".');
  if (!card.personality && !card.rules && !card.style) errors.push('Give the card some words: a "# Personality" section at least.');
  const inPrompt = card.raw.length - (card.loreText?.length || 0);   // lorebook entries are only sent when their keywords come up
  if (inPrompt > MAX_CHARS) errors.push(`The card is ${inPrompt.toLocaleString()} characters outside the lorebook; keep that under ${MAX_CHARS.toLocaleString()} so the conversation still fits in memory.`);
  else if (inPrompt > 8000) warnings.push('Long card: less room is left to remember the conversation.');
  if (!PRONOUNS[card.pronouns]) warnings.push(`Unknown pronouns "${card.pronouns}"; using they/them. Choose she/her, he/him or they/them.`);
  if (!VOICES[card.voice]) warnings.push(`Unknown voice "${card.voice}"; using ${DEFAULTS.voice}. Voices: ${Object.keys(VOICES).join(', ')}.`);
  if (!(card.speed >= .6 && card.speed <= 1.6)) warnings.push(`Speed ${card.speed} is outside 0.6 to 1.6; using ${DEFAULTS.speed}.`);
  if (!((card.emotion ?? 1) >= 0 && (card.emotion ?? 1) <= 1.6)) warnings.push(`Emotion ${card.emotion} is outside 0 to 1.6; using ${DEFAULTS.emotion}.`);
  if (card.strayTunes?.length) warnings.push(`Tune does not know "${card.strayTunes[0].slice(0, 30)}". It takes ${Object.keys(TUNES).join(', ')}, each with a number.`);
  if (card.strayReactions.length) warnings.push(`Reactions need a key (${REACTIONS.join(', ')}): skipped "${card.strayReactions[0].slice(0, 40)}…".`);
  if (card.rules.length + card.personality.length + card.style.length < 120) warnings.push('Very short card: the character will be thin. A few bullets each under Personality and Voice work best.');
  return { errors, warnings, ok: errors.length === 0 };
}
// A card that is safe to run: unknown voice, speed or pronouns fall back to defaults.
export function settle(card) {
  return { ...card, pronouns: PRONOUNS[card.pronouns] ? card.pronouns : DEFAULTS.pronouns, voice: VOICES[card.voice] ? card.voice : DEFAULTS.voice, speed: card.speed >= .6 && card.speed <= 1.6 ? card.speed : DEFAULTS.speed, emotion: card.emotion >= 0 && card.emotion <= 1.6 ? card.emotion : DEFAULTS.emotion };
}

export function toMarkdown(card) {
  const list = (obj, keys) => keys.flatMap((k) => (obj[k] ? [].concat(obj[k]).map((v) => `- ${k === 'default' ? '' : k + ': '}${v}`) : [])).join('\n');
  const parts = [`---\nname: ${card.name}\npronouns: ${card.pronouns}\nvoice: ${card.voice}${Object.keys(card.tune || {}).length ? `\ntune: ${Object.entries(card.tune).map(([k, v]) => `${k} ${v}`).join(', ')}` : ''}\nspeed: ${card.speed}${(card.emotion ?? 1) !== 1 ? `\nemotion: ${card.emotion}` : ''}\ncolors: ${card.colors.join(', ')}${card.tagline ? `\ntagline: ${card.tagline}` : ''}${card.tags ? `\ntags: ${card.tags}` : ''}${card.portrait ? `\nportrait: ${card.portrait}` : ''}\n---`];
  if (card.personality) parts.push(`# Personality\n${card.personality}`);
  for (const [h, t] of card.extras || []) parts.push(`# ${h}\n${t}`);
  if (card.rules) parts.push(`# Rules\n${card.rules}`);
  if (card.style) parts.push(`# Voice\n${card.style}`);
  const r = list(card.reactions || {}, REACTIONS); if (r) parts.push(`# Reactions\n${r}`);
  const c = list(card.closeness || {}, CLOSENESS); if (c) parts.push(`# Closeness\n${c}`);
  if (card.examples) parts.push(`# Examples\n${card.examples}`);
  const g = list(card.greetings || {}, GREETINGS); if (g) parts.push(`# Greetings\n${g}`);
  if (card.loreText) parts.push(`# Lorebook\n${card.loreText}`);
  return parts.join('\n\n') + '\n';
}

// ---------- SillyTavern / Tavern character cards (spec v1, v2 "chara_card_v2", v3 "chara_card_v3")
const guessPronouns = (text) => { const she = (text.match(/\b(?:she|her|hers|herself)\b/gi) || []).length, he = (text.match(/\b(?:he|him|his|himself)\b/gi) || []).length; return she > he ? 'she/her' : he > she ? 'he/him' : 'they/them'; };
export function fromCharacterCard(json) {
  const d = json?.data && typeof json.data === 'object' ? json.data : json;
  if (!d || typeof d !== 'object' || !d.name) throw new Error('This is not a character card: no "name" field.');
  const name = String(d.name).trim().slice(0, 40);
  const sub = (s) => String(s || '').replace(/\{\{char\}\}|<BOT>|<CHAR>/gi, name).replace(/^(\s*)\{\{user\}\}:/gim, '$1User:').replace(/\{\{user\}\}|<USER>/gi, 'the user').replace(/\{\{original\}\}/gi, '').trim();
  const description = sub(d.description), personality = sub(d.personality), scenario = sub(d.scenario);
  const examples = sub(d.mes_example).split(/<START>/i).map((b) => b.trim()).filter(Boolean).join('\n\n');
  const greetings = { default: [sub(d.first_mes), ...(Array.isArray(d.alternate_greetings) ? d.alternate_greetings.map(sub) : [])].filter(Boolean).map((g) => g.replace(/\s*\n+\s*/g, ' ')) };
  if (greetings.default[0]) greetings.first = [greetings.default[0]];
  const rules = [sub(d.system_prompt), sub(d.post_history_instructions)].filter(Boolean).join('\n');
  const pronouns = guessPronouns(`${description} ${personality}`);
  return settle({
    name, pronouns, voice: pronouns === 'he/him' ? 'wyatt' : 'savannah', speed: DEFAULTS.speed, colors: DEFAULTS.colors, tagline: '', tags: Array.isArray(d.tags) ? d.tags.join(', ') : '',
    personality: [description, personality && `Personality: ${personality}`, scenario && `Scenario: ${scenario}`].filter(Boolean).join('\n\n'),
    rules, style: '', examples, reactions: {}, closeness: {}, greetings, extras: [], strayReactions: [], raw: '', loreText: '', lore: [], portrait: '',
  });
}
// The JSON hides in a PNG text chunk: "ccv3" (v3) or "chara" (v1/v2), base64.
export function fromPNG(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (b.length < 8 || b[0] !== 0x89 || b[1] !== 0x50 || b[2] !== 0x4e || b[3] !== 0x47) throw new Error('Not a PNG file.');
  const found = {}; let i = 8;
  while (i + 8 <= b.length) {
    const len = (b[i] << 24 | b[i + 1] << 16 | b[i + 2] << 8 | b[i + 3]) >>> 0, type = String.fromCharCode(b[i + 4], b[i + 5], b[i + 6], b[i + 7]);
    if (type === 'tEXt') { const data = b.subarray(i + 8, i + 8 + len), z = data.indexOf(0); if (z > 0) found[String.fromCharCode(...data.subarray(0, z)).toLowerCase()] = data.subarray(z + 1); }
    if (type === 'IEND') break; i += 12 + len;
  }
  const raw = found.ccv3 || found.chara; if (!raw) throw new Error('This PNG has no character card inside it.');
  const b64 = String.fromCharCode(...raw), bin = atob(b64.replace(/\s/g, '')), u8 = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(u8));
}
// Whatever they hand over (our Markdown, a Tavern JSON, a card PNG) becomes card Markdown.
export function importCard(bytes, filename = '') {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (b[0] === 0x89 && b[1] === 0x50) return toMarkdown(fromCharacterCard(fromPNG(b)));
  const text = new TextDecoder().decode(b).replace(/^\uFEFF/, '');
  if (/^\s*[{[]/.test(text) || /\.json$/i.test(filename)) return toMarkdown(fromCharacterCard(JSON.parse(text)));
  return text;
}
