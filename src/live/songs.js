/**
 * Splits an endless session into songs and scores each one from the difference between two snapshots of the GameSession's state.
 * A boundary is only acted on when the PLAYER hears it, about 3 s after it was detected. Boundaries found late (no silence
 * between the songs) are resolved from a short history of snapshots.
 */
const MIN = 12;
const FIELDS = ['score', 'hits', 'misses', 'perfects', 'greats', 'goods', 'overstrums'];
export class SongTracker {
  constructor(emit) { this.emit = emit; this.session = null; this.index = 0; this.current = null; this.queue = []; this.history = []; this.results = []; this.streak = 0; this.best = 0; this.lastSec = -1; }
  attach(session) { this.session = session; this.history = []; this.lastSec = -1; if (this.current) this.current.base = this.#snap(this.current.start); }
  #snap(t) { const s = this.session?.state, o = { t, best: this.best }; for (const f of FIELDS) o[f] = s?.[f] ?? 0; return o; }
  #near(t) { let b = null; for (const h of this.history) if (h.t <= t) b = h; return b || this.history[0] || this.#snap(t); }
  /** From the segmenter, in chart time. */
  event(e, noteCount) { this.queue.push({ ...e, notes: noteCount }); }
  /** Call regularly with the chart time being heard. */
  tick(head, notesUpTo) {
    const s = this.session?.state; if (s) { if (s.streak < this.streak) this.best = 0; this.streak = s.streak; this.best = Math.max(this.best, s.streak); if (this.current) this.current.best = Math.max(this.current.best, Math.min(s.streak, (s.hits ?? 0) - this.current.base.hits)); }
    const sec = Math.floor(head); if (sec !== this.lastSec) { this.lastSec = sec; this.history.push(this.#snap(head)); if (this.history.length > 40) this.history.shift(); }
    if (!this.current && head >= 0) this.#start(0, notesUpTo);
    while (this.queue.length && this.queue[0].t <= head) {
      const e = this.queue.shift(); if (e.type === 'gap') { if (this.current && !this.current.closed) this.#finish(e.t, notesUpTo, 'silence'); continue; }
      if (this.current && !this.current.closed) { if (e.end - this.current.start < MIN && e.reason !== 'silence') continue; this.#finish(e.end, notesUpTo, e.reason); }
      this.#start(e.t, notesUpTo);
    }
  }
  #start(t, notesUpTo) { this.current = { index: ++this.index, title: `Track ${this.index}`, start: t, base: this.#near(t), best: 0, notes0: notesUpTo(t), closed: false }; this.emit('song', { phase: 'start', index: this.current.index, title: this.current.title, t }); }
  #finish(end, notesUpTo, reason) {
    const c = this.current; c.closed = true; const at = this.#near(end + .3), now = this.#snap(end), last = reason === 'silence' || reason === 'stopped' ? now : at, d = {}; for (const f of FIELDS) d[f] = Math.max(0, last[f] - c.base[f]);
    const judged = d.hits + d.misses, percent = judged ? d.hits / judged * 100 : 0, notes = notesUpTo(end) - c.notes0;
    const r = { phase: 'end', index: c.index, title: c.title, start: c.start, end, duration: end - c.start, reason, notes, ...d, percent, bestStreak: Math.min(c.best, d.hits || c.best), stars: !judged ? 0 : percent >= 97 ? 5 : percent >= 88 ? 4 : percent >= 72 ? 3 : percent >= 50 ? 2 : 1, fullCombo: judged > 20 && !d.misses && !d.overstrums, played: judged > 0 };
    if (r.duration >= MIN) { this.results.push(r); if (this.results.length > 200) this.results.shift(); this.emit('song', r); }
  }
  stop(head, notesUpTo) { if (this.current && !this.current.closed && head > 0) this.#finish(head, notesUpTo, 'stopped'); return this.results; }
}
