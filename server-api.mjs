// The bot's window to the internet: Wikipedia + DuckDuckGo instant answers, weather (Open-Meteo), news (Google News RSS), currency (Frankfurter). No keys needed.
const UA = 'Mozilla/5.0 (Macintosh) AppleWebKit/537.36 Chrome/131 Safari/537.36';
const get = (url, init = {}) => fetch(url, { ...init, headers: { 'User-Agent': UA, ...init.headers }, signal: AbortSignal.timeout(6000) });
const strip = (h) => h.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/\s+/g, ' ').trim();
// Search engines serve bots junk (Bing keeps one word of the query, DuckDuckGo shows a challenge), so she reads Wikipedia, DuckDuckGo's instant-answer API and Google News instead.
const keywords = (q) => q.toLowerCase().replace(/[?!.,"']/g, ' ')
  .replace(/\bhow (?:tall|high|big) (?:is|are|was)\b/g, 'height').replace(/\bhow old (?:is|are|was)\b/g, 'age').replace(/\bhow far (?:is|are|away is)\b|\bdistance to\b/g, 'distance').replace(/\bhow many\b/g, 'number of').replace(/\bhow much (?:is|does|do|are)\b/g, 'price').replace(/\bwhen (?:was|is|did|does)\b/g, 'date').replace(/\bwho (?:is|was|are) the\b/g, '').replace(/\bwho (?:is|was|are)\b/g, '')
  .replace(/\b(?:what|which|where|why|how|is|are|was|were|the|a|an|do|does|did|can|could|would|should|tell|me|us|please|hey|ok|okay|about|exactly|actually|right now|currently|like|some|any|there|it|its|i|you|know|if|whether|again)\b/g, ' ')
  .replace(/\s+/g, ' ').trim() || q;
const fresh = (q) => /\b(?:today|tonight|yesterday|latest|newest|recent(?:ly)?|now|currently|price|score|won|winner|result|20(?:2[5-9]|3\d)|news|release[ds]?|launch(?:ed)?|stock|election|match|update|happening|died|dies|dead|war|crash)\b/i.test(q);
const sentences = (text) => text.replace(/\s+/g, ' ').trim().split(/(?<=[a-z0-9)\]][.!?])\s+(?=[A-Z"(])/);   // not after initials like "P. V."
// "..., and Narendra Modi, who is the current prime minister..." -> just the part that names the holder
const holder = (x) => /((?:[A-Z][\w.'’-]+,?\s){1,4})(?:who (?:is|was|has been)\s|is\s|as\s)?the (?:current|incumbent)\b[^.]*\.?/.exec(x)?.[0] || x;

async function wiki(q) {
  const k = keywords(q), words = new Set(k.split(' '));
  let hits = [];
  for (const term of [k, q, k.split(' ').slice(1).join(' ')].filter(Boolean)) {
    const s = await (await get(`https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(term)}&format=json&utf8=1&srlimit=3`)).json();
    hits = s?.query?.search || []; if (hits.length) break;
  }
  // Prefer the substantial article over a song or a stub that happens to share the words.
  const score = (h) => (h.wordcount || 1) * (h.title.toLowerCase().replace(/[^a-z0-9 ]/g, '').split(' ').every((w) => words.has(w)) ? 3 : 1) * (/^list of/i.test(h.title) ? .5 : 1);
  const title = hits.sort((x, y) => score(y) - score(x))[0]?.title; if (!title) return null;
  const e = await (await get(`https://en.wikipedia.org/w/api.php?action=query&prop=extracts&exintro&explaintext&titles=${encodeURIComponent(title)}&format=json`)).json();
  const page = Object.values(e?.query?.pages || {})[0]; if (!page?.extract) return null;
  const all = sentences(page.extract), extra = all.slice(1).filter((x) => /\b(?:current|incumbent|as of|present|since 20\d\d)\b/i.test(x)).slice(0, 2).map(holder);
  const rest = all.slice(1, 4).filter((x) => !extra.includes(x));   // the first sentence, then whatever names the current holder, then the rest of the lead
  return { title, url: 'https://en.wikipedia.org/wiki/' + encodeURIComponent(title.replace(/ /g, '_')), snippet: [all[0], ...extra, ...rest].join(' ').trim().slice(0, 600) };
}
async function instant(q) {
  const j = await (await get(`https://api.duckduckgo.com/?q=${encodeURIComponent(keywords(q))}&format=json&no_html=1&skip_disambig=1`)).json();
  if (j?.Answer) return { title: j.Heading || 'Answer', url: j.AbstractURL || '', snippet: String(j.Answer).slice(0, 400) };
  return j?.AbstractText ? { title: j.Heading, url: j.AbstractURL, snippet: j.AbstractText.slice(0, 400) } : null;
}
export async function search(q) {
  const jobs = [wiki(q), instant(q), fresh(q) ? news(keywords(q).replace(/\b(?:today|tonight|yesterday|latest|newest|recent(?:ly)?|now|currently|news)\b/g, ' ').trim()) : Promise.resolve(null)];
  const [w, d, n] = await Promise.allSettled(jobs);
  const results = []; if (w.status === 'fulfilled' && w.value) results.push({ ...w.value, source: 'wikipedia' });
  if (d.status === 'fulfilled' && d.value && !results.some((x) => x.title.toLowerCase() === d.value.title.toLowerCase())) results.push({ ...d.value, source: 'duckduckgo' });
  if (n.status === 'fulfilled' && n.value?.items?.length) for (const it of n.value.items.slice(0, 3)) results.push({ title: it.title, url: '', snippet: '', when: it.when, source: 'news' });
  return { query: q, keywords: keywords(q), results: results.slice(0, 5), errors: [w, d, n].filter((x) => x.status === 'rejected').map((x) => String(x.reason?.message || x.reason)) };
}
const SKY = { 0: 'clear', 1: 'mostly clear', 2: 'partly cloudy', 3: 'overcast', 45: 'foggy', 48: 'foggy', 51: 'light drizzle', 53: 'drizzle', 55: 'heavy drizzle', 61: 'light rain', 63: 'rain', 65: 'heavy rain', 71: 'light snow', 73: 'snow', 75: 'heavy snow', 80: 'rain showers', 81: 'rain showers', 82: 'heavy showers', 95: 'thunderstorm', 96: 'thunderstorm with hail', 99: 'thunderstorm with hail' };
export async function weather(place) {
  const g = await (await get(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(place)}&count=1&language=en`)).json();
  const loc = g?.results?.[0]; if (!loc) return { error: `I couldn't find a place called ${place}` };
  const f = await (await get(`https://api.open-meteo.com/v1/forecast?latitude=${loc.latitude}&longitude=${loc.longitude}&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=2`)).json();
  const c = f.current, d = f.daily;
  return { place: [loc.name, loc.admin1, loc.country].filter(Boolean).join(', '), now: { tempC: Math.round(c.temperature_2m), feelsC: Math.round(c.apparent_temperature), sky: SKY[c.weather_code] || 'unsettled', humidity: c.relative_humidity_2m, windKmh: Math.round(c.wind_speed_10m) },
    today: { highC: Math.round(d.temperature_2m_max[0]), lowC: Math.round(d.temperature_2m_min[0]), rainChance: d.precipitation_probability_max[0] }, tomorrow: { highC: Math.round(d.temperature_2m_max[1]), lowC: Math.round(d.temperature_2m_min[1]), rainChance: d.precipitation_probability_max[1], }, localTime: c.time };
}
export async function news(topic) {
  const url = topic ? `https://news.google.com/rss/search?q=${encodeURIComponent(topic)}&hl=en-IN&gl=IN&ceid=IN:en` : 'https://news.google.com/rss?hl=en-IN&gl=IN&ceid=IN:en';
  const xml = await (await get(url)).text(), items = [];
  const re = /<item>[\s\S]*?<title>([\s\S]*?)<\/title>[\s\S]*?<pubDate>([\s\S]*?)<\/pubDate>[\s\S]*?<\/item>/g;
  let m; while ((m = re.exec(xml)) && items.length < 6) {
    const ago = (Date.now() - new Date(m[2]).getTime()) / 36e5;
    items.push({ title: strip(m[1].replace(/<!\[CDATA\[|\]\]>/g, '')), when: ago < 1 ? 'just now' : ago < 24 ? `${Math.round(ago)}h ago` : `${Math.round(ago / 24)}d ago` });
  }
  return { topic, items };
}
export async function convert(q) {
  const [amount, from, to] = q.split(/\s+/); if (!(+amount > 0) || !/^[A-Z]{3}$/.test(from) || !/^[A-Z]{3}$/.test(to)) throw new Error('expected "amount FROM TO"');
  const j = await (await get(`https://api.frankfurter.dev/v1/latest?amount=${+amount}&from=${from}&to=${to}`)).json();
  const result = j?.rates?.[to]; if (result === undefined) throw new Error(j?.message || `no rate for ${from} to ${to}`);
  return { amount: +amount, from, to, result, date: j.date };
}
export async function open(url) {
  if (!/^https?:\/\/[^\s]+$/i.test(url)) throw new Error('only http(s) links can be opened');
  const { spawn } = await import('node:child_process');
  const cmd = process.platform === 'darwin' ? ['open', [url]] : process.platform === 'win32' ? ['rundll32', ['url.dll,FileProtocolHandler', new URL(url).href]] : ['xdg-open', [url]];
  await new Promise((ok, no) => { const c = spawn(cmd[0], cmd[1], { stdio: 'ignore', detached: true }); c.on('error', no); c.on('exit', (code) => (code ? no(new Error(`exit ${code}`)) : ok())); c.unref(); });
  return { opened: url };
}
// ---------- persona cards on disk: ./personas/*.md
import { readdir, readFile, writeFile, unlink } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const PERSONAS = join(dirname(fileURLToPath(import.meta.url)), 'personas');
const FILE_OK = /^[a-z0-9][a-z0-9_-]{0,40}$/i;
export async function personas() {
  const files = (await readdir(PERSONAS)).filter((f) => f.endsWith('.md') && FILE_OK.test(f.slice(0, -3))).sort(), out = [];
  for (const f of files) { const t = await readFile(join(PERSONAS, f), 'utf8'); out.push({ file: f.slice(0, -3), name: /^name\s*:\s*(.+)$/m.exec(t)?.[1]?.trim().replace(/^["']|["']$/g, '') || f.slice(0, -3), chars: t.length }); }
  return { personas: out };
}
export async function savePersona(file, text) {
  if (!FILE_OK.test(file)) throw new Error('File names: letters, digits, dashes or underscores, up to 40 characters');
  if (!text?.trim() || text.length > 20000) throw new Error('The card is empty or too long to save');
  await writeFile(join(PERSONAS, `${file}.md`), text.replace(/\r\n?/g, '\n'), 'utf8'); return { saved: file };
}
export async function deletePersona(file) {
  if (!FILE_OK.test(file) || file === 'alice') throw new Error('Cannot delete that card');
  await unlink(join(PERSONAS, `${file}.md`)); return { deleted: file };
}
export async function api(pathname, params, req = {}) {
  const q = (params.get('q') || '').trim().slice(0, 300);
  if (pathname === '/api/personas') return { status: 200, body: await personas() };
  if (pathname === '/api/persona' && req.method === 'PUT') return { status: 200, body: await savePersona(q, req.body) };
  if (pathname === '/api/persona' && req.method === 'DELETE') return { status: 200, body: await deletePersona(q) };
  if (!q && pathname !== '/api/news') return { status: 400, body: { error: 'q is required' } };
  if (pathname === '/api/search') return { status: 200, body: await search(q) };
  if (pathname === '/api/weather') return { status: 200, body: await weather(q) };
  if (pathname === '/api/news') return { status: 200, body: await news(q) };
  if (pathname === '/api/convert') return { status: 200, body: await convert(q) };
  if (pathname === '/api/open') return { status: 200, body: await open(q) };
  return { status: 404, body: { error: 'unknown api' } };
}
