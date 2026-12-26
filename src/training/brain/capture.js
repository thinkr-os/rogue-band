/**
 * "Play it in": turns raw frets and strums, with no chart to compare against, into the notes the player meant.
 * A strum is a note. A new top fret that no strum follows is a hammer-on or pull-off. Fingers that were already planted under a higher one are an
 * anchor, not a chord; fingers that land together are.
 */
const top = (m) => 31 - Math.clz32(m), one = (m) => 1 << top(m);
export function notesFromInput(events) {
  const ch = [{ t: -1e9, m: 0 }], strums = [], press = new Float64Array(5).fill(-1e9); let m = 0;
  for (const e of events) { if (e.type === 'strum') { if (!strums.length || e.time - strums.at(-1) > 25) strums.push(e.time); } else if (e.type === 'fret') { const n = typeof e.mask === 'number' ? e.mask & 31 : e.down ? m | 1 << e.lane : m & ~(1 << e.lane); if (n !== m) ch.push({ t: e.time, m: m = n }); } }
  const at = (t) => { let k = ch.length - 1; while (k > 0 && ch[k].t > t) k--; return k; }, out = []; let prev = null;
  const shape = (k, t) => {   // which of the held frets are meant
    const mask = ch[k].m; if (!mask || !(mask & (mask - 1))) return mask; let fresh = 0, first = 1e18, last = -1e18; for (let l = 0; l < 5; l++) if (mask >> l & 1) { let x = -1e9; for (let q = k; q > 0; q--) if (ch[q].m >> l & 1 && !(ch[q - 1].m >> l & 1)) { x = ch[q].t; break; } press[l] = x; if (!prev || x > prev.t - 60) { fresh |= 1 << l; first = Math.min(first, x); last = Math.max(last, x); } }
    if (!prev) return last - first < 110 ? mask : one(mask); if (!fresh) return prev.held === mask ? prev.lanes : (prev.lanes & mask) && (prev.lanes & (prev.lanes - 1)) && top(prev.lanes & mask) === top(mask) ? prev.lanes & mask : one(mask);
    if (fresh & (fresh - 1) && last - first < 110) { const up = fresh | (prev.lanes & mask && prev.lanes & (prev.lanes - 1) ? prev.lanes & mask : 0); return top(up) === top(mask) ? up : one(mask); }
    if (prev.lanes & (prev.lanes - 1) && prev.lanes & mask && t - prev.t < 1500) { const kept = prev.lanes & mask, planted = mask & ~fresh & ~kept; return planted ? one(mask) : mask; } return one(mask);
  };
  const add = (n) => { out.push(n); prev = n; };
  const marks = strums.map(t => ({ t, s: true })); for (let k = 1; k < ch.length; k++) marks.push({ t: ch[k].t, k }); marks.sort((a, b) => a.t - b.t || (a.s ? 1 : -1));
  for (const x of marks) {
    if (x.s) { let k = at(x.t); while (k + 1 < ch.length && ch[k + 1].t <= x.t + 45 && ch[k + 1].m > ch[k].m) k++; if (prev?.kind && x.t - prev.t < 60) { prev.kind = 0; continue; } const lanes = shape(k, x.t); add({ t: x.t, lanes, kind: 0, held: ch[k].m }); continue; }
    if (!prev) continue; const { t, m } = ch[x.k], nx = ch[x.k + 1]?.t ?? t + 400; if (!m || top(m) === top(prev.held || 1) && prev.held || nx - t < 38 || t - prev.t < 45) continue;
    const s = strums.find(q => q > t - 50 && q < t + 140); if (s !== undefined && (s < t + 45 || ch[at(s)].m === m || ch[at(s + 45)].m === m)) continue;
    const chord = prev.lanes & (prev.lanes - 1); if (chord && !(m & ~prev.held)) { if (nx - t < 90) continue; prev.lanes = one(prev.held); add({ t, lanes: one(m), kind: 1, held: m }); continue; }   // fingers coming off one by one: they were planted, not a chord
    add({ t, lanes: shape(x.k, t), kind: 1, held: m });
  }
  return out.map((n, i) => { const nx = out[i + 1]; let e = n.t; for (let k = at(n.t + 46); k < ch.length; k++) { if (top(ch[k].m) !== top(n.held) && ch[k].t > n.t) { e = ch[k].t; break; } e = 1e18; } const room = nx ? nx.t - n.t : 1e18, hold = Math.min(e, nx ? nx.t : n.t + 600) - n.t; return { lanes: n.lanes, kind: i ? n.kind : 0, gapMs: i ? n.t - out[i - 1].t : 0, dur: room > 380 && hold > .6 * Math.min(room, 900) && n.lanes ? Math.round(Math.min(hold, room * .85)) / 1000 : 0 }; });
}
/** Played round and round? Then one round is what was meant. More than five different notes: keep the five in the middle of the trouble. */
export function condense(notes, hard = null) {
  const same = (a, b, first) => a.lanes === b.lanes && (first || a.kind === b.kind), n = notes.length;
  for (let p = 2; p <= 5 && p * 2 <= n; p++) { let ok = true; for (let i = p; i < n && ok; i++) ok = same(notes[i], notes[i - p], i % p === 0); if (ok) { const g = []; for (let k = 0; k < p; k++) { const v = []; for (let i = k; i < n; i += p) if (i >= p || k) v.push(notes[i].gapMs); v.sort((a, b) => a - b); g.push(v[v.length >> 1] || 0); } return { notes: notes.slice(0, p).map((x, i) => ({ ...x, gapMs: i ? g[i] : 0 })), loop: g[0], cut: false }; } }
  if (n <= 5) return { notes, loop: 0, cut: false }; let best = 0, bv = -1; for (let i = 0; i + 5 <= n; i++) { const w = notes.slice(i, i + 5), v = hard ? hard(w) : 1000 / Math.max(40, w.slice(1).reduce((s, x) => s + x.gapMs, 0)); if (v > bv) { bv = v; best = i; } } return { notes: notes.slice(best, best + 5).map((x, i) => i ? x : { ...x, gapMs: 0, kind: 0 }), loop: 0, cut: true };
}
/** Clock wobble out, rhythm in: gaps that are nearly alike become alike. */
export function steady(notes) { const g = notes.slice(1).map(n => n.gapMs); if (!g.length) return notes; const lo = Math.min(...g), hi = Math.max(...g); if (hi < lo * 1.38) { const m = Math.round(g.reduce((a, b) => a + b, 0) / g.length); return notes.map((n, i) => i ? { ...n, gapMs: m } : n); } const q = g.map(x => Math.max(1, Math.round(x / lo * 2) / 2)), u = g.reduce((a, b) => a + b, 0) / q.reduce((a, b) => a + b, 0); return notes.map((n, i) => i ? { ...n, gapMs: Math.round(q[i - 1] * u) } : n); }

