import { h, fill, text } from '../core/dom.js';
import { fold } from '../../library/text.js';
/**
 * Search you can type with a guitar: only letters that lead somewhere are offered, most likely first is where you start.
 * Strum picks a letter, green adds it, red deletes, yellow is a space, blue goes to the results. A keyboard just types.
 */
const ALPHA = 'abcdefghijklmnopqrstuvwxyz0123456789 '.split(''), face = (a) => a === ' ' ? 'space' : a.toUpperCase();
export class LetterSearch {
  constructor({ onText, onClose, sfx }) { this.text = ''; this.onText = onText; this.onClose = onClose; this.sfx = sfx; this.typed = h('span.ls-text'); this.letters = h('div.ls-letters'); this.el = h('div.ls', null, h('div.ls-box.paper', null, this.typed, h('i.ls-caret')), this.letters); this.i = 0; this.words = null; }
  /** albums: album titles can be spelled as well. Only for a list that finds them. */
  open(songs, { albums = false } = {}) { this.words = songs.map(s => [s.title, s.artist, albums && s.album].filter(Boolean).map(fold).join(' | ')); this.refresh(true); }
  set(t) { this.text = t; text(this.typed, t); }
  reset() { this.set(''); }
  legend() { return { confirm: this.next.length ? `Add ${face(this.next[this.i] || '')}` : 'Results', back: this.text ? 'Delete' : 'Close', alt1: 'Space', alt2: 'Results', alt3: 'Clear', move: 'Letters' }; }
  /** Letters that can follow the current text at a word start, with counts. */
  refresh(reset) {
    const t = this.text.toLowerCase(), c = new Map(); for (const w of this.words) { let from = 0; for (; ;) { const i = t ? w.indexOf(t, from) : from === 0 ? 0 : -1; if (i < 0) break; from = i + 1; if (t && i > 0 && /[a-z0-9]/.test(w[i - 1])) continue; if (!t) { for (const m of w.matchAll(/(?:^|[^a-z0-9])([a-z0-9])/g)) c.set(m[1], (c.get(m[1]) || 0) + 1); break; } const ch = w[i + t.length]; if (ch && (/[a-z0-9]/.test(ch) || (ch === ' ' && /[a-z0-9]/.test(w[i + t.length + 1] || '')))) c.set(ch, (c.get(ch) || 0) + 1); } }
    this.next = ALPHA.filter(a => c.has(a)); if (reset) { let b = 0; this.next.forEach((a, i) => { if (c.get(a) > c.get(this.next[b])) b = i; }); this.i = b; } this.i = Math.min(this.i, Math.max(0, this.next.length - 1));
    fill(this.letters, this.next.length ? this.next.map((a, i) => h('span', { class: i === this.i ? 'on' : '' }, face(a))) : h('span.ls-none', null, 'Nothing left to add. Blue shows what you found.')); text(this.typed, this.text || ''); this.el.classList.toggle('blank', !this.text);
  }
  #pick(d) { if (!this.next.length) return; this.letters.children[this.i]?.classList.remove('on'); this.i = (this.i + d + this.next.length) % this.next.length; this.letters.children[this.i]?.classList.add('on'); this.sfx('move'); }
  #type(t) { this.text = t; this.refresh(true); this.onText(t.trim()); }
  nav(dir) {
    if (dir === 'up' || dir === 'left') this.#pick(-1); else if (dir === 'down' || dir === 'right') this.#pick(1);
    else if (dir === 'confirm') { if (!this.next.length) { this.sfx('confirm'); this.onClose(); } else { this.sfx('tick', 2); this.#type(this.text + this.next[this.i]); } }
    else if (dir === 'back') { this.sfx('back'); if (this.text) this.#type(this.text.slice(0, -1)); else this.onClose(); } else if (dir === 'alt1') { if (this.text && !this.text.endsWith(' ')) { this.sfx('tick', 2); this.#type(this.text + ' '); } else this.sfx('deny'); } else if (dir === 'alt2') { this.sfx('confirm'); this.onClose(); } else if (dir === 'alt3') { this.sfx('back'); this.#type(''); } else return false; return true;
  }
  key(e) { if (e.key === 'Backspace') { if (this.text) this.#type(this.text.slice(0, -1)); else this.onClose(); return true; } if (e.key === 'Escape') { this.#type(''); this.onClose(); return true; } if (e.key === 'Enter' || e.key === 'ArrowDown') { this.onClose(); return true; } if (e.key.length === 1 && !e.ctrlKey) { this.#type(this.text + e.key.toLowerCase()); return true; } return false; }
}
