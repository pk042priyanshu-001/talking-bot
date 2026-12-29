import { CreateWebWorkerMLCEngine } from '@mlc-ai/web-llm';
import { MicVAD } from '@ricky0123/vad-web';
import { systemPrompt, hello, lengths, cue } from './prompt.js';
import { parseCard, validate, settle, uiText, importCard, VOICES } from './persona.js';
import { createOrb } from './orb.js';
import { useTools } from './tools.js';
import { clean, takeSentences, isNoise, isBackchannel, isBlip, stripThink, isHurting, looksUnfinished, heardPart } from './text.js';
import { loadProfile, saveProfile, newChat, saveChat, listChats, deleteChat, chatTitle, chatLines, saveMemory, listMemories, db } from './db.js';
import { matchLore, loreNote, pinsBlock } from './lore.js';
import { SUMMARY_PROMPT, parseSummary, transcript, recall, memoryNote, indexText } from './memory.js';
import { MOODS, reactionTo, lineMood, moodColors } from './mood.js';
import { groupPrompt, GroupStream, splitSpeakers } from './group.js';
import { renderGallery } from './gallery.js';
import aliceCard from '../personas/alice.md';

const $ = (s) => document.querySelector(s);
const orb = createOrb($('#orb'));
// Brains she can run on. The start screen has a switch; ?brain=llama8b&ctx=4096 in the address overrides it for a session.
const BRAINS = { llama3b: { id: 'Llama-3.2-3B-Instruct-q4f16_1-MLC', lib: 'llama-3.2-3b' }, llama8b: { id: 'Llama-3.1-8B-Instruct-q4f16_1-MLC', lib: 'llama-3.1-8b' } };
const PARAMS = new URL(location.href).searchParams;
const brainKey = BRAINS[PARAMS.get('brain')] ? PARAMS.get('brain') : BRAINS[localStorage.brain] ? localStorage.brain : 'llama3b';
const brain = BRAINS[brainKey], MODEL = brain.id, CTX = Math.min(16384, Math.max(2048, Number(PARAMS.get('ctx')) || 8192));
const PAUSE_MS = 550;          // silence that counts as "you finished"
const UNFINISHED_WAIT = 1300;  // extra wait when the sentence sounds incomplete
const VOICE_OF_MIND = { temperature: .7, top_p: .9, get max_tokens() { return Math.round(lengths[talk].tokens * (group ? 1.6 : 1)); }, ...brain.extra };
const FALLBACKS = ['Hm. Go on.', "That's it? Fine. Keep talking.", 'Right. And?', 'Okay. Your turn.'];
const QUIET_NUDGE = 16000;     // after this long, the bot says something once
const KEEP = 24, TRIM_AT = 48; // messages: when the window passes TRIM_AT, the oldest are summarised into story memory and KEEP stay

const events = [];
const note = (type, extra = {}) => { events.push({ at: Math.round(performance.now()), type, ...extra }); if (events.length > 500) events.shift(); };

// ---------- who she is right now
let persona = settle(parseCard(aliceCard)), personaFile = 'alice';   // the built-in card, until loadPersona() reads the chosen one
let cards = [];              // the gallery: [{ file, card, profile, chats }]
let picked = ['alice'];      // gallery selection; several when it is a group
let group = null;            // { key, files, cards, names, profiles } while several characters share the room
let profile = { persona: 'alice', notes: '', visits: 0, lastTalk: 0 };
let chat = null;             // the conversation being saved
let memories = [];           // this character's long-term memories
let talk = lengths[localStorage.talk] ? localStorage.talk : 'normal';
const TALKS = ['short', 'normal', 'long'];
let engine, stt, tts, emb, vad, ctx, gain, analyser;
let awake = false, muted = false, embReady = false;
let history = [];
const chatKey = () => (group ? group.key : personaFile);
const whoName = () => (group ? group.names.join(' and ') : persona.name);
const cardOf = (name) => group?.cards.find((c) => c.name === name) || persona;

window.bot = { events, orb: orb.target, mood: (m) => setMood(m), get history() { return history; }, get engine() { return engine; }, get persona() { return persona; }, get chat() { return chat; }, get memories() { return memories; }, get group() { return group; },
  setPersona: (text, file) => usePersona(text, file), again, start, endChat, pin: pinLast, summarise: (msgs, kind) => summarise(msgs || chat?.messages || [], kind || 'end'), gallery: loadGallery,
  think: async (messages, opts = {}) => {
    const msgs = messages.map((m) => m.role === 'user' && !m.content.startsWith('[') ? { ...m, content: cue(persona, m.content) + m.content } : { ...m });
    const last = msgs.at(-1), plain = messages.at(-1)?.content || '';
    if (last?.role === 'user' && !plain.startsWith('[')) {
      const r = isHurting(plain) ? { note: '' } : await useTools(plain, { ...toolCtx, act: false, addNote() {}, setTimer() {}, cancelTimers: () => 0 }, () => {});
      const extra = [r.note, loreNote(matchLore(persona.lore, [plain, ...messages.slice(-3, -1).map((m) => m.content).reverse()])), await recallFor(plain)].filter(Boolean).join(' ');
      if (extra) last.content = extra + ' ' + last.content; if (r.note) note('tool', r);
    }
    return (await engine.chat.completions.create({ ...VOICE_OF_MIND, messages: [{ role: 'system', content: promptNow() }, ...msgs], ...opts })).choices[0].message.content.replace(/^\s*<think>[\s\S]*?<\/think>\s*/, '');
  } };