export class Capture {
  /** build(notes) → Combo. Feed every InputEvent to input(). `done` resolves with the Combo, or null when cancelled. */
  constructor(build, { pauseMs = 1000, onNote = null, max = 40, timer = globalThis.setTimeout, clear = globalThis.clearTimeout } = {}) { this.ev = []; this.build = build; this.pauseMs = pauseMs; this.onNote = onNote; this.max = max; this.setT = timer; this.clr = clear; this.state = 'waiting'; this.heard = 0; this.done = new Promise(r => { this.res = r; }); }
  input(ev) {
    if (this.state === 'done') return; if (ev.type !== 'fret' && ev.type !== 'strum') return; if (ev.type === 'strum') this.state = 'playing'; this.ev.push(ev); if (this.state === 'waiting') { if (this.ev.length > 60) this.ev.splice(0, 30); return; }
    const n = notesFromInput(this.ev); if (n.length !== this.heard) { this.heard = n.length; this.onNote?.(n); } this.clr?.call(globalThis, this.timer); if (n.length >= this.max) return this.finish(); this.timer = this.setT?.call(globalThis, () => this.finish(), this.pauseMs); this.timer?.unref?.();
  }
  /** Ends the take now (a button, or the pause). Fewer than two notes: keeps listening. */
  finish() { if (this.state === 'done') return this.combo; const raw = notesFromInput(this.ev); if (raw.length < 2) { this.ev = this.ev.slice(-6); this.heard = 0; this.state = 'waiting'; return null; } this.clr?.call(globalThis, this.timer); this.state = 'done'; this.raw = raw; this.combo = this.build(raw); this.res(this.combo); return this.combo; }
  again() { this.clr?.call(globalThis, this.timer); this.ev = []; this.heard = 0; this.state = 'waiting'; this.done = new Promise(r => { this.res = r; }); return this.done; }
  cancel() { this.clr?.call(globalThis, this.timer); if (this.state !== 'done') { this.state = 'done'; this.res(null); } }
}
