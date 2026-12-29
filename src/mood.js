// Moods: what each line of hers feels like, how that sounds and what colour the sphere turns.
// A small model (go_emotions, in embed.worker.js) scores the line; this file turns the scores into one of eight moods.
import { isHurting, isRival } from './text.js';

// colours: base, glow, deep. The ring is drawn in the glow colour and brightened, so a pale glow turns white: keep them strong. energy: how lively the sphere moves. controls: ZONOS3 steering doses at full strength.
// The doses are about half of what the model can take: beyond that she shouts, or words start to drop (see test/voice-measure.mjs).
export const MOODS = {
  happy: { colors: ['#ffa51c', '#ffc62e', '#a85400'], energy: 1.2, word: 'happy', controls: { 'emotions.happy': 1.8, 'expressive.expressive': 2.5, 'delivery.tempo': .1 } },
  excited: { colors: ['#ff5a1f', '#ff7a14', '#a81e00'], energy: 1.6, word: 'excited', controls: { 'emotions.happy': 2, 'mood.arousal': 1, 'expressive.expressive': 4, 'delivery.tempo': .3 } },
  flustered: { colors: ['#ff2f8f', '#ff4fa6', '#a80f58'], energy: 1.35, word: 'flustered', controls: { 'emotions.embarrassed': 2.2, 'disfluency.disfluent': 1.5, 'pitch.pitch': .3, 'delivery.tempo': .15 } },
  angry: { colors: ['#ff1a1a', '#ff2424', '#7d000c'], energy: 1.5, word: 'annoyed', controls: { 'emotions.angry': 1.6, 'mood.valence': -1.2, 'delivery.loud': .4, 'delivery.tempo': .15 } },
  sad: { colors: ['#3b4fa8', '#4d62bd', '#151b3d'], energy: .5, word: 'sad', controls: { 'emotions.sad': 3.5, 'mood.arousal': -1, 'delivery.tempo': -.3 } },
  tender: { colors: ['#ff8f7a', '#ffa892', '#9c4335'], energy: .65, word: 'gentle', controls: { 'emotions.adoring': 1.4, 'emotions.serene': 2, 'texture.soft': 1.2, 'delivery.whisper': .25, 'delivery.tempo': -.2 } },
  scared: { colors: ['#7a35ff', '#8f45ff', '#2c0873'], energy: 1.45, word: 'scared', controls: { 'emotions.scared': 4, 'delivery.whisper': .3, 'delivery.tempo': .1 } },
  curious: { colors: ['#3fc93a', '#5fe04a', '#14600f'], energy: 1.1, word: 'curious', controls: { 'emotions.interested': 1.6, 'expressive.expressive': 2, 'pitch.pitch_range': .4 } },
};
const OF = { joy: 'happy', amusement: 'happy', admiration: 'happy', optimism: 'happy', pride: 'happy', excitement: 'excited', surprise: 'excited', embarrassment: 'flustered', anger: 'angry', annoyance: 'angry', disgust: 'angry', disapproval: 'angry',
  sadness: 'sad', disappointment: 'sad', remorse: 'sad', grief: 'sad', caring: 'tender', love: 'tender', gratitude: 'tender', relief: 'tender', fear: 'scared', nervousness: 'scared', curiosity: 'curious', confusion: 'curious' };
const SOFTER = { admiration: .7, disapproval: .6, annoyance: .8, curiosity: .7, confusion: .6, optimism: .6, disappointment: .8 };   // milder shades of their mood
const FLOOR = .3;
const strengthOf = (x) => Math.max(.35, Math.min(1, .3 + (x - FLOOR) * 1.1));

// The proud ones deny it. That is exactly how you can tell.
const DENIES = /\b(?:not (?:blushing|flustered|jealous|cute|embarrassed)|wasn'?t (?:blushing|worried|waiting)|do(?:n'?t| not) blush|not like i (?:care|like|miss|want|was|worr)\w*|not (?:because|that) i (?:care|like|miss)\w*|get (?:used to it|the wrong idea|any ideas)|shut up|stop (?:it|that|saying|looking)|that is irrelevant|don'?t say (?:things like )?that|i was(?: just)? bored)\b/i;
export const isShy = (card) => /\b(?:fluster|blush|embarrass|tsundere|shy)/i.test(`${card?.personality || ''} ${card?.style || ''} ${card?.tags || ''}`);
export const isPraise = (text, scores = {}) => !isRival(text) && (/\b(?:you(?:'re| are| look| sound)(?: \w+){0,3} (?:cute|beautiful|pretty|funny|amazing|awesome|sweet|lovely|adorable|great|the best|clever|smart|cool)|(?:i|we) (?:really |actually |kind of |do )?(?:like|love|miss(?:ed)?|adore) (?:you|talking (?:to|with) you)|you(?: do)? like me|good (?:girl|boy|job)|well done|proud of you)\b/i.test(text) || (Math.max(scores.admiration || 0, scores.love || 0) > .6 && /\byou(?:r|'re)?\b/i.test(text)));

