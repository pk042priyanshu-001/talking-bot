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