// ---------- her toolbox (search, weather, timers, notebook...) lives in tools.js; this is what it may touch here
const LOOKING_POLITE = ['One moment.', 'Let me check.', 'Let me look that up.'];
const LOOKING = ["Hang on, I'm looking.", 'Fine. Give me a second.', "Ugh. Checking. Don't get used to it.", 'One sec.'];
const timers = new Map(); let timerNo = 0;
function ding() { if (!ctx) return; try { const o = ctx.createOscillator(), g = ctx.createGain(), at = ctx.currentTime; o.type = 'sine'; o.frequency.setValueAtTime(880, at); o.frequency.setValueAtTime(1175, at + .18); g.gain.setValueAtTime(.0001, at); g.gain.exponentialRampToValueAtTime(.25, at + .02); g.gain.exponentialRampToValueAtTime(.0001, at + .8); o.connect(g).connect(ctx.destination); o.start(at); o.stop(at + .85); } catch {} }
const toolCtx = {
  act: true, get name() { return persona.name; },
  addNote: (fact) => { profile.notes = (profile.notes ? profile.notes + '\n' : '') + fact; saveProfile(profile); $('#notes-text').value = profile.notes; },
  defaultPlace: () => /\b(?:live|lives|living|based|staying|am|from|home is|home town is|hometown is) in ([A-Z][\w'’-]+(?: [A-Z][\w'’-]+)?)/.exec(profile.notes)?.[1] || '',
  setTimer: (ms, label, text) => {
    const id = ++timerNo;
    timers.set(id, setTimeout(() => {
      timers.delete(id);
      const fire = () => { if (turn || pending || userTalking || sttJobs || !chat) return setTimeout(fire, 700); if (ctx?.state === 'suspended') ctx.resume(); ding(); reply(`[the ${text} timer${label ? ` to ${label}` : ''} just went off. Tell them, your way, in one or two lines]`); };
      fire();
    }, ms));
  },
  cancelTimers: () => { const n = timers.size; for (const h of timers.values()) clearTimeout(h); timers.clear(); return n; },
};
let turnNo = 0, turn = null;   // the reply in progress
let lastHeard = '', aside = '', unheard = false;
let userTalking = false, pending = '', commitTimer, nudgeTimer, nudged = false, spokeAt = 0, sttJobs = 0;

// ---------- what the screen shows
const labels = { asleep: 'Asleep', loading: 'Waking up', listening: 'Listening', hearing: 'Hearing you', thinking: 'Thinking', speaking: 'Talking', muted: 'Mic muted' };
function show(state) {
  if (state === 'listening' && muted) state = 'muted';
  document.body.dataset.state = state;
  $('#status').textContent = awake && chat ? `${whoName()} · ${labels[state]}${moodNow && ['speaking', 'thinking'].includes(state) ? `, ${MOODS[moodNow.mood].word}` : ''}` : labels[state];
  orb.target.think = state === 'thinking' || state === 'loading' ? 1 : 0;
}
// The sphere wears her mood: it changes with each line she says, and drifts back to her own colours when she has been quiet a while.
let moodNow = null, moodTimer = 0;
function setMood(m, who = persona) {
  clearTimeout(moodTimer); if (m && (m.mood !== moodNow?.mood || Math.abs(m.strength - moodNow.strength) > .2)) note('mood', { mood: m.mood, strength: +m.strength.toFixed(2) });
  moodNow = m || null; document.body.dataset.mood = m?.mood || ''; orb.palette(moodColors(who.colors, m)); orb.energy(m ? 1 + (MOODS[m.mood].energy - 1) * m.strength : 1);
}
const calmDown = () => { clearTimeout(moodTimer); moodTimer = setTimeout(() => { if (!turn) { setMood(null); refresh(); } }, 6000); };
const refresh = () => { show(userTalking ? 'hearing' : turn?.playing ? 'speaking' : turn || sttJobs || pending ? 'thinking' : 'listening'); showAlts(); };
function log(who, text) { const p = document.createElement('p'); p.textContent = `${who}: ${text}`; $('#log').append(p); while ($('#log').children.length > 40) $('#log').firstChild.remove(); }
function caption(text, who = '') {
  $('#bot').className = ''; $('#who').textContent = who;
  $('#bot').replaceChildren(...text.split(' ').flatMap((w) => { const s = document.createElement('span'); s.textContent = w; return [s, ' ']; }));
}
function paint() {
  requestAnimationFrame(paint);
  if (!analyser) return;
  const c = turn?.playing;
  if (c && ctx.state === 'running') {
    const buf = paint.buf ??= new Float32Array(analyser.fftSize); analyser.getFloatTimeDomainData(buf);
    let sum = 0; for (const v of buf) sum += v * v;
    orb.target.level = Math.min(1, Math.sqrt(sum / buf.length) * 6.5);
    const spans = $('#bot').children, n = Math.ceil(spans.length * Math.min(1, progress(c) * 1.04));
    for (let i = 0; i < spans.length; i++) spans[i].classList.toggle('on', i < n);
  } else orb.target.level = 0;
}
const progress = (c) => Math.max(0, (ctx.currentTime - c.startedAt) / c.length);

// ---------- voice out
function playNext() {
  const t = turn; if (!t || t.playing || userTalking || pending || sttJobs) return;
  const c = t.queue.shift();
  if (!c) { if (t.llmDone && t.waiting === 0) finishTurn(); return; }
  const buffer = ctx.createBuffer(1, c.audio.length, c.rate); buffer.copyToChannel(c.audio, 0);
  const src = ctx.createBufferSource(); src.buffer = buffer; src.connect(gain);
  Object.assign(c, { src, startedAt: ctx.currentTime, length: buffer.duration });
  t.playing = c; caption(c.text, group ? c.who : ''); setMood(c.mood, cardOf(c.who));
  if (!t.started) {
    t.started = true;
    if (spokeAt) { const s = (performance.now() - spokeAt) / 1000; $('#speed').textContent = `${s.toFixed(1)} s to reply`; note('first-audio', { seconds: +s.toFixed(2) }); spokeAt = 0; }
  }
  note('say', { text: c.text, who: c.who, mood: c.mood?.mood || '' });
  src.onended = () => { if (turn !== t || t.playing !== c) return; t.said.push(group ? `${c.who}: ${c.text}` : c.text); t.playing = null; playNext(); refresh(); };
  src.start(); refresh();
}
const entryFor = (t, content) => ({ role: 'assistant', content, ...(t.alts ? { alts: [...t.alts, content], alt: t.alts.length } : {}) });
function finishTurn() {
  const t = turn, text = t.said.join(' ');
  if (text && !t.noPush) { push(entryFor(t, t.raw || text)); log(whoName(), text); }
  turn = null; note('turn-done'); refresh(); calmDown(); armNudge();
}
// Stop talking now. Remember only what was actually heard.
function cutOff() {
  const t = turn; if (!t) return false;
  const partial = t.playing ? heardPart(t.playing.text, progress(t.playing)) : '';
  const heard = [...t.said, partial ? (group ? `${t.playing.who}: ${partial}` : partial) : ''].filter(Boolean).join(' ');
  if (t.playing) { t.playing.src.onended = null; try { t.playing.src.stop(); } catch {} $('#bot').classList.add('cut'); }
  turn = null; tts.postMessage({ type: 'cancel', turn: ++turnNo });
  if (t.looking) { takeBack(t.looking.mine); note('cut-off', { heard: '', joined: t.looking.plain }); calmDown(); if (ctx.state === 'suspended') ctx.resume(); return false; }   // still looking things up: the model never saw it, so commit() asks it again together with the new words
  if (!t.llmDone) engine.interruptGenerate();
  if (!t.noPush) { t.entry = entryFor(t, t.raw || heard || '...'); push(t.entry); }
  if (heard) { lastHeard = heard.split(' ').slice(-6).join(' '); log(whoName(), heard + ' (interrupted)'); }
  note('cut-off', { heard }); calmDown();
  if (ctx.state === 'suspended') ctx.resume();
  return !!heard;
}

