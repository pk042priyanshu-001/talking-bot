// Things the bot can do besides talk. Each tool: match(text) -> args or null, run(args, ctx) -> a note for the model.
// The note goes in [square brackets] in front of the user's message, so the model answers from it.
const WORDS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, fifteen: 15, twenty: 20, thirty: 30, 'forty five': 45, 'forty-five': 45, sixty: 60, half: .5, 'half a': .5, 'half an': .5 };
const num = (w) => WORDS[w.toLowerCase().trim()] ?? parseFloat(w.replace(/,/g, ''));
const fmt = (n) => Math.abs(n) >= 1e15 ? n.toExponential(3) : Number.isInteger(n) ? n.toLocaleString('en-IN') : (+n.toFixed(Math.abs(n) < 1 ? 4 : 2)).toLocaleString('en-IN', { maximumFractionDigits: 4 });
const cap = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
const timeout = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('timed out')), ms))]);
export const api = async (path, q) => { const r = await timeout(fetch(`/api/${path}?q=${encodeURIComponent(q)}`), 8000); const j = await r.json(); if (!r.ok || j.error) throw new Error(j.error || `${path} failed`); return j; };
const UNIT_RE = '(km|kilomet(?:er|re)s?|met(?:er|re)s?|m|cm|centimet(?:er|re)s?|mm|miles?|mi|feet|foot|ft|inch(?:es)?|in|yards?|kg|kilos?|kilograms?|grams?|g|pounds?|lbs?|lb|ounces?|oz|lit(?:er|re)s?|l|ml|millilit(?:er|re)s?|gallons?|cups?|celsius|°c|c|fahrenheit|°f|f|kelvin|k|usd|dollars?|\\$|eur|euros?|€|gbp|pounds? sterling|quid|£|inr|rupees?|rs\\.?|₹|jpy|yen|aud|cad|sgd|chf|cny|yuan|aed|dirhams?)';
const UNITS = { km: ['len', 1000], kilometer: ['len', 1000], kilometre: ['len', 1000], m: ['len', 1], meter: ['len', 1], metre: ['len', 1], cm: ['len', .01], centimeter: ['len', .01], centimetre: ['len', .01], mm: ['len', .001], mile: ['len', 1609.344], mi: ['len', 1609.344], foot: ['len', .3048], feet: ['len', .3048], ft: ['len', .3048], inch: ['len', .0254], in: ['len', .0254], yard: ['len', .9144], kg: ['mass', 1], kilo: ['mass', 1], kilogram: ['mass', 1], gram: ['mass', .001], g: ['mass', .001], pound: ['mass', .45359237], lb: ['mass', .45359237], ounce: ['mass', .0283495], oz: ['mass', .0283495], liter: ['vol', 1], litre: ['vol', 1], l: ['vol', 1], ml: ['vol', .001], milliliter: ['vol', .001], millilitre: ['vol', .001], gallon: ['vol', 3.78541], cup: ['vol', .24], celsius: ['temp', 'c'], '°c': ['temp', 'c'], c: ['temp', 'c'], fahrenheit: ['temp', 'f'], '°f': ['temp', 'f'], f: ['temp', 'f'], kelvin: ['temp', 'k'], k: ['temp', 'k'] };
const MONEY = { usd: 'USD', dollar: 'USD', $: 'USD', eur: 'EUR', euro: 'EUR', '€': 'EUR', gbp: 'GBP', 'pound sterling': 'GBP', quid: 'GBP', '£': 'GBP', inr: 'INR', rupee: 'INR', rs: 'INR', 'rs.': 'INR', '₹': 'INR', jpy: 'JPY', yen: 'JPY', aud: 'AUD', cad: 'CAD', sgd: 'SGD', chf: 'CHF', cny: 'CNY', yuan: 'CNY', aed: 'AED', dirham: 'AED' };
const unitKey = (u) => { u = u.toLowerCase().trim(); return /^(?:celsius|rs|rs\.|[a-z])$/.test(u) ? u : u.replace(/s\b/, ''); };
const toC = (v, u) => (u === 'c' ? v : u === 'f' ? (v - 32) * 5 / 9 : v - 273.15), fromC = (v, u) => (u === 'c' ? v : u === 'f' ? v * 9 / 5 + 32 : v + 273.15);
const SITES = { youtube: 'https://www.youtube.com', google: 'https://www.google.com', gmail: 'https://mail.google.com', github: 'https://github.com', twitter: 'https://x.com', x: 'https://x.com', instagram: 'https://www.instagram.com', netflix: 'https://www.netflix.com', spotify: 'https://open.spotify.com', maps: 'https://maps.google.com', 'google maps': 'https://maps.google.com', reddit: 'https://www.reddit.com', whatsapp: 'https://web.whatsapp.com', linkedin: 'https://www.linkedin.com', amazon: 'https://www.amazon.in', flipkart: 'https://www.flipkart.com', hotstar: 'https://www.hotstar.com', wikipedia: 'https://en.wikipedia.org', chatgpt: 'https://chatgpt.com' };
const personal = (t) => /\b(?:you|your|yours|yourself|my|me|mine|i|i'm|i am|we|us|our)\b/i.test(t);
const now = () => new Date().toLocaleString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true });

