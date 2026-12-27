import { CreateWebWorkerMLCEngine } from '@mlc-ai/web-llm';
import { MicVAD } from '@ricky0123/vad-web';
import { systemPrompt, hello, lengths, cue } from './prompt.js';
import { parseCard, validate, settle, uiText, importCard, VOICES } from './persona.js';
import aliceCard from '../personas/alice.md';
import { createOrb } from './orb.js';
import { useTools } from './tools.js';
import { clean, takeSentences, isNoise, isBackchannel, isBlip, stripThink, isHurting, looksUnfinished, heardPart } from './text.js';

const $ = (s) => document.querySelector(s);
const orb = createOrb($('#orb'));
const brain = { id: 'Llama-3.2-3B-Instruct-q4f16_1-MLC', lib: 'llama-3.2-3b' }, MODEL = brain.id;
const PAUSE_MS = 550;          // silence that counts as "you finished"
const UNFINISHED_WAIT = 1300;  // extra wait when the sentence sounds incomplete
const VOICE_OF_MIND = { temperature: .7, top_p: .9, get max_tokens() { return lengths[talk].tokens; }, ...brain.extra };
const FALLBACKS = ['Hm. Go on.', "That's it? Fine. Keep talking.", 'Right. And?', 'Okay. Your turn.'];
const QUIET_NUDGE = 16000;     // after this long, the bot says something once

const events = [];
const note = (type, extra = {}) => { events.push({ at: Math.round(performance.now()), type, ...extra }); if (events.length > 500) events.shift(); };
window.bot = { events, orb: orb.target, get history() { return history; }, get engine() { return engine; }, get persona() { return persona; }, setPersona: (text, file) => usePersona(text, file), think: async (messages, opts = {}) => {
  const msgs = messages.map((m) => m.role === 'user' && !m.content.startsWith('[') ? { ...m, content: cue(persona, m.content) + m.content } : { ...m });
  const last = msgs.at(-1), plain = messages.at(-1)?.content || '';
  if (last?.role === 'user' && !plain.startsWith('[') && !isHurting(plain)) { const r = await useTools(plain, { ...toolCtx, act: false, addNote() {}, setTimer() {}, cancelTimers: () => 0 }, () => {}); if (r.note) last.content = r.note + ' ' + last.content; note('tool', r); }
  return (await engine.chat.completions.create({ ...VOICE_OF_MIND, messages: [{ role: 'system', content: systemPrompt(persona, { notes, visits, length: talk }) }, ...msgs], ...opts })).choices[0].message.content.replace(/^\s*<think>[\s\S]*?<\/think>\s*/, '');
} };

let persona = settle(parseCard(aliceCard)), personaFile = 'alice';   // the built-in card, until loadPersona() reads the chosen one
let notes = localStorage.notes || '';
let visits = Number(localStorage.visits || 0), greeting = '';
let talk = lengths[localStorage.talk] ? localStorage.talk : 'normal';
const TALKS = ['short', 'normal', 'long'];
let engine, stt, tts, vad, ctx, gain, analyser;
let awake = false, muted = false;
let history = [];