// ---------- the conversation on record
let saveTimer;
const saveSoon = () => { clearTimeout(saveTimer); saveTimer = setTimeout(() => chat && saveChat(chat).catch((e) => note('error', { where: 'save', message: String(e) })), 400); };
const takeBack = (m) => { for (const list of [history, chat?.messages]) { const i = list?.indexOf(m) ?? -1; if (i >= 0) list.splice(i, 1); } saveSoon(); };
function push(m) { history.push(m); if (chat) { chat.messages.push(m); saveSoon(); } }
// A long chat: the oldest lines become story memory, the recent ones stay in the model's window.
function trimHistory() {
  if (history.length <= TRIM_AT) return;
  const dropped = history.slice(0, history.length - KEEP); history = history.slice(-KEEP);
  while (history[0]?.role === 'assistant' && history.length > 1) history.shift();
  const c = chat; setTimeout(() => summarise(dropped, 'story', c), 0);
}
const story = () => (chat?.summary ? `Earlier in this very conversation (older lines were trimmed away): ${chat.summary}` : '');
const promptNow = () => [group
  ? groupPrompt(group.cards, { visits: profile.visits, length: talk, notesFor: (c) => group.profiles[c.name]?.notes || '' })
  : systemPrompt(persona, { notes: profile.notes, visits: profile.visits, length: talk }), story(), pinsBlock(chat?.pins)].filter(Boolean).join('\n\n');
const lastLines = (n) => history.slice(-n - 1).map((m) => m.content.replace(/\[[^\]]*\]\s*/g, '')).reverse();
const loreOf = () => (group ? group.cards.flatMap((c) => c.lore) : persona.lore);

// ---------- memory: embeddings in a worker, recall by meaning, summaries when a chat ends or gets long
let embNo = 0; const embJobs = new Map();
const readText = (msg, ms) => (embReady ? new Promise((ok, no) => { const id = ++embNo; embJobs.set(id, { ok, no }); emb.postMessage({ ...msg, id }); setTimeout(() => { if (embJobs.delete(id)) no(new Error(`${msg.type} timed out`)); }, ms); }) : Promise.resolve(null));
const embed = (texts) => readText({ type: 'embed', texts }, 8000);
const feel = (text) => readText({ type: 'feel', text }, 700).then((s) => s || {}, () => ({}));   // 28 feelings with a score each; none at all is fine too, she just says it plainly
async function recallFor(text) {
  if (!memories.length || text.split(/\s+/).length < 4) return '';
  try { const v = (await embed([text]))?.[0]; if (!v) return ''; const found = recall(memories, v); if (found.length) note('recall', { ids: found.map((m) => m.id) }); return memoryNote(found); } catch (e) { note('error', { where: 'recall', message: String(e) }); return ''; }
}
async function summarise(messages, kind, c = chat) {
  if (!c || !engine) return; const name = c.name || persona.name, text = transcript(messages, name);
  if (text.split('\n').length < 4) return;
  const before = llmBusy; let release; llmBusy = new Promise((r) => (release = r)); await before;
  try {
    const o = await engine.chat.completions.create({ ...brain.extra, temperature: 0, max_tokens: 220, messages: [{ role: 'system', content: SUMMARY_PROMPT(name) }, { role: 'user', content: text }] });
    const { summary, facts } = parseSummary(stripThink(o.choices[0].message.content) ?? '');
    if (!summary) return;
    if (kind === 'story') { c.summary = `${c.summary ? c.summary + ' ' : ''}${summary}`.slice(-900); }
    c.summarised = c.messages.length - (kind === 'story' ? history.length : 0);
    await saveChat(c);
    let vector = null; try { vector = (await embed([indexText({ summary, facts })]))?.[0] || null; } catch {}
    const m = { persona: c.persona, chatId: c.id, summary, facts, vector };
    await saveMemory(m); if (c.persona === chatKey()) memories.push({ ...m, at: Date.now() });
    note('memory', { kind, summary, facts });
  } catch (e) { note('error', { where: 'memory', message: String(e) }); } finally { release(); }
}
// A chat that was left open last time (tab closed) still gets its summary. One per waking, while the hello plays and before the model
// reads its brief: afterwards it would throw that reading away, and the first real answer would take ten seconds.
async function summariseStale() {
  const c = (await listChats(chatKey())).slice(0, 6).find((c) => c.id !== chat?.id && c.messages.length - (c.summarised || 0) >= 4);
  if (c) await summarise(c.messages.slice(c.summarised || 0), 'end', c);
}

