// Small text helpers, kept separate so they can be tested on their own.
export const clean = (s) => s.replace(/\*\*/g, '').replace(/\*[^*]{1,60}\*/g, ' ').replace(/\[[^\]]*\]|\([^)]*\)/g, ' ').replace(/[*_#`~>]/g, '').replace(/\p{Extended_Pictographic}/gu, '').replace(/\s+/g, ' ').trim().replace(/^["“]|["”]$/g, '').trim();
// Pull finished sentences out of the stream. The first piece may end at a comma so the voice starts sooner.
export function takeSentences(buf, first, flush = false) {
  const out = [];
  for (;;) {
    const re = /[.!?…]+["'”’)]*\s/g; let cut = 0, m;
    while ((m = re.exec(buf))) {
      if (/\b(?:Mr|Mrs|Ms|Dr|St|vs|e\.g|i\.e)\.\s$/.test(buf.slice(0, re.lastIndex))) continue;
      if (re.lastIndex >= 12 && !(first && out.length === 0) || out.length === 0 && first) { cut = re.lastIndex; break; }
    }
    if (!cut && first && out.length === 0) { const c = /^.{9,}?[,;:—]\s/.exec(buf); if (c) cut = c[0].length; }
    if (!cut) break;
    out.push(buf.slice(0, cut).trim()); buf = buf.slice(cut);
  }
  if (flush && buf.trim()) { out.push(buf.trim()); buf = ''; }
  return [out, buf];
}
export const isNoise = (s) => !/[a-z0-9]/i.test(s.replace(/\[[^\]]*\]|\([^)]*\)|\*[^*]*\*/g, ''));
export const isBackchannel = (s) => /^(?:(?:[bmn]?uh[\s-]?huh|a+h?[\s-]?ha+h?|mm+[\s-]?hmm*|hm+|mm+|yeah|yep|yes|ok|okay|right|sure|wow|cool|nice|ah+|oh|haan|haha+|i see|got it)[\s,.!]*){1,3}$/i.test(s.trim());
export const looksUnfinished = (s) => /(?:\b(?:and|but|or|so|because|the|a|an|to|of|with|if|when|my|is|um+|uh+|like)|,|\.\.\.|…|-)[.\s]*$/i.test(s.trim());
export const heardPart = (text, frac) => { const w = text.split(' '); return w.slice(0, Math.round(w.length * Math.max(0, Math.min(1, frac)))).join(' '); };
// A single stray word while the bot is talking is nearly always a mumbled "uh-huh", unless it is one of these.
export const isBlip = (s, name = '') => { const w = s.toLowerCase().match(/[\p{L}']+/gu) || []; return w.length === 1 && w[0].length < 8 && w[0] !== name.toLowerCase() && !/^(?:stop|wait|no|nope|what|why|how|who|where|when|which|hey|hello|hi|pause|enough|quiet|really|help|sorry|thanks|bye|continue|next|louder|slower|faster)$/.test(w[0]) && !s.includes('?'); };
// Some models start with a hidden-thoughts block; drop it. Returns null while the block is still open.
export const stripThink = (s) => { if (/^\s*<think>/.test(s) && !/<\/think>/.test(s)) return null; return s.replace(/^\s*<think>[\s\S]*?<\/think>\s*/, ''); };
// Does this sound like they are hurting? Used to remind her to drop the act.
export const isHurting = (s) => /\b(?:bad|awful|terrible|worst|rough|horrible|hard) (?:day|week|night|time)\b|\b(?:shouted|yelled|screamed) at me\b|\b(?:lonely|depressed|hopeless|worthless|heartbroken|miserable|crying|cried)\b|\b(?:i'?m|i am|i feel|i felt|i'?ve been|i was|i get|i got|feeling|been) (?:so |really |very |a bit |kind of |pretty |just )?(?:alone|anxious|scared|terrified|exhausted|hurt)\b|\bfeel like (?:quitting|giving up|crying)\b|\b(?:broke up|dumped me|passed away|died|funeral|lost my (?:job|mom|dad|mother|father|dog|cat|friend))\b|\bnobody (?:cares|likes|came|showed)\b|\bi (?:failed|got fired|got rejected|hate myself|can't do this|messed up)\b/i.test(s);
// Did they mention another assistant? She gets jealous.
export const isRival = (s) => /\b(?:siri|alexa|cortana|bixby|copilot|chat ?gpt|gpt|openai|gemini|claude|grok|perplexity|google assistant|ok google|hey google|other (?:ai|assistant|bot|chatbot)|another (?:ai|assistant|bot|chatbot)|new (?:ai|assistant))\b/i.test(s);
// Are they leaving? She pretends not to mind.
export const isLeaving = (s) => /\b(?:bye|goodbye|good night|goodnight|gotta go|have to go|need to go|got to go|i'?m off|see you|talk later|going to (?:sleep|bed)|leaving now|that'?s all for (?:now|today))\b/i.test(s);

// The voice reads letters, not digits: turn numbers, money, times and units into words. The captions keep the digits.
const ONES = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' '), TENS = '  twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
export function inWords(n) {
  if (n < 20) return ONES[n]; if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? '-' + ONES[n % 10] : '');
  if (n < 1000) return `${ONES[Math.floor(n / 100)]} hundred${n % 100 ? ' and ' + inWords(n % 100) : ''}`;
  for (const [v, w] of [[1e12, 'trillion'], [1e9, 'billion'], [1e6, 'million'], [1e3, 'thousand']]) if (n >= v) { const r = n % v; return `${inWords(Math.floor(n / v))} ${w}${r ? (r < 100 ? ' and ' : ' ') + inWords(r) : ''}`; }
  return String(n);
}
const ORD = { one: 'first', two: 'second', three: 'third', five: 'fifth', eight: 'eighth', nine: 'ninth', twelve: 'twelfth' };
const ordinal = (n) => inWords(n).replace(/[a-z]+$/, (w) => ORD[w] || (w.endsWith('y') ? w.slice(0, -1) + 'ieth' : w + 'th'));
const digits = (s) => [...s].map((d) => ONES[d]).join(' ');
const year = (n) => (n >= 2000 && n < 2010 ? inWords(n) : n % 100 === 0 ? (n % 1000 === 0 ? inWords(n) : `${inWords(n / 100)} hundred`) : `${inWords(Math.floor(n / 100))} ${n % 100 < 10 ? 'oh ' : ''}${inWords(n % 100)}`);
const number = (s) => { const [a, b] = s.replace(/,/g, '').split('.'); return (a.length > 15 || (a.length > 1 && a[0] === '0') ? digits(a) : inWords(+a)) + (b ? ' point ' + digits(b) : ''); };
const NUM = '\\d+(?:,\\d{2,3})*(?:\\.\\d+)?', MONEY = { '₹': ['rupee', 'paise'], '$': ['dollar', 'cents'], '€': ['euro', 'cents'], '£': ['pound', 'pence'] };
const UNITS = { km: 'kilometre', m: 'metre', cm: 'centimetre', mm: 'millimetre', kg: 'kilogram', g: 'gram', mg: 'milligram', mi: 'mile', ft: 'foot', lb: 'pound', lbs: 'pound', l: 'litre', ml: 'millilitre', mph: 'mile per hour', hrs: 'hour', hr: 'hour', min: 'minute', mins: 'minute', sec: 'second', gb: 'gigabyte', mb: 'megabyte', 'km/h': 'kilometre per hour', kmph: 'kilometre per hour' };
const plural = (n, w) => (n === '1' ? w : w === 'foot' ? 'feet' : w.replace(/^(\w+?)( per .*)?$/, (_, a, b = '') => a + 's' + b));
export const spoken = (text) => text
  .replace(/\bMr\./g, 'Mister').replace(/\bMrs\./g, 'Missus').replace(/\bDr\./g, 'Doctor').replace(/\bvs\.?(?=\s)/g, 'versus').replace(/\be\.g\.,?/g, 'for example,').replace(/\bi\.e\.,?/g, 'that is,').replace(/\s&\s/g, ' and ')
  .replace(new RegExp(`([₹$€£])\\s?(${NUM})(\\s(?:thousand|lakh|crore|million|billion|trillion))?`, 'g'), (_, c, n, big) => { const [one, small] = MONEY[c]; if (big) return `${number(n)}${big} ${one}s`; const [a, b] = n.replace(/,/g, '').split('.'); return `${number(a)} ${one}${a === '1' ? '' : 's'}${b && +b ? ` and ${inWords(+b.padEnd(2, '0').slice(0, 2))} ${small}` : ''}`; })
  .replace(/\b([01]?\d|2[0-3]):([0-5]\d)(?:\s?([ap])\.?m\b(?:\.(?=\s+[a-z]))?)?/gi, (_, h, m, ap) => `${inWords(+h)}${m === '00' ? (ap ? '' : " o'clock") : ` ${m[0] === '0' ? 'oh ' : ''}${inWords(+m)}`}${ap ? ` ${ap.toUpperCase()} M` : ''}`)
  .replace(/\b(\d{1,2})\s?([ap])\.?m\b(?:\.(?=\s+[a-z]))?/gi, (_, h, ap) => `${inWords(+h)} ${ap.toUpperCase()} M`)
  .replace(/(-)?(\d+(?:\.\d+)?)\s?°\s?([CF])?\b/g, (_, neg, n, u) => `${neg ? 'minus ' : ''}${number(n)} degrees${u === 'C' ? ' Celsius' : u === 'F' ? ' Fahrenheit' : ''}`)
  .replace(new RegExp(`(${NUM})\\s?%`, 'g'), (_, n) => `${number(n)} percent`)
  .replace(new RegExp(`(${NUM})\\s?(${Object.keys(UNITS).sort((a, b) => b.length - a.length).map((u) => u.replace('/', '\\/')).join('|')})(?![\\w/])`, 'gi'), (all, n, u) => (UNITS[u.toLowerCase()] ? `${number(n)} ${plural(n, UNITS[u.toLowerCase()])}` : all))
  .replace(/\b(\d+)(?:st|nd|rd|th)\b/gi, (_, n) => ordinal(+n))
  .replace(/\b(1[1-9]\d\d|20\d\d)s\b/g, (_, n) => year(+n).replace(/y$/, 'ie') + 's').replace(/(?<![\d,.])\b(1[1-9]\d\d|20\d\d)\b(?![,.]?\d)/g, (_, n) => year(+n))
  .replace(/(\d)\s?[x×*]\s?(?=\d)/g, '$1 times ').replace(/(\d)\s?\+\s?(?=\d)/g, '$1 plus ').replace(/(\d)\s?=\s?(?=\d)/g, '$1 equals ').replace(/(\d)\s?[–-]\s?(?=\d)/g, '$1 to ')
  .replace(new RegExp(`(^|\\s)-(?=\\d)`, 'g'), '$1minus ').replace(new RegExp(NUM, 'g'), (n) => number(n));