// ---------- her toolbox (search, weather, timers, notebook...) lives in tools.js; this is what it may touch here
const LOOKING = ["Hang on, I'm looking.", 'Fine. Give me a second.', "Ugh. Checking. Don't get used to it.", 'One sec.'];
const timers = new Map(); let timerNo = 0;
function ding() { if (!ctx) return; try { const o = ctx.createOscillator(), g = ctx.createGain(), at = ctx.currentTime; o.type = 'sine'; o.frequency.setValueAtTime(880, at); o.frequency.setValueAtTime(1175, at + .18); g.gain.setValueAtTime(.0001, at); g.gain.exponentialRampToValueAtTime(.25, at + .02); g.gain.exponentialRampToValueAtTime(.0001, at + .8); o.connect(g).connect(ctx.destination); o.start(at); o.stop(at + .85); } catch {} }
const toolCtx = {
  act: true, get name() { return persona.name; },
  addNote: (fact) => { notes = (notes ? notes + '\n' : '') + fact; localStorage.notes = notes; $('#notes-text').value = notes; },
  defaultPlace: () => /\b(?:live|lives|living|based|staying|am|from|home is|home town is|hometown is) in ([A-Z][\w'’-]+(?: [A-Z][\w'’-]+)?)/.exec(notes)?.[1] || '',
  setTimer: (ms, label, text) => {
    const id = ++timerNo;
    timers.set(id, setTimeout(() => {
      timers.delete(id);
      const fire = () => { if (turn || pending || userTalking || sttJobs) return setTimeout(fire, 700); if (ctx?.state === 'suspended') ctx.resume(); ding(); reply(`[the ${text} timer${label ? ` to ${label}` : ''} just went off. Tell them, your way, in one or two lines]`); };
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
  $('#status').textContent = labels[state];
  orb.target.think = state === 'thinking' || state === 'loading' ? 1 : 0;
}
const refresh = () => show(userTalking ? 'hearing' : turn?.playing ? 'speaking' : turn || sttJobs || pending ? 'thinking' : 'listening');
function log(who, text) { const p = document.createElement('p'); p.textContent = `${who}: ${text}`; $('#log').append(p); while ($('#log').children.length > 40) $('#log').firstChild.remove(); }
function caption(text) {
  $('#bot').className = '';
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
  t.playing = c; caption(c.text);
  if (!t.started) {
    t.started = true;
    if (spokeAt) { const s = (performance.now() - spokeAt) / 1000; $('#speed').textContent = `${s.toFixed(1)} s to reply`; note('first-audio', { seconds: +s.toFixed(2) }); spokeAt = 0; }
  }
  note('say', { text: c.text });
  src.onended = () => { if (turn !== t || t.playing !== c) return; t.said.push(c.text); t.playing = null; playNext(); refresh(); };
  src.start(); refresh();
}
function finishTurn() {
  const text = turn.said.join(' '); if (text) { history.push({ role: 'assistant', content: turn.raw || text }); log(persona.name, text); }
  turn = null; note('turn-done'); refresh(); armNudge();
}
// Stop talking now. Remember only what was actually heard.
function cutOff() {
  const t = turn; if (!t) return false;
  const partial = t.playing ? heardPart(t.playing.text, progress(t.playing)) : '';
  const heard = [...t.said, partial].filter(Boolean).join(' ');
  if (t.playing) { t.playing.src.onended = null; try { t.playing.src.stop(); } catch {} $('#bot').classList.add('cut'); }
  turn = null; tts.postMessage({ type: 'cancel', turn: ++turnNo });
  if (!t.llmDone) engine.interruptGenerate();
  t.entry = { role: 'assistant', content: t.raw || heard || '...' }; history.push(t.entry);
  if (heard) { lastHeard = heard.split(' ').slice(-6).join(' '); log(persona.name, heard + ' (interrupted)'); }
  note('cut-off', { heard });
  if (ctx.state === 'suspended') ctx.resume();
  return !!heard;
}

// ---------- thinking
const speak = (t, text) => { const s = clean(text); if (!/[\p{L}\p{N}]/u.test(s)) return; t.waiting++; tts.postMessage({ type: 'say', turn: t.id, text: s, voice: persona.voice, speed: persona.speed }); };
const newTurn = () => (turn = { id: ++turnNo, queue: [], said: [], playing: null, waiting: 0, llmDone: false, started: false });
let llmBusy = Promise.resolve();
async function reply(content, plain = content) {
  clearTimeout(nudgeTimer); localStorage.lastTalk = Date.now();
  const mine = { role: 'user', content }; history.push(mine);
  if (history.length > 24) history = history.slice(-11);   // trim rarely: an unchanged start is much faster to re-read
  while (history[0]?.role === 'assistant' && history.length > 1) history.shift();
  const t = newTurn(); refresh();
  if (!plain.startsWith('[') && !isHurting(plain)) {       // her toolbox: runs before she thinks, and she says "hang on" when it needs the network
    const r = await useTools(plain, toolCtx, () => { if (turn === t) { speak(t, LOOKING[Math.floor(Math.random() * LOOKING.length)]); refresh(); } }).catch((e) => ({ tool: null, note: '', error: String(e) }));
    if (r.error) note('error', { where: 'tools', message: r.error });
    if (r.note) { mine.content = r.note + ' ' + content; note('tool', { tool: r.tool, note: r.note }); }
    if (turn !== t) { history.splice(history.indexOf(mine), history.length - history.indexOf(mine)); return; }   // they moved on while she was looking: the model never saw this, so take it back
  }
  const before = llmBusy; let release; llmBusy = new Promise((r) => (release = r));
  await before;
  try {
    if (turn !== t) return;
    note('asking');
    const stream = await engine.chat.completions.create({ stream: true, stream_options: { include_usage: true }, ...VOICE_OF_MIND, messages: [{ role: 'system', content: systemPrompt(persona, { notes, visits, length: talk }) }, ...history] });
    let buf = '', first = true, tok = 0; t.raw = ''; const asked = performance.now();
    for await (const part of stream) {
      if (part.usage) { note('usage', { prefilled: part.usage.prompt_tokens, generated: part.usage.completion_tokens, prefill_tps: Math.round(part.usage.extra?.prefill_tokens_per_s || 0), decode_tps: Math.round(part.usage.extra?.decode_tokens_per_s || 0) }); continue; }
      if (!tok++) note('first-token', { ms: Math.round(performance.now() - asked) });
      const d = part.choices[0]?.delta?.content || ''; buf += d; t.raw += d;
      if (turn !== t) continue;
      const open = stripThink(buf); if (open === null) continue; buf = open;             // drain quietly after an interruption
      const [ready, rest] = takeSentences(buf, first); buf = rest;
      for (const s of ready) { if (first) note('first-sentence', { ms: Math.round(performance.now() - asked), tokens: tok }); speak(t, s); first = false; }
    }
    if (turn === t) for (const s of takeSentences(buf + ' ', first, true)[0]) speak(t, s);
    if (turn === t && t.waiting === 0 && t.queue.length === 0 && !t.started) { note('nothing-to-say', { raw: t.raw }); speak(t, FALLBACKS[Math.floor(Math.random() * FALLBACKS.length)]); }
  } catch (e) { console.error(e); note('error', { where: 'brain', message: String(e) }); if (turn === t) $('#you').textContent = 'My brain tripped. Say that again?'; }
  finally { try { const m = await engine.getMessage(); if (m) t.raw = m; } catch {} t.llmDone = true; note('brain-done', { interrupted: turn !== t, chars: (t.raw || '').length }); t.raw = stripThink(t.raw) ?? ''; if (t.entry) t.entry.content = t.raw; release(); if (turn === t) playNext(); refresh(); }
}
async function greet(fresh = false) {
  const last = fresh ? 0 : Number(localStorage.lastTalk || 0);
  greeting = hello(persona, visits, last ? (Date.now() - last) / 36e5 : null, new Date().getHours());
  localStorage.visits = ++visits; localStorage.lastTalk = Date.now();
  $('#you').textContent = $('#speed').textContent = ''; nudged = true; aside = '';
  history = [{ role: 'user', content: `Repeat this word for word, and add nothing: "${greeting}"` }];
  const t = newTurn(); for (const s of takeSentences(greeting + ' ', true, true)[0]) speak(t, s);
  t.raw = greeting; t.llmDone = true; refresh();
  // While the hello plays, the model reads its brief and writes the same hello, so the first real answer is quick.
  const mine = history, before = llmBusy; let release; llmBusy = new Promise((ok) => (release = ok)); await before;
  while (turn === t && t.waiting > 0) await new Promise((ok) => setTimeout(ok, 50));   // let the voice go first
  try { if (history === mine) { const o = await engine.chat.completions.create({ ...brain.extra, temperature: 0, max_tokens: 60, messages: [{ role: 'system', content: systemPrompt(persona, { notes, visits, length: talk }) }, mine[0]] }); t.raw = stripThink(o.choices[0].message.content) ?? ''; const e = mine.find((m) => m.role === 'assistant'); if (e) e.content = t.raw; note('primed', { text: t.raw }); } }
  catch (e) { console.error(e); } finally { release(); }
}
function armNudge() {
  clearTimeout(nudgeTimer); if (nudged || muted) return;
  nudgeTimer = setTimeout(() => { if (!turn && !userTalking && !pending && !sttJobs && !document.hidden && !$('#notes').open && !$('#persona').open) { nudged = true; reply('[silence]'); } }, QUIET_NUDGE);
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
  let interrupted = false;
  if (turn) {
    interrupted = cutOff();
    // Nothing was heard yet, so this is the rest of the same thought. Show them joined, but keep the history as it is so the model's memory stays warm.
    if (!interrupted) { const prev = history.at(-2)?.role === 'user' ? history.at(-2).content.replace(/^\[[^\]]*\] /, '') : ''; if (prev && prev !== '[silence]') $('#you').textContent = `${prev} ${text}`; unheard = true; }
  }
  log('You', text);
  if (/^(?:please )?(?:stop|wait|quiet|be quiet|hold on|shut up|pause|enough)(?: it| please| talking)?[.!]*$/i.test(text)) { note('stopped'); aside = '[they told you to stop talking, and you did] '; spokeAt = 0; return refresh(); }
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
  $('#wake').hidden = true; $('#loading').hidden = false; $('#problem').textContent = ''; show('loading'); orb.target.wake = .35;
  try {
    if (!navigator.gpu || !(await navigator.gpu.requestAdapter())) throw new Error('This needs a recent Google Chrome with graphics acceleration turned on.');
    ctx = new AudioContext(); await ctx.resume();
    gain = ctx.createGain(); analyser = ctx.createAnalyser(); analyser.fftSize = 1024; gain.connect(analyser); analyser.connect(ctx.destination);
    let mic = null;
    try { mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } }); } catch (e) { note('no-mic', { message: String(e) }); }
    let earsOk, voiceOk;
    [stt, earsOk] = worker('stt', 'ears', (d) => { if (d.type === 'text') { note('transcribed', { ms: Math.round(d.ms) }); onTranscript(d.id, d.text); } else { note('error', { where: 'ears', message: d.message }); onTranscript(d.id, ''); } });
    [tts, voiceOk] = worker('tts', 'voice', (d) => {
      if (!turn || d.turn !== turn.id) return; turn.waiting--;
      if (d.type === 'audio') { turn.queue.push(d); note('voiced', { ms: Math.round(d.ms), chars: d.text.length, seconds: +(d.audio.length / d.rate).toFixed(1) }); } else note('error', { where: 'voice', message: d.message });
      playNext(); refresh();
    });
    const brainOk = CreateWebWorkerMLCEngine(new Worker('/js/llm.worker.js', { type: 'module' }), MODEL, {
      initProgressCallback: (r) => bar('brain', r.progress * .95),
      appConfig: { model_list: [{ model: `${location.origin}/models/mlc-ai/${MODEL}`, model_id: MODEL, model_lib: `${location.origin}/models/webllm/${brain.lib}.wasm`, overrides: { context_window_size: 4096, ...brain.overrides } }] },
    }).then(async (e) => { engine = e; await e.chat.completions.create({ messages: [{ role: 'user', content: 'Hi' }], max_tokens: 1, ...brain.extra }); bar('brain', 1); });
    await Promise.all([earsOk, voiceOk, brainOk]);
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
    awake = true; orb.target.wake = 1; $('#intro').hidden = true; $('#talk').hidden = false; $('#type').hidden = false; note('awake'); greet();
  } catch (e) {
    console.error(e); note('error', { where: 'start', message: String(e?.message || e) });
    $('#problem').textContent = `${uiText(persona).failed} ${e?.message || e}`; $('#loading').hidden = true; $('#wake').hidden = false; $('#wake').textContent = 'Reload and try again'; $('#wake').onclick = () => location.reload(); show('asleep'); orb.target.wake = 0;
  }
}