// ---------- thinking
// Each line is read for its mood first, in order, then voiced in it.
const speak = (t, text, who = persona) => {
  const s = clean(text); if (!/[\p{L}\p{N}]/u.test(s)) return; t.waiting++;
  t.lines = (t.lines || Promise.resolve()).then(async () => {
    const scores = await feel(s); if (turn !== t) return;
    t.mood = lineMood(s, scores, { react: t.react, prev: t.lastWho === who.name ? t.mood : null, card: who }); t.lastWho = who.name;   // a feeling lingers, but not into someone else's line
    tts.postMessage({ type: 'say', turn: t.id, text: s, who: who.name, card: { voice: who.voice, speed: who.speed, tune: who.tune, emotion: who.emotion }, mood: t.mood });
  });
};
// How she takes what they just said: it shows on the sphere before she speaks, and colours the whole reply.
const takeIn = async (t, plain) => { const r = reactionTo(plain, await feel(plain), persona); if (turn !== t || !r) return; t.react = r; if (!t.playing) { setMood(r); refresh(); } };
const newTurn = () => (turn = { id: ++turnNo, queue: [], said: [], playing: null, waiting: 0, llmDone: false, started: false });
let llmBusy = Promise.resolve();
async function reply(content, plain = content) {
  clearTimeout(nudgeTimer); profile.lastTalk = Date.now(); saveProfile(profile);
  const mine = { role: 'user', content }; push(mine);
  trimHistory();
  const t = newTurn(); refresh();
  if (!plain.startsWith('[')) { t.looking = { mine, plain };      // her toolbox and her memory run before she thinks; she says "hang on" when the network is involved
    const lines = /tsundere/i.test(persona.tags + persona.personality) ? LOOKING : LOOKING_POLITE, busy = () => { if (turn === t) { speak(t, lines[Math.floor(Math.random() * lines.length)]); refresh(); } };
    const [r, mem] = await Promise.all([isHurting(plain) ? { tool: null, note: '' } : useTools(plain, toolCtx, busy).catch((e) => ({ tool: null, note: '', error: String(e) })), recallFor(plain), takeIn(t, plain)]);
    if (r.error) note('error', { where: 'tools', message: r.error });
    if (r.note) note('tool', { tool: r.tool, note: r.note });
    const lore = loreNote(matchLore(loreOf(), [plain, ...lastLines(2)])); if (lore) note('lore', { note: lore });
    const extra = [r.note, lore, mem].filter(Boolean).join(' '); if (extra) mine.content = extra + ' ' + content;
    if (turn !== t) return;   // they said more while she was looking: cutOff() took this back, and it was asked again with the rest
    t.looking = null;
  }
  await ask(t);
}
// Ask the model for the next line of the conversation as it stands, and speak it as it streams.
async function ask(t, { alts = null } = {}) {
  const before = llmBusy; let release; llmBusy = new Promise((r) => (release = r));
  await before;
  try {
    if (turn !== t) return;
    note('asking'); t.alts = alts;
    const stream = await engine.chat.completions.create({ stream: true, stream_options: { include_usage: true }, ...VOICE_OF_MIND, messages: [{ role: 'system', content: promptNow() }, ...history] });
    let buf = '', first = true, tok = 0; t.raw = ''; const asked = performance.now(), gs = group ? new GroupStream(group.names) : null;
    for await (const part of stream) {
      if (part.usage) { note('usage', { prefilled: part.usage.prompt_tokens, generated: part.usage.completion_tokens, prefill_tps: Math.round(part.usage.extra?.prefill_tokens_per_s || 0), decode_tps: Math.round(part.usage.extra?.decode_tokens_per_s || 0) }); continue; }
      if (!tok++) note('first-token', { ms: Math.round(performance.now() - asked) });
      const d = part.choices[0]?.delta?.content || ''; buf += d; t.raw += d;
      if (turn !== t) continue;                                                         // drain quietly after an interruption
      if (gs) { for (const s of gs.push(d)) { if (first) note('first-sentence', { ms: Math.round(performance.now() - asked), tokens: tok }); speak(t, s.text, cardOf(s.name)); first = false; } continue; }
      const open = stripThink(buf); if (open === null) continue; buf = open;
      const [ready, rest] = takeSentences(buf, first); buf = rest;
      for (const s of ready) { if (first) note('first-sentence', { ms: Math.round(performance.now() - asked), tokens: tok }); speak(t, s); first = false; }
    }
    if (turn === t) { if (gs) for (const s of gs.end()) speak(t, s.text, cardOf(s.name)); else for (const s of takeSentences(buf + ' ', first, true)[0]) speak(t, s); }
    if (turn === t && t.waiting === 0 && t.queue.length === 0 && !t.started) { note('nothing-to-say', { raw: t.raw }); speak(t, FALLBACKS[Math.floor(Math.random() * FALLBACKS.length)]); }
  } catch (e) { console.error(e); note('error', { where: 'brain', message: String(e) }); if (turn === t) $('#you').textContent = uiText(persona).brainTripped; }
  finally { try { const m = await engine.getMessage(); if (m) t.raw = m; } catch {} t.llmDone = true; note('brain-done', { interrupted: turn !== t, chars: (t.raw || '').length }); t.raw = stripThink(t.raw) ?? ''; if (t.entry) { t.entry.content = t.raw; if (t.entry.alts) t.entry.alts[t.entry.alt] = t.raw; saveSoon(); } release(); if (turn === t) playNext(); refresh(); }
}
// Another take: the same question, a different answer, the earlier ones kept.
async function again() {
  const e = history.at(-1); if (turn || !chat || !e || e.role !== 'assistant' || history.length < 2) return;
  history.pop(); const j = chat.messages.lastIndexOf(e); if (j >= 0) chat.messages.splice(j, 1);
  spokeAt = performance.now(); note('again'); const t = newTurn(); refresh(); await takeIn(t, (history.at(-1)?.content || '').replace(/^(?:\[[^\]]*\]\s*)+/, ''));
  await ask(t, { alts: e.alts || [e.content] });
}
// Flip between the takes she gave; the chosen one is what she remembers saying.
function showAlt(i) {
  const e = history.at(-1); if (turn || !e?.alts || i < 0 || i >= e.alts.length) return;
  e.alt = i; e.content = e.alts[i]; saveSoon(); note('alt', { i });
  const t = newTurn(); t.raw = e.content; t.llmDone = true; t.noPush = true;
  if (group) for (const s of splitSpeakers(e.content, group.names)) for (const x of takeSentences(s.text + ' ', true, true)[0]) speak(t, x, cardOf(s.name));
  else for (const x of takeSentences(e.content + ' ', true, true)[0]) speak(t, x);
  refresh();
}
function showAlts() {
  const e = history.at(-1), ok = awake && chat && !turn && e?.role === 'assistant' && !pending && !userTalking;
  $('#takes').hidden = !ok; if (!ok) return;
  const n = e.alts?.length || 1, i = e.alt ?? 0; $('#alt-n').textContent = `${i + 1}/${n}`; $('#alt-prev').disabled = i <= 0; $('#alt-next').disabled = i >= n - 1;
  $('#pin').textContent = chat.pins.some((p) => p.includes(clean(e.content).slice(0, 80))) ? 'Pinned' : 'Pin this';
}
function pinLast() {
  const e = history.at(-1), u = history.at(-2); if (!chat || !e || e.role !== 'assistant') return;
  const line = `${u?.role === 'user' ? `You: ${clean(u.content).slice(0, 140)} / ` : ''}${whoName()}: ${clean(e.content).slice(0, 220)}`;
  if (chat.pins.includes(line)) return; chat.pins.push(line); if (chat.pins.length > 8) chat.pins.shift(); saveSoon(); note('pin', { line }); showAlts();
}
async function greet() {
  const last = profile.lastTalk, hours = last ? (Date.now() - last) / 36e5 : null, hour = new Date().getHours();
  const greeting = group ? group.cards.map((c) => `${c.name}: ${hello(c, profile.visits, hours, hour)}`).join('\n') : hello(persona, profile.visits, hours, hour);
  profile.visits++; profile.lastTalk = Date.now(); await saveProfile(profile);
  $('#you').textContent = $('#speed').textContent = ''; nudged = true; aside = '';
  const opener = { role: 'user', content: `Repeat this word for word, and add nothing: "${greeting.replace(/\n/g, ' ')}"`, prime: true }; push(opener);
  const t = newTurn();
  if (group) for (const s of splitSpeakers(greeting, group.names)) for (const x of takeSentences(s.text + ' ', true, true)[0]) speak(t, x, cardOf(s.name)); else for (const s of takeSentences(greeting + ' ', true, true)[0]) speak(t, s);
  t.raw = greeting; t.llmDone = true; refresh();
  // While the hello plays, the model reads its brief (and any resumed history) and writes the same hello, so the first real answer is quick.
  const mine = history; while (turn === t && t.waiting > 0) await new Promise((ok) => setTimeout(ok, 50));   // let the voice go first
  if (turn === t && !userTalking) await summariseStale();
  const before = llmBusy; let release; llmBusy = new Promise((ok) => (release = ok)); await before;
  try { if (history === mine) { const o = await engine.chat.completions.create({ ...brain.extra, temperature: 0, max_tokens: 90, messages: [{ role: 'system', content: promptNow() }, ...mine.slice(0, mine.indexOf(opener) + 1)] }); t.raw = stripThink(o.choices[0].message.content) ?? ''; const e = mine.slice(mine.indexOf(opener) + 1).find((m) => m.role === 'assistant'); if (e) { e.content = t.raw; saveSoon(); } note('primed', { text: t.raw }); } }
  catch (e) { console.error(e); } finally { release(); }
}
function armNudge() {
  clearTimeout(nudgeTimer); if (nudged || muted) return;
  nudgeTimer = setTimeout(() => { if (!turn && !userTalking && !pending && !sttJobs && !document.hidden && chat && !document.querySelector('dialog[open]')) { nudged = true; reply('[silence]'); } }, QUIET_NUDGE);
}

