// Everything she remembers between visits lives in the browser's IndexedDB, one store per kind:
//   profiles  what she knows about you, per character (key: persona file)
//   chats     every conversation, per character
//   memories  short summaries of old chats, with an embedding so she can find the relevant ones
const NAME = 'talking-bot', VERSION = 1;
let dbp;
function open() {
  return dbp ??= new Promise((ok, no) => {
    const r = indexedDB.open(NAME, VERSION);
    r.onupgradeneeded = () => {
      const d = r.result;
      d.createObjectStore('profiles', { keyPath: 'persona' });
      d.createObjectStore('chats', { keyPath: 'id' }).createIndex('persona', 'persona');
      d.createObjectStore('memories', { keyPath: 'id' }).createIndex('persona', 'persona');
    };
    r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); r.onblocked = () => no(new Error('database blocked'));
  });
}
const run = (store, mode, fn) => open().then((d) => new Promise((ok, no) => { const t = d.transaction(store, mode), q = fn(t.objectStore(store)); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); }));
export const db = {
  get: (store, key) => run(store, 'readonly', (s) => s.get(key)),
  put: (store, value) => run(store, 'readwrite', (s) => s.put(value)),
  del: (store, key) => run(store, 'readwrite', (s) => s.delete(key)),
  all: (store, persona) => run(store, 'readonly', (s) => (persona === undefined ? s.getAll() : s.index('persona').getAll(persona))),
  count: (store, persona) => run(store, 'readonly', (s) => (persona === undefined ? s.count() : s.index('persona').count(persona))),
};
export const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

// What she knows about you, per character. Old single-character data in localStorage is moved over once.
export async function loadProfile(persona) {
  let p = await db.get('profiles', persona);
  if (!p) {
    p = { persona, notes: '', visits: 0, lastTalk: 0 };
    if (persona === 'alice' && (localStorage.notes || localStorage.visits)) { p.notes = localStorage.notes || ''; p.visits = Number(localStorage.visits || 0); p.lastTalk = Number(localStorage.lastTalk || 0); delete localStorage.notes; delete localStorage.visits; delete localStorage.lastTalk; }
    await db.put('profiles', p);
  }
  return p;
}
export const saveProfile = (p) => db.put('profiles', p);

// Chats. A chat holds the messages as the model saw them (role/content), the alternatives she offered, and pins.
export const newChat = (persona, name) => ({ id: newId(), persona, name, startedAt: Date.now(), updatedAt: Date.now(), messages: [], pins: [], summarised: 0 });
export const saveChat = (chat) => { chat.updatedAt = Date.now(); return db.put('chats', chat); };
export async function listChats(persona) { const all = await db.all('chats', persona); return all.sort((a, b) => b.updatedAt - a.updatedAt); }
export const deleteChat = (id) => db.del('chats', id);
// A short name for a chat: its first real line from the user.
const said = (m) => m.content.replace(/^(?:\[[^\]]*\]\s*)+/, '').trim();   // the user's words without the notes the engine prepends
export const chatTitle = (chat) => { for (const m of chat.messages) { if (m.role !== 'user' || m.prime) continue; const t = said(m); if (t) return t.length > 60 ? t.slice(0, 59) + '…' : t; } return 'A short hello'; };
export const chatLines = (chat) => chat.messages.filter((m) => !m.prime && (m.role !== 'user' || said(m))).length;

// Memories: one per summarised stretch of conversation.
export const saveMemory = (m) => db.put('memories', { id: newId(), at: Date.now(), ...m });
export const listMemories = (persona) => db.all('memories', persona);
export const deleteMemory = (id) => db.del('memories', id);
export async function clearPersona(persona) { for (const c of await db.all('chats', persona)) await db.del('chats', c.id); for (const m of await db.all('memories', persona)) await db.del('memories', m.id); await db.del('profiles', persona); }