// ---------- controls
show('asleep'); paint();
const personaReady = loadPersona();
$('#wake').onclick = async () => { await personaReady; wake(); };
$('#mic').onclick = async () => {
  muted = !muted; $('#mic').setAttribute('aria-pressed', muted); $('#mic').textContent = muted ? 'Unmute mic' : 'Mute mic';
  if (muted) { await vad.pause(); endSpeech(); userTalking = false; orb.target.mic = 0; clearTimeout(nudgeTimer); if (!sttJobs) carryOn(); } else await vad.start(); refresh();
};
$('#type').onsubmit = (e) => { e.preventDefault(); const v = $('#line').value.trim(); if (!v) return; $('#line').value = ''; spokeAt = performance.now(); pending = (pending + ' ' + v).trim(); $('#you').textContent = pending; clearTimeout(commitTimer); commit(); };
const showTalk = () => { $('#length').textContent = { short: 'Short replies', normal: 'Normal replies', long: 'Long replies' }[talk]; $('#length').setAttribute('aria-pressed', talk !== 'normal'); };
$('#length').onclick = () => { talk = TALKS[(TALKS.indexOf(talk) + 1) % TALKS.length]; localStorage.talk = talk; showTalk(); note('length', { talk }); };
showTalk();
$('#open-notes').onclick = () => { $('#notes-text').value = notes; $('#notes').showModal(); };
$('#save-notes').onclick = () => { notes = $('#notes-text').value.trim(); localStorage.notes = notes; };