// ---------- voice in
function onTalking() {                       // definitely speech, not a cough
  userTalking = true; clearTimeout(commitTimer); clearTimeout(nudgeTimer);
  if (turn?.playing) { ctx.suspend(); note('paused-for-you'); }  // hush first, decide once we know the words
  refresh();
}
// Head start: transcribe after a short lull, while still waiting to be sure they finished.
// If they carry on talking, that early guess is thrown away.
const LULL_FRAMES = 6;                       // about 0.2 s; each frame is 32 ms
let recent = [], quiet = 0, early = null, jobNo = 0; const jobs = new Map();
function hear(audio) { const job = { wanted: false, text: undefined }; jobs.set(++jobNo, job); stt.postMessage({ type: 'hear', id: jobNo, audio }, [audio.buffer]); return job; }
function onFrame(p, frame) {
  recent.push(frame.slice()); if (!inSpeech && recent.length > 11) recent.shift();
  if (p > .6) { quiet = 0; early = null; } else if (p < .4) quiet++;
  if (userTalking && !early && quiet === LULL_FRAMES) { const a = new Float32Array(recent.length * frame.length); recent.forEach((f, i) => a.set(f, i * frame.length)); early = hear(a); }
}
let inSpeech = false;
const endSpeech = () => { inSpeech = false; early = null; recent = recent.slice(-11); };
function onStopped(audio) {
  const job = early || hear(audio); endSpeech();
  userTalking = false; spokeAt = performance.now() - PAUSE_MS; sttJobs++; job.wanted = true; refresh();
  if (job.text !== undefined) onWords(job.text);
}
function onTranscript(id, text) { const job = jobs.get(id); if (!job) return; jobs.delete(id); job.text = text; if (job.wanted) onWords(text); }
function carryOn() { gain.gain.setTargetAtTime(1, ctx.currentTime, .05); if (ctx.state === 'suspended' && !userTalking) ctx.resume(); playNext(); refresh(); if (!turn) armNudge(); }
function onWords(text) {
  sttJobs--; note('heard', { text });
  if (!chat) return refresh();
  if (isNoise(text)) return pending ? schedule() : carryOn();
  if (turn?.playing && !pending && (isBackchannel(text) || isBlip(text, persona.name))) { note('backchannel'); return carryOn(); }
  pending = (pending + ' ' + text).trim(); $('#you').textContent = pending;
  schedule();
}
function schedule() {
  clearTimeout(commitTimer); if (userTalking || sttJobs) return refresh();
  commitTimer = setTimeout(commit, looksUnfinished(pending) ? UNFINISHED_WAIT : 0); refresh();
}
function commit() {
  let text = pending; pending = ''; nudged = false; if (!text) return carryOn();
  gain.gain.setTargetAtTime(1, ctx.currentTime, .02);
  let interrupted = false, first = '';
  if (turn) {
    first = turn.looking?.plain || ''; interrupted = cutOff();
    // Nothing was heard yet, so this is the rest of the same thought. Show them joined, but keep the history as it is so the model's memory stays warm.
    if (first) $('#you').textContent = `${first} ${text}`;
    else if (!interrupted) { const prev = history.at(-2)?.role === 'user' ? history.at(-2).content.replace(/^\[[^\]]*\] /, '') : ''; if (prev && prev !== '[silence]') $('#you').textContent = `${prev} ${text}`; unheard = true; }
  }
  log('You', text);
  if (/^(?:please )?(?:stop|wait|quiet|be quiet|hold on|shut up|pause|enough)(?: it| please| talking)?[.!]*$/i.test(text)) { note('stopped'); aside = '[they told you to stop talking, and you did] '; spokeAt = 0; return refresh(); }
  if (first) text = `${first} ${text}`;
  const soft = cue(persona, text);
  reply((interrupted ? `[interrupts you; the last words they heard were "${lastHeard}"] ` : unheard ? '[they did not hear your last reply; this continues what they were saying] ' : aside) + soft + text, text); aside = ''; unheard = false;
}

