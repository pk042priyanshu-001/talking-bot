# Alice, the talking bot

Open Terminal and run:

    cd ~/personal/talking-bot
    ./start.command

Press **Wake her up**, allow the microphone, and talk. Interrupt her whenever you like. `Ctrl+C` in Terminal stops her.

Everything runs on this Mac inside Chrome: Whisper hears, Llama 3.2 3B (or 3.1 8B) thinks, ZONOS3-Mini speaks, a small emotion model reads the mood of each line, MiniLM remembers. No keys, no cost, no account. Your voice and your chats never leave the machine; only her web lookups do.

The start page is a gallery of characters. Pick one and wake her, or tick **Group chat** and pick two or three to share the room.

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

Her character is not in the code. It is a small Markdown card in `personas/` (Alice is `personas/alice.md`; `sage.md` and `saber.md` are two more). Press **Persona** in the page to edit the card, pick another file, import a card, or save a copy. Apply starts a fresh conversation as that character. `?persona=sage` in the address bar picks a file too.

A card looks like this:

```markdown
---
name: Alice
pronouns: she/her          # she/her, he/him or they/them; the page copy and the prompt follow it
voice: savannah            # see the list below
speed: 1.08                # 0.6 to 1.6
tune: age -1, soft 2       # optional: bend the voice, see below
emotion: 1                 # how much her moods change the voice: 0 none, 1 normal, 1.6 theatrical
colors: #3d7dff, #5cf0ff, #1a2fd9   # the orb: base, glow, deep
tagline: Shown on the start page (optional)
portrait: alice.png       # optional picture in personas/, shown in the gallery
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

# Lorebook
- keyword, other keyword: background she gets only when a keyword comes up in the chat

# Greetings
- first: the very first time
- away: after three days or more
- soon: back within half an hour
- night: before 5 am
- Any line without a key is an everyday greeting (several allowed; one is picked)
```

Only `name` and some words are required; everything else has a sensible default. Headings may be in any order; unknown headings (say `# Backstory`) are passed to her as they are. Keep the card, without its lorebook, under about 9,000 characters so the conversation still fits in her memory.

**Importing.** Tavern/SillyTavern character cards work: a `.json` (spec v1, v2 or v3) or a card `.png` with the data inside. Description, personality, scenario, system prompt, greetings and example dialogue are mapped onto the sections above; check the result and trim it, since those cards are often written for much larger models.

**Voices.** Women: `savannah` (default), `imogen`, `sakura`, `morgana`, `willow`. Men: `wyatt`, `rupert`, `cillian`, `jett`, `thaddeus`. Cards that name one of the older Kokoro voices (`af_heart`, `bm_george` and so on) get the closest of these.

`tune` bends a voice without changing who it is. Both ways, -2 to 2: `gender`, `age`, `pitch`, `range`. One way, 0 to 4: `deep`, `bright`, `husky`, `raspy`, `soft`, `authority`, `chatty`; `lively` goes to 8. Accents, 0 to 2: `british`, `american`, `scottish`, `irish`, `australian`, `indian`, `welsh`. Start small: 1 is already easy to hear.

## Her moods

Every line she says is read for its feeling just before it is spoken (`src/mood.js`), and that feeling changes both how it sounds and the colour of the sphere. The word next to her name says it too.

| Mood | Sphere | When |
|---|---|---|
| happy | gold | jokes, good news |
| excited | orange, fast | big news, surprise |
| flustered | pink | compliments, if her card makes her shy; also when she denies it |
| annoyed | red | teasing, another assistant is praised (if her card has a `rival` line) |
| sad | dim blue, slow | bad news, regret |
| gentle | pale rose, slow | you are having a hard time |
| scared | violet | fear, ghost stories |
| curious | green | she is asking or wondering |

She also reacts to what *you* say, so the sphere can change before she speaks. A plain line keeps the character's own colours, and she drifts back to them after a few quiet seconds. The colours, the voice recipe and the words for each mood are one table at the top of `src/mood.js`.

What stays in code (`src/prompt.js`): the rules every character needs to work as a voice in a laptop: speak-only output, give correct answers first, how to read the `[bracketed notes]`, the toolbox, reply length.

## Chats, memory and company

The things a character site gives you, kept on this computer (Chrome's IndexedDB, database `talking-bot`):

| | |
|---|---|
| **Saved chats** | Every conversation is saved as it happens, per character. **Chats** in the header lists them; **Pick up** resumes one with its last 24 lines in her head, **Delete** removes it. **Characters** ends the chat and goes back to the gallery. |
| **Another take** | Asks for a different version of her last line. The arrows flip between takes; the one showing is the one she remembers. |
| **Pin this** | Keeps that exchange in her prompt for the rest of the chat, whatever else scrolls away (up to 8 pins). |
| **Lorebook** | A `# Lorebook` section in the card: `- keyword, other keyword: a fact`. A fact is handed to her only when one of its keywords comes up in the last three lines, so a card can carry a whole world without spending prompt space on it. |
| **Long-term memory** | When a chat ends (or grows past 48 lines) she writes a two-line summary and up to five facts about you, and files them with a MiniLM embedding. In later chats the two closest memories are recalled when what you say is close enough to them. The **memory** row on the loading screen is this model (23 MB, runs on the CPU). |
| **Group chat** | Two or three cards share one room. Each speaks in her own voice and the orb takes her colours and mood; a reply can carry one or two speakers and is stored as `Name: line`. Memories and chats are kept per group. |
| **Brain** | *Quick* is Llama 3.2 3B. *Deeper* is Llama 3.1 8B: better at staying in character over long chats, about a second slower per reply and 4.3 GB more to download; it needs a Mac with 16 GB or more. `?brain=llama8b` in the address bar does the same. Both run with an 8k context (`?ctx=4096` to shrink it). |

## Other knobs

| Want to change | Where |
|---|---|
| Facts she should know about you | **What she knows** button in the page (kept per character) |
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
    node test/heard.mjs /tmp/bot-profile                # time from Enter until she is heard, step by step, and the silences between lines
    node test/moods.mjs /tmp/bot-profile /tmp/shots     # her reactions to a compliment, a rival, a bad day..., with a picture of the sphere in each
    npm test                                            # text helpers, tools, persona cards, moods, numbers as words
    node test/persona-ui.mjs /tmp/bot-profile           # the gallery and the Persona dialog in the real page, no models needed
    node test/features.mjs /tmp/bot-profile             # typed run through chats, takes, pins, lorebook, memory and a group chat

Models are listed in `fetch-models.sh` (the two Llamas, Whisper, ZONOS3-Mini, the emotion model, MiniLM and the two WebGPU libraries, about 7.5 GB in all). The voice engine in `vendor/zonos3/` is Zyphra's own browser engine, built from their source; its licence and how to rebuild it are in that folder. Node is at `~/.local/node/bin`.