// ---------- persona: who she is comes from a card (personas/*.md). The page, the voice and the prompt all follow it.
function applyPersona(card) {
  persona = card; const ui = uiText(card);
  document.title = ui.title; $('#hello').textContent = ui.hello; $('#tagline').textContent = ui.tagline; if (!awake) $('#wake').textContent = ui.wake;
  $('#open-notes').textContent = $('#notes-title').textContent = ui.knows; $('#notes-help').textContent = ui.notesHelp;
  orb.palette(card.colors); document.documentElement.style.setProperty('--accent', card.colors[1]);
  note('persona', { name: card.name, voice: card.voice, file: personaFile });
}
async function loadPersona() {
  const param = new URL(location.href).searchParams.get('persona');   // ?persona=sage picks a file from the folder
  if (param && /^[a-z0-9_-]{1,41}$/i.test(param)) { delete localStorage.personaText; localStorage.personaFile = param; }
  personaFile = localStorage.personaFile || 'alice';
  let text = localStorage.personaText || '';
  if (!text) { try { const r = await fetch(`/personas/${encodeURIComponent(personaFile)}.md`, { cache: 'no-store' }); if (r.ok) text = await r.text(); } catch {} }
  if (!text || !validate(parseCard(text)).ok) { text = aliceCard; personaFile = 'alice'; delete localStorage.personaText; }
  applyPersona(settle(parseCard(text)));
}
// Switch character. If she is awake, the conversation starts over and the new one says hello.
async function usePersona(text, file = personaFile) {
  const card = parseCard(text), v = validate(card); if (!v.ok) throw new Error(v.errors.join(' '));
  localStorage.personaText = text; localStorage.personaFile = personaFile = file;
  applyPersona(settle(card));
  if (awake) {
    cutOff(); clearTimeout(nudgeTimer); clearTimeout(commitTimer); pending = ''; aside = ''; lastHeard = ''; unheard = false; history = [];
    $('#you').textContent = ''; $('#bot').replaceChildren(); caption(''); refresh();
    await greet(true);
  }
  return persona;
}
const pd = { file: $('#persona-file'), text: $('#persona-text'), check: $('#persona-check'), pick: $('#persona-import'), fname: $('#persona-filename') };
const tell = (msg, level) => { pd.check.textContent = msg; pd.check.dataset.level = level; };
function checkCard() {
  const card = parseCard(pd.text.value), v = validate(card);
  if (v.errors.length) tell(v.errors.join(' '), 'error'); else if (v.warnings.length) tell(v.warnings.join(' '), 'warn');
  else tell(`${card.name}, ${card.pronouns}, voice ${VOICES[card.voice].split(',')[0]}, speed ${card.speed}, ${card.raw.length.toLocaleString()} characters. Looks good.`, 'ok');
  $('#persona-apply').disabled = !v.ok; return v;
}
async function listPersonas() {
  let list = []; try { list = (await (await fetch('/api/personas', { cache: 'no-store' })).json()).personas || []; } catch {}
  pd.file.replaceChildren(...list.map((p) => Object.assign(document.createElement('option'), { value: p.file, textContent: `${p.name}  (${p.file}.md)` })));
  if (![...pd.file.options].some((o) => o.value === personaFile)) pd.file.append(Object.assign(document.createElement('option'), { value: personaFile, textContent: personaFile }));
  pd.file.value = personaFile;
}
$('#open-persona').onclick = async () => { await listPersonas(); pd.text.value = localStorage.personaText || persona.raw; pd.fname.value = ''; checkCard(); $('#persona').showModal(); };
pd.file.onchange = async () => { try { const r = await fetch(`/personas/${encodeURIComponent(pd.file.value)}.md`, { cache: 'no-store' }); if (!r.ok) throw new Error(r.status); pd.text.value = await r.text(); checkCard(); } catch { tell('Could not read that file.', 'error'); } };
let checkTimer; pd.text.oninput = () => { clearTimeout(checkTimer); checkTimer = setTimeout(checkCard, 250); };
$('#persona-import-btn').onclick = () => pd.pick.click();
pd.pick.onchange = async () => { const f = pd.pick.files[0]; pd.pick.value = ''; if (!f) return; try { pd.text.value = importCard(new Uint8Array(await f.arrayBuffer()), f.name); checkCard(); pd.text.focus(); } catch (e) { tell(`Could not read that card: ${e.message}`, 'error'); } };
$('#persona-export').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([pd.text.value], { type: 'text/markdown' })); a.download = `${(parseCard(pd.text.value).name || 'persona').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.md`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
$('#persona-save').onclick = async () => {
  const name = pd.fname.value.trim() || (parseCard(pd.text.value).name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-'); if (!name) return tell('Give the file a name first.', 'error'); if (!checkCard().ok) return;
  try { const j = await (await fetch(`/api/persona?q=${encodeURIComponent(name)}`, { method: 'PUT', body: pd.text.value })).json(); if (j.error) throw new Error(j.error); personaFile = name; await listPersonas(); tell(`Saved as personas/${name}.md. Press Apply to use it.`, 'ok'); } catch (e) { tell(`Could not save: ${e.message}`, 'error'); }
};
$('#persona-form').onsubmit = (e) => { if (e.submitter?.value !== 'apply') return; if (!checkCard().ok) return e.preventDefault(); usePersona(pd.text.value, pd.file.value).catch((err) => { note('error', { where: 'persona', message: String(err) }); }); };