// ---------- starting up
function worker(file, part, handle) {
  const w = new Worker(`/js/${file}.worker.js`, { type: 'module' });
  const ready = new Promise((ok, bad) => {
    w.onerror = (e) => bad(new Error(e.message || `${part} failed to start`));
    w.onmessage = ({ data }) => {
      if (data.type === 'progress') bar(part, data.value * .9); else if (data.type === 'ready') { bar(part, 1); ok(); }
      else if (data.type === 'error' && !awake) bad(new Error(data.message)); else handle(data);
    };
  });
  w.postMessage({ type: 'load' }); return [w, ready];
}
const bar = (part, v) => { const p = $(`[data-part=${part}] progress`); p.value = Math.max(p.value, v); };
async function wake() {
  $('#choose').hidden = true; $('#loading').hidden = false; $('#problem').textContent = ''; show('loading'); orb.target.wake = .35;
  try {
    if (!navigator.gpu || !(await navigator.gpu.requestAdapter())) throw new Error('This needs a recent Google Chrome with graphics acceleration turned on.');
    ctx = new AudioContext(); await ctx.resume();
    gain = ctx.createGain(); analyser = ctx.createAnalyser(); analyser.fftSize = 1024; gain.connect(analyser); analyser.connect(ctx.destination);
    let mic = null;
    try { mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } }); } catch (e) { note('no-mic', { message: String(e) }); }
    let earsOk, voiceOk, memOk;
    [stt, earsOk] = worker('stt', 'ears', (d) => { if (d.type === 'text') { note('transcribed', { ms: Math.round(d.ms) }); onTranscript(d.id, d.text); } else { note('error', { where: 'ears', message: d.message }); onTranscript(d.id, ''); } });
    [tts, voiceOk] = worker('tts', 'voice', (d) => {
      if (d.type === 'restarted') return note('voice-restarted', { message: d.message });
      if (!turn || d.turn !== turn.id) return; turn.waiting--;
      if (d.type === 'audio') { turn.queue.push(d); note('voiced', { ms: Math.round(d.ms), mood: d.mood?.mood || '', chars: d.text.length, seconds: +(d.audio.length / d.rate).toFixed(1) }); } else note('error', { where: 'voice', message: d.message });
      playNext(); refresh();
    });
    [emb, memOk] = worker('embed', 'memory', (d) => { const j = embJobs.get(d.id); if (!j) return; embJobs.delete(d.id); if (d.type === 'vectors') j.ok(d.vectors); else j.no(new Error(d.message)); });
    memOk = memOk.then(() => { embReady = true; }, (e) => note('error', { where: 'memory', message: String(e) }));   // she can live without the index
    const brainOk = CreateWebWorkerMLCEngine(new Worker('/js/llm.worker.js', { type: 'module' }), MODEL, {
      initProgressCallback: (r) => bar('brain', r.progress * .95),
      appConfig: { model_list: [{ model: `${location.origin}/models/mlc-ai/${MODEL}`, model_id: MODEL, model_lib: `${location.origin}/models/webllm/${brain.lib}.wasm`, overrides: { context_window_size: CTX, ...brain.overrides } }] },
    }).then(async (e) => { engine = e; await e.chat.completions.create({ messages: [{ role: 'user', content: 'Hi' }], max_tokens: 1, ...brain.extra }); bar('brain', 1); });
    await Promise.all([earsOk, voiceOk, brainOk, memOk]);
    if (mic) {
      vad = await MicVAD.new({
        model: 'v5', baseAssetPath: '/vad/', onnxWASMBasePath: '/vad/', startOnLoad: false, getStream: async () => mic, pauseStream: async () => {}, resumeStream: async () => mic,
        positiveSpeechThreshold: .6, negativeSpeechThreshold: .4, redemptionMs: PAUSE_MS, minSpeechMs: 220, preSpeechPadMs: 350,
        onSpeechStart: () => { inSpeech = true; if (turn?.playing) gain.gain.setTargetAtTime(.35, ctx.currentTime, .03); },
        onVADMisfire: () => { endSpeech(); if (!userTalking) carryOn(); },
        onSpeechRealStart: onTalking, onSpeechEnd: onStopped,
        onFrameProcessed: (p, f) => { onFrame(p.isSpeech, f); let s = 0; for (const v of f) s += v * v; orb.target.mic = p.isSpeech > .5 && !turn?.playing ? Math.min(1, Math.sqrt(s / f.length) * 9) : 0; },
      });
      await vad.start();
    } else { muted = true; $('#mic').disabled = true; $('#mic').textContent = 'No mic'; }
    awake = true; orb.target.wake = 1; $('#loading').hidden = true; $('#brain-line').hidden = true; note('awake'); note('brain', { model: MODEL, ctx: CTX });
    return true;
  } catch (e) {
    console.error(e); note('error', { where: 'start', message: String(e?.message || e) });
    $('#problem').textContent = `${uiText(persona).failed} ${e?.message || e}`; $('#loading').hidden = true; $('#choose').hidden = false; $('#wake').textContent = 'Reload and try again'; $('#wake').onclick = () => location.reload(); show('asleep'); orb.target.wake = 0;
    return false;
  }
}

// ---------- a conversation: begin, resume, end
async function start({ resume = null } = {}) {
  if (chat) await endChat({ quiet: true });
  if (group) { for (let i = 0; i < group.cards.length; i++) group.profiles[group.cards[i].name] = await loadProfile(group.files[i]); }
  profile = await loadProfile(group ? group.files[0] : personaFile);
  memories = await listMemories(chatKey());
  if (resume) { chat = resume; history = chat.messages.slice(-KEEP); while (history[0]?.role === 'assistant' && history.length > 1) history.shift(); for (const m of history.slice(-6)) log(m.role === 'user' ? 'You' : whoName(), clean(m.content)); }
  else { chat = newChat(chatKey(), whoName()); history = []; }
  $('#intro').hidden = true; $('#talk').hidden = false; $('#type').hidden = false; $('#characters').hidden = false; $('#open-chats').hidden = false;
  caption(''); $('#you').textContent = ''; lastHeard = ''; aside = ''; unheard = false; pending = '';
  note('chat', { id: chat.id, resumed: !!resume, key: chatKey() });
  await greet();
}
async function endChat({ quiet = false } = {}) {
  if (!chat) return;
  cutOff(); clearTimeout(nudgeTimer); clearTimeout(commitTimer); pending = ''; aside = ''; lastHeard = ''; unheard = false;
  const c = chat; chat = null; history = []; caption(''); $('#you').textContent = '';
  clearTimeout(saveTimer); await saveChat(c);
  if (c.messages.length - (c.summarised || 0) >= 4) setTimeout(() => summarise(c.messages.slice(c.summarised || 0), 'end', c), 0);
  if (!quiet) { $('#talk').hidden = true; $('#type').hidden = true; $('#characters').hidden = true; $('#open-chats').hidden = true; $('#intro').hidden = false; $('#choose').hidden = false; show('listening'); await loadGallery(); }
}

