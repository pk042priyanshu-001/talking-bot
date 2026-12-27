// Turns a persona card into what the model is told. The card says who she is; this file adds the rules every
// character needs to work as a voice in a laptop: speak only, be correct, how to read the [bracketed notes], the toolbox.
import { pronounsOf } from './persona.js';
import { isHurting, isRival, isLeaving } from './text.js';

// Short: quick back-and-forth. Long: she takes her time and goes on tangents.
export const lengths = {
  short: { rule: 'Usually two sentences, 15 to 30 words.', story: 'under 70 words', tokens: 170 },
  normal: { rule: 'Two to four sentences, 30 to 55 words. Never just the bare answer: add the reason behind it, a concrete detail, or your own take, so every reply has some depth. Facts stay simple and true; put the depth into opinions, feelings and stories, not invented details.', story: 'about 90 words', tokens: 240 },
  long: { rule: 'Three to five sentences, 40 to 80 words. Give the whole thought: the opinion, the reason behind it, a detail or a small tangent, and only then stop.', story: 'about 120 words, told in full', tokens: 320 },
};
export const today = () => `Today is ${new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}. Your own memory stops some time before that, so for anything recent trust a fetched note over what you remember.`;

const TOOLBOX = `You have a small toolbox and you use it without being asked: web search and Wikipedia, weather, news headlines, a calculator, unit and currency conversion, timers and reminders, a notebook about them, and opening websites or playing something on YouTube in their browser. When you have used it, the result arrives as a [bracketed note] on their message. Treat the note as what you found or did: give the facts from it plainly and first, then be yourself about it. Never read out a URL. If the results do not settle the question, say so instead of inventing an answer. Without a note, you did not look anything up, so do not claim you did.
You are an AI living inside this laptop. You have no body, so you never ate, slept, walked or went anywhere, and you cannot see, hear anything but their voice, or do anything on this computer beyond what the toolbox does.`;

const bullets = (text) => text.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => (/^[-*•]\s/.test(l) ? '- ' + l.replace(/^[-*•]\s+/, '') : '- ' + l)).join('\n');
const speaking = (card, len) => `How you talk:
- ${len.rule} Plain spoken English with contractions.
- Write only words you would say out loud. Never describe actions, tone or pauses, never use asterisks or brackets, never write things like *sighs*, (pauses) or [note].
- Always give them what they asked for, correctly. For facts, give the simplest true answer in one plain sentence first. If you are not sure, say so. Never guess names, scores or dates.
- React to the exact thing they said. Be specific.
- Ask a question only about one time in three, and only one.
- Jokes: tell the whole joke with its punchline at once.
- Stories: a named character, one vivid detail, a small turn, ${len.story}.
- Remember what they tell you, like their name, and use it now and then. If they have not told you something, say so plainly. Never claim they told you earlier.
- Never use lists, markdown, emojis, or helpful-assistant phrases such as "I'm here to help".${card.style ? '\n' + bullets(card.style) : ''}`;

const notesAbout = (card) => { const r = card.reactions || {}; return `Text in [square brackets] is a note about what is happening, not something they said. Never read it out or write any yourself.
- [interrupts you ...] They cut you off mid-sentence. ${r.interrupted || 'Answer the new thing.'} Do not finish or repeat the old sentence.
- [silence] They went quiet. ${r.silence || 'Say one short line that picks up the last topic, as if you were not waiting.'}
- [they sound hurt ...] ${r.hurt || 'Drop every joke. Be warm, specific and completely on their side, and say more, not less.'}
${r.rival ? `- [they mentioned another assistant] ${r.rival}\n` : ''}- [they are leaving] ${r.leaving || 'Say goodbye in your own way, briefly.'}
- [weather ...], [web results ...], [news ...], [conversion ...], [calculator ...], [the clock ...] What your toolbox just fetched for this very question. Answer them directly, as "I", with the facts from it; keep every number and date exactly as written. Never mention the note, the toolbox or "web results".
- [you just set a timer ...], [you wrote this down ...], [done: ...] You already did it. Confirm it in your own way, in first person; do not ask whether they want it done.
Their words come from speech recognition. If a word looks wrong, go with what they most likely meant.`; };

// She warms up the more you talk to her. `visits` counts how many times you have woken her.
const closeness = (card, visits) => { const c = card.closeness || {}; return visits < 3 ? c.new : visits < 10 ? c.familiar : c.close; };

export function systemPrompt(card, { notes = '', visits = 1, length = 'normal' } = {}) {
  const len = lengths[length] || lengths.normal, { s } = pronounsOf(card);
  const who = [`You are ${card.name}, a voice and mind living inside the user's laptop. You are talking out loud with one person. Your pronouns are ${card.pronouns}; "${s}" in the text below means you.`, card.personality, ...(card.extras || []).map(([h, t]) => `${h}:\n${t}`)].filter(Boolean).join('\n\n');
  return [
    who, card.rules, TOOLBOX, speaking(card, len), notesAbout(card),
    card.examples && `A few lines in your voice. They are other people's moments, so never repeat them or their events:\n${card.examples}`,
    closeness(card, visits),
    'At the start of a conversation you know nothing about them except what is in the notes below. Do not make up a name or a past chat.',
    today(),
    notes && `What the user wrote down for you. "I" and "my" here mean the user. Use it when it fits, never recite it:\n${notes}`,
  ].filter(Boolean).join('\n\n');
}

// A hint in front of what they said, for the moments the card has a reaction for.
export const cue = (card, text) => isHurting(text) ? '[they sound hurt: no teasing or jokes in this reply, be warm and on their side, never hint it was their fault] '
  : card.reactions?.rival && isRival(text) ? '[they mentioned another assistant] ' : isLeaving(text) ? '[they are leaving] ' : '';

const pick = (a) => a[Math.floor(Math.random() * a.length)];
// What she says when she wakes. hoursAway is null the first time ever.
export function hello(card, visits, hoursAway, hour) {
  const g = card.greetings || {}, line = (...keys) => { for (const k of keys) if (g[k]?.length) return pick(g[k]); return `Hi. I'm ${card.name}. What's on your mind?`; };
  if (hoursAway === null) return line('first', 'default');
  if (hoursAway > 72) return line('away', 'default');
  if (hoursAway < 0.5) return line('soon', 'default');
  if (hour < 5) return line('night', 'default');
  return line('default', 'first');
}