const SPOOKY = /\b(?:scary|spooky|creepy|horror|ghost|haunted)\b.*\b(?:story|stories|tale)\b|\b(?:story|tale)\b.*\b(?:ghost|haunted|scary|horror)/i;
// How she takes what they just said, before she has said a word. null when it calls for nothing special.
export function reactionTo(text, scores, card) {
  if (isHurting(text)) return { mood: 'tender', strength: 1 };
  if (isRival(text) && card?.reactions?.rival) return { mood: 'angry', strength: .7 };
  if (isPraise(text, scores)) return isShy(card) ? { mood: 'flustered', strength: .9 } : { mood: 'happy', strength: .7 };
  if (SPOOKY.test(text)) return { mood: 'scared', strength: .7 };   // a ghost story is told in a hushed voice
  const m = moodOf(scores); if (!m || m.strength <= .5) return null;
  return ['sad', 'scared'].includes(m.mood) ? { mood: 'tender', strength: .8 } : ['happy', 'excited'].includes(m.mood) ? { mood: m.mood, strength: .7 } : null;   // their good news is good news
}
// The mood in a set of go_emotions scores, or null for a plain line.
export function moodOf(scores = {}) {
  let best = null, top = 0; const sum = {};
  for (const [k, v] of Object.entries(scores)) { const m = OF[k]; if (m) sum[m] = (sum[m] || 0) + v * (SOFTER[k] || 1); }
  for (const [m, v] of Object.entries(sum)) if (v > top) { best = m; top = v; }
  if (!best || top < FLOOR || (scores.neutral || 0) > top + .15) return null;
  return { mood: best, strength: strengthOf(top) };
}
// The mood of one line of hers. `react` is how she took their words; `prev` is the line before, whose feeling lingers a little.
export function lineMood(text, scores, { react = null, prev = null, card = null } = {}) {
  const own = moodOf(scores);
  if (react?.mood === 'tender') return own && ['tender', 'sad'].includes(own.mood) ? { mood: 'tender', strength: 1 } : { mood: 'tender', strength: .8 };   // never cheerful or sharp at someone who is hurting
  if (DENIES.test(text) && isShy(card)) return { mood: 'flustered', strength: 1 };
  if (react?.mood === 'flustered' && own && ['angry', 'tender', 'sad'].includes(own.mood)) return react;   // snapping is how the shy ones hide it
  if (react?.mood === 'angry' && own && ['tender', 'happy'].includes(own.mood)) return react;                // "thank you very much" is not thanks here
  if (react && (!own || own.strength < react.strength)) return react;
  if (own) return own.mood === 'tender' && scores.love > .5 && isShy(card) ? { mood: 'flustered', strength: own.strength } : own;
  return prev && prev.strength > .4 ? { mood: prev.mood, strength: prev.strength * .5 } : null;
}

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
// The sphere's three colours for a mood: her own colours, pulled most of the way to the mood's.
export function moodColors(base, m) {
  if (!m || !MOODS[m.mood]) return base; const k = Math.min(1, .55 + .45 * m.strength);
  return MOODS[m.mood].colors.map((c, i) => { const a = hex(base[i]), b = hex(c); return '#' + a.map((v, j) => Math.round(v + (b[j] - v) * k).toString(16).padStart(2, '0')).join(''); });
}

// ---------- the voice: a card's voice settings plus the mood, as ZONOS3 controls
export const TUNES = { gender: ['identity.gender', 2], age: ['identity.age', 2], pitch: ['pitch.pitch', 2], range: ['pitch.pitch_range', 2], deep: ['texture.deep', 4], bright: ['texture.shrill', 4], husky: ['texture.husky', 4], raspy: ['texture.raspy', 4], soft: ['texture.soft', 4], authority: ['texture.authoritative', 4], lively: ['expressive.expressive', 8], chatty: ['delivery.conversational', 4],
  british: ['accents_en.british', 2], american: ['accents_en.american', 2], scottish: ['accents_en.scottish', 2], irish: ['accents_en.irish', 2], australian: ['accents_en.australian', 2], indian: ['accents_en.indian', 2], welsh: ['accents_en.welsh', 2] };
const ONE_WAY = new Set(['deep', 'bright', 'husky', 'raspy', 'soft', 'authority', 'british', 'american', 'scottish', 'irish', 'australian', 'indian', 'welsh']);
export const tuneDose = (name, v) => Math.max(ONE_WAY.has(name) ? 0 : -TUNES[name][1], Math.min(TUNES[name][1], v));
// How much longer speech gets per dose of tempo, as measured by Zyphra. Used to turn "speed: 1.1" into a dose.
const TEMPO = [[-2, 2.212], [-1, 1.451], [0, 1], [1, .779], [2, .63]];
export function tempoFor(speed) {
  const want = 1 / (speed || 1);
  for (let i = 1; i < TEMPO.length; i++) { const [x0, y0] = TEMPO[i - 1], [x1, y1] = TEMPO[i]; if (want <= y0 && want >= y1) return x0 + (x1 - x0) * (y0 - want) / (y0 - y1); }
  return want > 1 ? -2 : 2;
}
export function voiceControls(card, m) {
  const c = {}, add = (k, v) => { c[k] = (c[k] || 0) + v; };
  for (const [name, v] of Object.entries(card.tune || {})) if (TUNES[name]) add(TUNES[name][0], tuneDose(name, v));
  add('delivery.tempo', tempoFor(card.speed));
  const k = m && MOODS[m.mood] ? m.strength * (card.emotion ?? 1) : 0;
  if (k) for (const [name, v] of Object.entries(MOODS[m.mood].controls)) add(name, v * k);
  c['delivery.tempo'] = Math.max(-1.5, Math.min(1.5, c['delivery.tempo']));
  return Object.fromEntries(Object.entries(c).filter(([, v]) => Math.abs(v) > .01).map(([k, v]) => [k, +v.toFixed(2)]));
}