// ---------- the characters screen
const toggleGroup = () => $('#group-toggle').checked;
function applyPersona(card) {
  persona = card; const ui = uiText(card);
  document.title = ui.title; $('#open-notes').textContent = $('#notes-title').textContent = ui.knows; $('#notes-help').textContent = ui.notesHelp;
  setMood(null, card); document.documentElement.style.setProperty('--accent', card.colors[1]);
  note('persona', { name: card.name, voice: card.voice, file: personaFile });
}
function sayWho() {
  const them = picked.map((f) => cards.find((c) => c.file === f)?.card).filter(Boolean), ui = uiText(persona);
  if (them.length > 1) { $('#hello').textContent = `Say hello to ${them.slice(0, -1).map((c) => c.name).join(', ')} and ${them.at(-1).name}.`; $('#tagline').textContent = 'They will share the room and answer in turn, each in their own voice.'; $('#wake').textContent = 'Wake them up'; }
  else { $('#hello').textContent = ui.hello; $('#tagline').textContent = ui.tagline; $('#wake').textContent = ui.wake; }
  listChats(picked.length > 1 ? picked.join('+') : personaFile).then((l) => { $('#resume').hidden = !l.length; if (l.length) $('#resume').textContent = `Pick up where you left off (${chatTitle(l[0])})`; $('#resume').dataset.id = l[0]?.id || ''; });
}
async function loadGallery() {
  let list = []; try { list = (await (await fetch('/api/personas', { cache: 'no-store' })).json()).personas || []; } catch {}
  const items = [];
  for (const p of list) { try { const r = await fetch(`/personas/${encodeURIComponent(p.file)}.md`, { cache: 'no-store' }); if (!r.ok) continue; const card = parseCard(await r.text()); if (!validate(card).ok) continue; items.push({ file: p.file, card: settle(card), profile: await db.get('profiles', p.file), chats: await db.count('chats', p.file) }); } catch {} }
  if (!items.some((i) => i.file === 'alice')) items.unshift({ file: 'alice', card: settle(parseCard(aliceCard)), profile: await db.get('profiles', 'alice'), chats: await db.count('chats', 'alice') });
  if (localStorage.personaText && localStorage.personaFileOfText === personaFile && items.some((i) => i.file === personaFile)) { const i = items.find((x) => x.file === personaFile); const c = parseCard(localStorage.personaText); if (validate(c).ok) i.card = settle(c); }
  cards = items; picked = picked.filter((f) => cards.some((c) => c.file === f)); if (!picked.length) picked = [cards[0].file];
  renderGallery($('#gallery'), cards, { selected: picked, group: toggleGroup(), onPick: pickCard });
  sayWho();
}
function pickCard(file) {
  if (toggleGroup()) { picked = picked.includes(file) ? picked.filter((f) => f !== file) : [...picked, file].slice(-3); if (!picked.length) picked = [file]; }
  else picked = [file];
  const primary = cards.find((c) => c.file === picked[0]); personaFile = primary.file; localStorage.personaFile = personaFile;
  applyPersona(primary.card);
  renderGallery($('#gallery'), cards, { selected: picked, group: toggleGroup(), onPick: pickCard }); sayWho();
}
function settleGroup() {
  if (picked.length > 1) { const members = picked.map((f) => cards.find((c) => c.file === f)); group = { key: picked.join('+'), files: picked, cards: members.map((m) => m.card), names: members.map((m) => m.card.name), profiles: {} }; }
  else group = null;
}
async function loadPersona() {
  const param = PARAMS.get('persona');   // ?persona=sage picks a file from the folder
  if (param && /^[a-z0-9_-]{1,41}$/i.test(param)) { delete localStorage.personaText; localStorage.personaFile = param; }
  personaFile = localStorage.personaFile || 'alice';
  let text = localStorage.personaFileOfText === personaFile ? localStorage.personaText || '' : '';
  if (!text) { try { const r = await fetch(`/personas/${encodeURIComponent(personaFile)}.md`, { cache: 'no-store' }); if (r.ok) text = await r.text(); } catch {} }
  if (!text || !validate(parseCard(text)).ok) { text = aliceCard; personaFile = 'alice'; delete localStorage.personaText; }
  picked = [personaFile]; applyPersona(settle(parseCard(text)));
  await loadGallery();
}
// Switch character from the editor. If she is awake, the conversation starts over and the new one says hello.
async function usePersona(text, file = personaFile) {
  const card = parseCard(text), v = validate(card); if (!v.ok) throw new Error(v.errors.join(' '));
  localStorage.personaText = text; localStorage.personaFile = personaFile = file; localStorage.personaFileOfText = file;
  picked = [file]; group = null; applyPersona(settle(card));
  const i = cards.findIndex((c) => c.file === file); if (i >= 0) cards[i].card = persona; else cards.push({ file, card: persona, profile: null, chats: 0 });
  $('#group-toggle').checked = false; renderGallery($('#gallery'), cards, { selected: picked, group: false, onPick: pickCard }); sayWho();
  if (awake && chat) await start();
  return persona;
}

