# Alice, the talking bot

Open Terminal and run:

    cd ~/personal/talking-bot
    ./start.command

Press **Wake her up**, allow the microphone, and talk. Interrupt her whenever you like. `Ctrl+C` in Terminal stops her.

Everything runs on this Mac inside Chrome: Whisper hears, Llama 3.2 3B thinks, Kokoro speaks. No keys, no cost. Your voice never leaves the machine; only her lookups do.

## What she can do

Ask in plain words and she picks the tool herself (`src/tools.js`, server side in `server-api.mjs`):

| Say | She does |
|---|---|
| "Who is the prime minister of India?" / "Look up ..." | Wikipedia + DuckDuckGo instant answers (+ news when it sounds recent), answers from the results |
| "What's the weather in Delhi?" | Open-Meteo forecast (remembers your city if it is in her notes) |
| "Any news about cricket?" | Google News headlines |
| "What is 17 times 23?" / "15 percent of 840" | Calculator |
| "5 miles in km" / "100 dollars in rupees" | Unit conversion / live currency rate |
| "Set a timer for 10 minutes" / "Remind me in an hour to call mum" | Timer; she dings and tells you when it ends |
| "Remember that my dog is called Biscuit" | Writes it in her notebook (kept across visits) |
| "Open YouTube" / "Play some lofi beats" / "Open github.com" | Opens it in your browser |
| "What time is it?" / "How is your battery?" | Clock, her laptop battery |

Keyless services only: Wikipedia, DuckDuckGo instant answers, Open-Meteo, Google News RSS, Frankfurter. Nothing else goes out.

## Who she is: persona cards

Her character is not in the code. It is a small Markdown card in `personas/` (Alice is `personas/alice.md`; `sage.md` is a second example). Press **Persona** in the page to edit the card, pick another file, import a card, or save a copy. Apply starts a fresh conversation as that character. `?persona=sage` in the address bar picks a file too.

A card looks like this:

```markdown
---
name: Alice
pronouns: she/her          # she/her, he/him or they/them; the page copy and the prompt follow it
voice: af_heart            # a Kokoro voice, see the list below
speed: 1.08                # 0.6 to 1.6
colors: #3d7dff, #5cf0ff, #1a2fd9   # the orb: base, glow, deep
tagline: Shown on the start page (optional)
---

# Personality
Who she is, in prose or bullets. Second person ("You are...") or third person both work.

# Rules
Hard rules that beat everything else.

# Voice
- How she phrases things. One bullet per habit.

# Reactions
- interrupted: what she does when cut off
- silence: when you go quiet
- hurt: when you sound hurt
- rival: when another assistant is mentioned (leave it out and she will not care)
- leaving: when you say goodbye

# Closeness
- new: first couple of visits
- familiar: visits 3 to 9
- close: from visit 10

# Examples
"What they say" -> "What she says"

# Greetings
- first: the very first time
- away: after three days or more
- soon: back within half an hour
- night: before 5 am
- Any line without a key is an everyday greeting (several allowed; one is picked)
```

Only `name` and some words are required; everything else has a sensible default. Headings may be in any order; unknown headings (say `# Backstory`) are passed to her as they are. Keep the whole card under about 9,000 characters so the conversation still fits in her memory.

**Importing.** Tavern/SillyTavern character cards work: a `.json` (spec v1, v2 or v3) or a card `.png` with the data inside. Description, personality, scenario, system prompt, greetings and example dialogue are mapped onto the sections above; check the result and trim it, since those cards are often written for much larger models.

Voices: `af_heart` (default), `af_bella`, `af_nicole`, `af_sky`, `bf_alice`, `bf_emma`, `bf_isabella`, `am_michael`, `am_adam`, `am_puck`, `bm_george`, `bm_lewis`.

What stays in code (`src/prompt.js`): the rules every character needs to work as a voice in a laptop: speak-only output, give correct answers first, how to read the `[bracketed notes]`, the toolbox, reply length.

## Other knobs

| Want to change | Where |
|---|---|
| Facts she should know about you | **What she knows** button in the page |
| Short / normal / long replies | the button in the footer |
| How long a pause means "I'm done talking" | `PAUSE_MS` in `src/app.js` |

After editing `src/`, run `node build.mjs` and reload the page. Cards in `personas/` need no build.

## Checking her behaviour

With the server running:

    node test/eval.mjs /tmp/bot-profile                 # scripted conversations, printed as text
    node test/eval.mjs /tmp/bot-profile sad rude        # just some scenes
    PERSONA=sage node test/eval.mjs /tmp/bot-profile    # the same scenes with another card
    node test/e2e.mjs <clips dir> /tmp/bot-profile      # full voice test with recorded speech
    node test/latency.mjs /tmp/bot-profile              # first-token time per typed turn, tools and an interruption included
    npm test                                            # text helpers, tools, persona cards
    node test/persona-ui.mjs /tmp/bot-profile           # the Persona dialog in the real page, no models needed

Models are listed in `fetch-models.sh`. Node is at `~/.local/node/bin`.
