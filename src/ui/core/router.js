/**
 * Screen stack. A screen is a function (ctx, params) → {
 *   el, legend():{...}|null, nav?(dir, info)→bool, focus?:Focus, back?()→bool handled, enter?(), leave?(), tick?(dt), frame?(show),
 *   whammy?(v, dt), raw?(InputEvent), key?(KeyboardEvent)→bool, wheel?(e)→bool, resize?(), backdrop:'wall'|'scrim'|'dark'|'none', repeat?:string[], viewport?:Element }
 */
/** Other modules name screens after their own mode. */
const ALIAS = { career: 'takeover', daily: 'jobs', challenges: 'jobs', job: 'jobs', quickplay: 'library', songs: 'library', setlist: 'jobs', setlists: 'jobs', party: 'versus', battle: 'versus', duel: 'versus', coop: 'versus', achievements: 'stats', profile: 'stats', tutorial: 'howto', help: 'howto', controller: 'connect', guitar: 'connect' };
export const screenId = (screens, id) => screens[id] ? id : ALIAS[id] || 'menu';
export class Router {
  constructor({ host, screens, make, onChange }) { this.host = host; this.screens = screens; this.make = make; this.onChange = onChange; this.stack = []; this.cur = null; }
  get id() { return this.stack.at(-1)?.id; }
  #show(entry, fromBack) {
    const old = this.cur; if (old) { old.leave?.(); const el = old.el; el.classList.remove('in'); el.classList.add('leaving'); setTimeout(() => el.remove(), 160); }
    const def = this.screens[entry.id]; if (!def) throw new Error('Unknown screen ' + entry.id);
    const s = this.cur = this.make(def, entry.params || {}, entry); s.id = entry.id; s.el.classList.add('screen', 'in', 's-' + entry.id); if (fromBack) s.el.classList.add('from-back');
    this.host.append(s.el); s.enter?.(entry.saved, fromBack); this.onChange(s, entry); return s;
  }
  #save() { const t = this.stack.at(-1); if (t && this.cur?.save) t.saved = this.cur.save(); }
  go(id, params, { replace = false } = {}) { this.#save(); id = screenId(this.screens, id); if (replace) this.stack.pop(); const e = { id, params }; this.stack.push(e); return this.#show(e); }
  /** Start over from a new bottom of the stack, e.g. reset(['menu', 'library']). */
  reset(ids, params) { const list = [].concat(ids); this.stack = list.map(e => typeof e === 'string' ? { id: screenId(this.screens, e) } : { ...e, id: screenId(this.screens, e.id) }); if (params) this.stack.at(-1).params = params; return this.#show(this.stack.at(-1)); }
  back() { if (this.stack.length < 2) return false; this.stack.pop(); this.#show(this.stack.at(-1), true); return true; }
  /** Pop until `id` is on top. */
  backTo(id) { const i = this.stack.findLastIndex(e => e.id === id); if (i < 0 || i === this.stack.length - 1) return false; this.stack.length = i + 1; this.#show(this.stack.at(-1), true); return true; }
  reload() { const t = this.stack.at(-1); if (this.cur?.save) t.saved = this.cur.save(); return this.#show(t, true); }
}