// ---------- controls
show('asleep'); paint();
const personaReady = loadPersona();
async function begin(resumeId) {
  await personaReady; settleGroup();
  const resume = resumeId ? (await listChats(chatKey())).find((c) => c.id === resumeId) : null;
  if (!awake) { $('#choose').hidden = true; if (!(await wake())) return; }
  await start({ resume });
}
$('#wake').onclick = () => begin();
$('#resume').onclick = () => begin($('#resume').dataset.id);
$('#group-toggle').onchange = () => { if (!toggleGroup()) picked = picked.slice(0, 1); renderGallery($('#gallery'), cards, { selected: picked, group: toggleGroup(), onPick: pickCard }); sayWho(); };
$('#characters').onclick = () => endChat();
$('#brain').value = brainKey; $('#brain').onchange = () => { localStorage.brain = $('#brain').value; note('brain-pick', { brain: $('#brain').value }); };
$('#mic').onclick = async () => {
  muted = !muted; $('#mic').setAttribute('aria-pressed', muted); $('#mic').textContent = muted ? 'Unmute mic' : 'Mute mic';
  if (muted) { await vad.pause(); endSpeech(); userTalking = false; orb.target.mic = 0; clearTimeout(nudgeTimer); if (!sttJobs) carryOn(); } else await vad.start(); refresh();
};
$('#type').onsubmit = (e) => { e.preventDefault(); const v = $('#line').value.trim(); if (!v || !chat) return; $('#line').value = ''; spokeAt = performance.now(); pending = (pending + ' ' + v).trim(); $('#you').textContent = pending; clearTimeout(commitTimer); commit(); };
const showTalk = () => { $('#length').textContent = { short: 'Short replies', normal: 'Normal replies', long: 'Long replies' }[talk]; $('#length').setAttribute('aria-pressed', talk !== 'normal'); };
$('#length').onclick = () => { talk = TALKS[(TALKS.indexOf(talk) + 1) % TALKS.length]; localStorage.talk = talk; showTalk(); note('length', { talk }); };
showTalk();
$('#again').onclick = () => again();
$('#alt-prev').onclick = () => showAlt((history.at(-1)?.alt ?? 0) - 1);
$('#alt-next').onclick = () => showAlt((history.at(-1)?.alt ?? 0) + 1);
$('#pin').onclick = pinLast;
$('#open-notes').onclick = () => { $('#notes-text').value = profile.notes; $('#notes').showModal(); };
$('#save-notes').onclick = () => { profile.notes = $('#notes-text').value.trim(); saveProfile(profile); };

// ---------- past chats
async function showChats() {
  const list = await listChats(chatKey()), el = $('#chat-list'); el.replaceChildren();
  $('#chats-title').textContent = `Chats with ${whoName()}`;
  if (!list.length) { const p = document.createElement('p'); p.className = 'help'; p.textContent = 'No saved chats yet. Every conversation is kept here, on this computer.'; el.append(p); }
  for (const c of list) {
    const li = document.createElement('li'); if (c.id === chat?.id) li.classList.add('now');
    const t = document.createElement('div'); const b = document.createElement('strong'); b.textContent = chatTitle(c); const s = document.createElement('small'); s.textContent = `${new Date(c.updatedAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })} · ${chatLines(c)} lines${c.pins.length ? ` · ${c.pins.length} pinned` : ''}${c.id === chat?.id ? ' · this one' : ''}`; t.append(b, s);
    const row = document.createElement('div'); row.className = 'row';
    const open = document.createElement('button'); open.type = 'button'; open.className = 'quiet'; open.textContent = c.id === chat?.id ? 'Open' : 'Pick up'; open.disabled = c.id === chat?.id; open.onclick = async () => { $('#chats').close(); await start({ resume: c }); };
    const del = document.createElement('button'); del.type = 'button'; del.className = 'quiet'; del.textContent = 'Delete'; del.setAttribute('aria-label', `Delete chat: ${chatTitle(c)}`); del.onclick = async () => { await deleteChat(c.id); if (c.id === chat?.id) { chat.messages = []; chat.pins = []; } li.remove(); };
    row.append(open, del); li.append(t, row); el.append(li);
  }
  $('#chats').showModal();
}
$('#open-chats').onclick = showChats;

// ---------- persona editor
const pd = { file: $('#persona-file'), text: $('#persona-text'), check: $('#persona-check'), pick: $('#persona-import'), fname: $('#persona-filename') };
const tell = (msg, level) => { pd.check.textContent = msg; pd.check.dataset.level = level; };
function checkCard() {
  const card = parseCard(pd.text.value), v = validate(card);
  if (v.errors.length) tell(v.errors.join(' '), 'error'); else if (v.warnings.length) tell(v.warnings.join(' '), 'warn');
  else tell(`${card.name}, ${card.pronouns}, voice ${VOICES[card.voice].split(',')[0]}, speed ${card.speed}, ${card.raw.length.toLocaleString()} characters${card.lore.length ? `, ${card.lore.length} lorebook entries` : ''}. Looks good.`, 'ok');
  $('#persona-apply').disabled = !v.ok; return v;
}
async function listPersonas() {
  let list = []; try { list = (await (await fetch('/api/personas', { cache: 'no-store' })).json()).personas || []; } catch {}
  pd.file.replaceChildren(...list.map((p) => Object.assign(document.createElement('option'), { value: p.file, textContent: `${p.name}  (${p.file}.md)` })));
  if (![...pd.file.options].some((o) => o.value === personaFile)) pd.file.append(Object.assign(document.createElement('option'), { value: personaFile, textContent: personaFile }));
  pd.file.value = personaFile;
}
$('#open-persona').onclick = async () => { await listPersonas(); pd.text.value = (localStorage.personaFileOfText === personaFile && localStorage.personaText) || persona.raw; pd.fname.value = ''; checkCard(); $('#persona').showModal(); };
pd.file.onchange = async () => { try { const r = await fetch(`/personas/${encodeURIComponent(pd.file.value)}.md`, { cache: 'no-store' }); if (!r.ok) throw new Error(r.status); pd.text.value = await r.text(); checkCard(); } catch { tell('Could not read that file.', 'error'); } };
let checkTimer; pd.text.oninput = () => { clearTimeout(checkTimer); checkTimer = setTimeout(checkCard, 250); };
$('#persona-import-btn').onclick = () => pd.pick.click();
pd.pick.onchange = async () => { const f = pd.pick.files[0]; pd.pick.value = ''; if (!f) return; try { pd.text.value = importCard(new Uint8Array(await f.arrayBuffer()), f.name); checkCard(); pd.text.focus(); } catch (e) { tell(`Could not read that card: ${e.message}`, 'error'); } };
$('#persona-export').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([pd.text.value], { type: 'text/markdown' })); a.download = `${(parseCard(pd.text.value).name || 'persona').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.md`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
$('#persona-save').onclick = async () => {
  const name = pd.fname.value.trim() || (parseCard(pd.text.value).name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-'); if (!name) return tell('Give the file a name first.', 'error'); if (!checkCard().ok) return;
  try { const j = await (await fetch(`/api/persona?q=${encodeURIComponent(name)}`, { method: 'PUT', body: pd.text.value })).json(); if (j.error) throw new Error(j.error); personaFile = name; await listPersonas(); await loadGallery(); tell(`Saved as personas/${name}.md. Press Apply to use it.`, 'ok'); } catch (e) { tell(`Could not save: ${e.message}`, 'error'); }
};
$('#persona-form').onsubmit = (e) => { if (e.submitter?.value !== 'apply') return; if (!checkCard().ok) return e.preventDefault(); usePersona(pd.text.value, pd.file.value).catch((err) => { note('error', { where: 'persona', message: String(err) }); }); };