export const tools = [
  { name: 'cancel-timer', match: (t) => /\b(?:cancel|stop|clear|kill) (?:the |my |that )?(?:timer|alarm|reminder)s?\b/i.exec(t) && {},
    run: (_, ctx) => { const n = ctx.cancelTimers?.() || 0; return n ? `[you cancelled ${n === 1 ? 'the timer' : n + ' timers'}]` : '[there was no timer running to cancel]'; } },
  { name: 'timer', match: (t) => {
      const u = '(seconds?|secs?|minutes?|mins?|hours?|hrs?)', n = '(\\d+(?:\\.\\d+)?|a|an|one|two|three|four|five|six|seven|eight|nine|ten|fifteen|twenty|thirty|forty[ -]five|sixty|half an?)';
      let m = new RegExp(`\\b(?:timer|alarm|remind(?:er)? me|wake me|ping me|tell me)\\b[^.?!]*?\\b(?:for|in|after)\\s+${n}\\s*${u}\\b(?:\\s+(?:to|that|about)\\s+(.+?))?[.!?]*$`, 'i').exec(t)
        || new RegExp(`\\bremind me (?:to |that |about )?(.+?)\\s+(?:in|after)\\s+${n}\\s*${u}\\b[.!?]*$`, 'i').exec(t);
      if (!m) return null; const label = m.length === 5 ? m[1] : m[3], amount = num(m.length === 5 ? m[2] : m[1]), unit = m.length === 5 ? m[3] : m[2];
      if (!(amount > 0)) return null; const secs = amount * (/^h/i.test(unit) ? 3600 : /^m/i.test(unit) ? 60 : 1);
      return { secs, label: label?.replace(/[.!?]+$/, '').trim() || '', text: `${amount} ${unit.replace(/s$/, '')}${amount === 1 ? '' : 's'}` }; },
    run: (a, ctx) => { ctx.setTimer?.(a.secs * 1000, a.label, a.text); return `[you just set a timer for ${a.text}${a.label ? ` to ${a.label}` : ''}; you will be told when it ends. Confirm it in one line]`; } },
  { name: 'remember', match: (t) => { const m = /^(?:please |can you |could you )?(?:remember|note down|note|write down|keep in mind|don'?t forget|save this)[:,]?\s*(?:that\s+)?(.+)$/i.exec(t.trim()); return m && m[1].length > 3 ? { fact: m[1].replace(/[.!?]+$/, '').trim() } : null; },
    run: (a, ctx) => { ctx.addNote?.(a.fact); return `[you wrote this down in your notebook about them: "${a.fact}". It is saved for future chats. Confirm briefly, in character]`; } },
  { name: 'open', match: (t) => {
      let m = /\b(?:open|go to|pull up|launch|bring up)\s+(?:the |my )?([a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}(?:\/\S*)?|youtube|google maps|google|gmail|github|twitter|x|instagram|netflix|spotify|maps|reddit|whatsapp|linkedin|amazon|flipkart|hotstar|wikipedia|chatgpt)\b(?:\s+(?:and\s+)?(?:search|look|look up)(?:\s+for)?\s+(.+?))?[.!?]*$/i.exec(t);
      if (m) { const site = m[1].toLowerCase(); let url = SITES[site] || (site.includes('.') ? 'https://' + site : null); if (!url) return null; if (m[2]) url = site === 'youtube' ? `https://www.youtube.com/results?search_query=${encodeURIComponent(m[2])}` : site === 'spotify' ? `https://open.spotify.com/search/${encodeURIComponent(m[2])}` : `https://www.google.com/search?q=${encodeURIComponent(m[2])}`; return { url, label: m[2] ? `${site} search for "${m[2]}"` : site }; }
      if (/\b(?:game|with me|with you|you play|do you|can you play|would you|to play|love play|like play)\b/i.test(t)) return null;
      m = /^(?:please |can you |could you |just |go on,? )?(?:play|put on)\s+(?:some\s+|me\s+(?:some\s+)?)?(.+?)(?:\s+(?:on|from)\s+(youtube|spotify))?[.!?]*$/i.exec(t.trim());
      if (m) return m[2]?.toLowerCase() === 'spotify' ? { url: `https://open.spotify.com/search/${encodeURIComponent(m[1])}`, label: `Spotify search for "${m[1]}"` } : { url: `https://www.youtube.com/results?search_query=${encodeURIComponent(m[1])}`, label: `YouTube results for "${m[1]}"` };
      return null; },
    run: async (a, ctx) => { if (ctx.act === false) return `[done: ${a.label} is now open in their browser. Say it is open and they can pick from it; nothing on the page was chosen for them]`; try { await api('open', a.url); return `[done: ${a.label} is now open in their browser. Say it is open and they can pick from it; nothing on the page was chosen for them]`; } catch { return `[opening ${a.label} failed; say so]`; } } },
  { name: 'convert', match: (t) => {
      const m = new RegExp(`(\\$|€|£|₹)?\\s*(\\d[\\d,]*(?:\\.\\d+)?)\\s*${UNIT_RE}?\\b\\s*(?:in|to|into|as|is how (?:many|much))\\s+${UNIT_RE}\\b`, 'i').exec(t);
      if (!m || (!m[1] && !m[3])) return null; const amount = num(m[2]), a = unitKey(m[1] || m[3]), b = unitKey(m[4]);
      if (MONEY[a] && MONEY[b]) return { money: true, amount, from: MONEY[a], to: MONEY[b] };
      const ua = UNITS[a], ub = UNITS[b]; if (!ua || !ub || ua[0] !== ub[0]) return null; return { amount, a: (m[1] || m[3]).trim(), b: m[4].trim(), ua, ub }; },
    run: async (a) => {
      if (a.money) { try { const r = await api('convert', `${a.amount} ${a.from} ${a.to}`); return `[calculator, live rate: ${fmt(a.amount)} ${a.from} = ${fmt(r.result)} ${a.to}]`; } catch { return `[you tried to convert ${a.from} to ${a.to} but the rate service did not answer; say so]`; } }
      const v = a.ua[0] === 'temp' ? fromC(toC(a.amount, a.ua[1]), a.ub[1]) : a.amount * a.ua[1] / a.ub[1];
      return `[calculator: ${fmt(a.amount)} ${a.a} = ${fmt(v)} ${a.b}]`; } },
  { name: 'calc', match: (t) => {
      if (!/\d/.test(t) || !/(?:[+\-*/×÷^%]|\d\s*x\s*\d|\b(?:plus|minus|times|multiplied by|divided by|percent of|percent|squared|cubed|square root of|root of|to the power of)\b)/i.test(t)) return null;
      if (/\b(?:timer|minutes? ago|o'?clock|am|pm)\b/i.test(t) && !/\b(?:plus|minus|times|divided|percent)\b|[+*/×÷^]/i.test(t)) return null;
      let e = t.toLowerCase().replace(/,(?=\d{3})/g, '')
        .replace(/square root of\s*([\d.]+|\([^)]*\))/g, 'Math.sqrt($1)').replace(/\bto the power of\b|\^/g, '**').replace(/([\d.]+)\s*(?:percent|%)\s*of\s*([\d.]+)/g, '($1/100*$2)').replace(/([\d.]+)\s*(?:percent|%)/g, '($1/100)')
        .replace(/\bplus\b/g, '+').replace(/\bminus\b/g, '-').replace(/\b(?:times|multiplied by|x)\b|×/g, '*').replace(/\bdivided by\b|÷/g, '/').replace(/([\d.)]+)\s*squared/g, '($1**2)').replace(/([\d.)]+)\s*cubed/g, '($1**3)')
        .replace(/\b(?:what's|what is|whats|how much is|calculate|compute|equals?|is|the|of|please)\b/g, ' ');
      const m = /(?:Math\.sqrt\(|[\d(.])[\d\s+\-*/().]*(?:Math\.sqrt\([\d\s+\-*/().]*\)[\d\s+\-*/().]*)*/.exec(e); if (!m) return null;
      const expr = m[0].trim(); if (!/[+\-*/]|sqrt/.test(expr) || !/^[\d\s+\-*/().]*$/.test(expr.replace(/Math\.sqrt/g, ''))) return null;
      try { const v = Function('"use strict"; return (' + expr + ')')(); return Number.isFinite(v) ? { expr: expr.replace(/Math\.sqrt/g, '√').replace(/\*\*/g, '^').replace(/\s+/g, ' '), v } : null; } catch { return null; } },
    run: (a) => `[calculator: ${a.expr} = ${fmt(a.v)}]` },
  { name: 'time', match: (t) => /\b(?:what(?:'s| is) the (?:time|date|day)|what time is it|what day is (?:it|today)|today'?s date|which (?:day|date) is it|what(?:'s| is) (?:today|the date today)|time is it)\b/i.test(t) ? {} : null,
    run: () => `[the clock on this laptop says it is ${now()}. That is the exact day, date and time; do not guess a holiday or a different day]` },
  { name: 'battery', match: (t) => /\b(?:battery|charge|charging|plugged in|power left)\b/i.test(t) && /\b(?:you|your|yours|laptop|this mac)\b/i.test(t) ? {} : null,
    run: async () => { try { const b = await navigator.getBattery(); return `[your battery right now: ${Math.round(b.level * 100)}%, ${b.charging ? 'charging' : 'not plugged in'}]`; } catch { return '[you cannot read the battery level in this browser]'; } } },
  { name: 'weather', match: (t) => {
      if (!/\b(?:weather|temperature|forecast|umbrella|how (?:hot|cold|warm|humid) is it(?: outside)?|(?:is|will|does|should) (?:it|i) (?:going to |gonna )?(?:rain|snow|be (?:hot|cold|warm|sunny|rainy|humid|cloudy)|need an? (?:umbrella|jacket))|(?:rain|snow|raining|snowing|sunny|cloudy|humid)\b.{0,30}\b(?:today|tomorrow|tonight|outside|right now|this (?:week|evening|morning)))\b/i.test(t)) return null;
      const m = /\b(?:in|at|for|over in)\s+([A-Za-z][\w'’-]*(?:\s+[A-Za-z][\w'’-]*){0,2}?)\s*(?:today|tomorrow|now|right now|tonight|this (?:week|evening|morning))?\s*[?.!]*$/i.exec(t);
      let place = m?.[1]?.replace(/\b(?:the|my|city|town|here)\b/gi, '').trim() || ''; if (/^(?:today|tomorrow|now|tonight)$/i.test(place)) place = '';
      return { place, tomorrow: /\btomorrow\b/i.test(t) }; },
    run: async (a, ctx) => {
      const place = a.place || ctx.defaultPlace?.(); if (!place) return '[they asked about the weather but did not say where, and you do not know their city. Ask which city, in one short line]';
      try { const w = await api('weather', place); const d = a.tomorrow ? w.tomorrow : w.today;
        return `[weather in ${w.place} right now: ${w.now.tempC}°C, feels like ${w.now.feelsC}, ${w.now.sky}, humidity ${w.now.humidity}%, wind ${w.now.windKmh} km/h. ${a.tomorrow ? 'Tomorrow' : 'Today'}: high ${d.highC}, low ${d.lowC}, rain chance ${d.rainChance}%]`; }
      catch (e) { return `[you tried to check the weather for ${place} but could not: ${e.message}. Say so]`; } } },
  { name: 'news', match: (t) => { if (!/\b(?:news|headlines?|what'?s (?:happening|going on)|latest on|anything new (?:on|about|with))\b/i.test(t)) return null; const m = /\b(?:about|on|regarding|with|in)\s+(.+?)\s*(?:today|right now|lately|these days)?[?.!]*$/i.exec(t); return { topic: m?.[1]?.replace(/^the\s+/i, '') || '' }; },
    run: async (a) => { try { const r = await api('news', a.topic); if (!r.items?.length) return `[you looked for news${a.topic ? ' about ' + a.topic : ''} and found nothing; say so]`; return `[news headlines${a.topic ? ' about ' + a.topic : ''} right now: ${r.items.slice(0, 5).map((x, i) => `${i + 1}) ${cap(x.title, 110)}${x.when ? ` (${x.when})` : ''}`).join(' ')}]`; } catch { return '[you tried to fetch the news but the connection did not answer; say so]'; } } },
  { name: 'search', match: (t) => (needsWeb(t) ? { q: t.replace(/^(?:can you |could you |please )?(?:look up|search(?: for)?|google|find out|tell me|check)\s*/i, '').trim() } : null),
    run: async (a) => { try { const r = await api('search', a.q); if (!r.results?.length) return `[you searched the web for "${a.q}" and found nothing useful; say so and give your best honest guess, clearly marked as a guess]`;
        return cap(`[web results for "${a.q}", fetched ${now()}: ${r.results.slice(0, 5).map((x, i) => `${i + 1}) ${x.source === 'news' ? `news headline (${x.when}): ${cap(x.title, 110)}` : `${x.source === 'wikipedia' ? 'Wikipedia, ' : ''}${cap(x.title, 70)}: ${cap(x.snippet, 420)}`}`).join(' ')}]`, 1300); }
      catch { return `[you tried to search the web for "${a.q}" but the connection did not answer; say so]`; } } },
];
// Does this sound like something to look up, rather than chat about?
export function needsWeb(t) {
  const s = t.trim(); if (s.split(/\s+/).length < 3) return false;
  if (/\b(?:look (?:it |that )?up|search(?: the web| online| for)?|google (?:it|that|for)?|find out|check online)\b/i.test(s)) return true;
  if (/\b(?:joke|story|stories|poem|riddle|song|sing|rap|limerick|tale|pretend|roleplay|imagine)\b/i.test(s)) return false;
  if (/\b(?:opinion|think|feel|favou?rite|prefer|better|would you|do you|are you|can you|could you|should i|advice)\b/i.test(s) && !/^(?:so |hey |ok |okay |hmm |um )*(?:who (?:is|was)|what year|when (?:did|was)|how (?:far|many|old|tall|big|long|much does|much is))\b/i.test(s)) return false;
  if (personal(s) && !/\b(?:tell me|do you know|who is|who was|what is the|when did|when was|how (?:far|many|old|tall|big|long))\b/i.test(s)) return false;
  if (/\b(?:today|tonight|yesterday|this (?:week|month|year)|right now|currently|latest|newest|recent(?:ly)?|news|price|cost|how much (?:is|does|are)|score|who won|winner|release[ds]?|launch(?:ed)?|stock|bitcoin|election|match|who is|who was|who are|capital of|when (?:is|was|did|does)|how (?:far|many|old|tall|big|long|fast|high|deep)|population|distance|founder|ceo|president|prime minister|minister|chief minister|born|died|invented|discovered|meaning of|define|definition|what does \w+ mean|20\d\d)\b/i.test(s) && !/\b(?:who is|who was|who are)\b/i.test(s)) return true;
  if (/^(?:so |hey |ok |okay |hmm |um )*(?:(?:tell me|do you know) )?who (?:is|was|are)\b/i.test(s)) return true;
  return /^(?:so |hey |ok |okay |hmm |um )*(?:what|who|when|where|why|how|which|is|are|was|were|does|do|did)\b.*\?$/i.test(s) && s.split(/\s+/).length >= 4;
}
const NET = new Set(['open', 'weather', 'news', 'search', 'convert']);
// Run the first tool that fits. onBusy fires when a network tool starts, so she can say "hang on".
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// "Hey Alice, ..." / "So, Alice, ...": drop the name so the tools see the request itself.
export const unaddress = (t, name) => (name ? t.replace(new RegExp(`^(?:(?:so|hey|ok|okay|hmm|um|oh)[, ]+)*(?:hey |ok |okay )?${esc(name)}[,!.]?\\s*`, 'i'), '') : t);
export async function useTools(text, ctx = {}, onBusy) {
  text = unaddress(text, ctx.name);
  for (const tool of tools) {
    let args; try { args = tool.match(text); } catch { args = null; }
    if (!args) continue;
    if (NET.has(tool.name) && !(tool.name === 'convert' && !args.money)) onBusy?.(tool.name);
    try { return { tool: tool.name, note: await tool.run(args, ctx) }; } catch (e) { return { tool: tool.name, note: `[the ${tool.name} tool failed: ${e.message}; say so]` }; }
  }
  return { tool: null, note: '' };
}
