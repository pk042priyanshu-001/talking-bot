// The characters screen: one tile per card in the personas folder.
const ago = (t) => { if (!t) return 'Never talked'; const d = (Date.now() - t) / 36e5; return d < 1 ? 'Talked just now' : d < 24 ? `Talked ${Math.round(d)} h ago` : d < 48 ? 'Talked yesterday' : `Talked ${Math.round(d / 24)} days ago`; };
export function renderGallery(el, items, { selected = [], group = false, onPick }) {
  el.replaceChildren(...items.map((it) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'char'; b.dataset.file = it.file;
    const on = selected.includes(it.file); b.setAttribute('aria-pressed', on); b.classList.toggle('on', on);
    const disc = document.createElement('span'); disc.className = 'disc'; disc.setAttribute('aria-hidden', 'true');
    const [a, g, deep] = it.card.colors; disc.style.background = `radial-gradient(circle at 35% 30%, ${g} 0, ${a} 45%, ${deep} 100%)`;
    if (it.card.portrait) { const img = document.createElement('img'); img.src = `/personas/${encodeURIComponent(it.card.portrait)}`; img.alt = ''; img.loading = 'lazy'; disc.append(img); } else disc.textContent = it.card.name[0].toUpperCase();
    const name = document.createElement('strong'); name.textContent = it.card.name;
    const tag = document.createElement('small'); tag.textContent = it.card.tagline || it.card.tags || it.card.pronouns;
    const meta = document.createElement('span'); meta.className = 'meta'; meta.textContent = `${it.chats ? `${it.chats} chat${it.chats === 1 ? '' : 's'} · ` : ''}${ago(it.profile?.lastTalk)}`;
    const mark = document.createElement('span'); mark.className = 'mark'; mark.setAttribute('aria-hidden', 'true'); mark.textContent = group && on ? String(selected.indexOf(it.file) + 1) : '';
    b.append(disc, name, tag, meta, mark);
    b.onclick = () => onPick(it.file);
    return b;
  }));
}
