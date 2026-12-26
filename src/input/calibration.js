import { Emitter } from '../core/events.js';
/**
 * Timing calibration, no UI.
 *
 * What the settings mean:  judged time = songTimeAt(event.time) - audioOffsetMs/1000   ·   drawn time = songTime + videoOffsetMs/1000
 * The audio test measures a = speakers + input + the player's own habit; the visual test measures v = display + input + the same habit.
 * So audioOffsetMs = a, and drawing has to run ahead by the display's extra lag, videoOffsetMs = v - a.
 */
const med = (s) => s.length ? s.length & 1 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2 : 0;
const asc = (a) => [...a].sort((x, y) => x - y);

/**
 * Robust centre of a set of offsets: outliers (missed beats, double taps, flinches) are rejected by median deviation, then the middle half is averaged.
 * @returns {{offset:number, spread:number, error:number, used:number, rejected:number}} spread = robust standard deviation, error = standard error of offset
 */
export function robustOffset(list) {
  const a = asc(list.filter(Number.isFinite)); if (!a.length) return { offset: 0, spread: 0, error: Infinity, used: 0, rejected: 0 };
  const m = med(a), mad = med(asc(a.map(x => Math.abs(x - m)))), lim = Math.max(25, 3 * 1.4826 * mad), keep = a.filter(x => Math.abs(x - m) <= lim), cut = Math.floor(keep.length / 4), mid = keep.slice(cut, keep.length - cut);
  const c = med(keep), spread = Math.max(1, 1.4826 * med(asc(keep.map(x => Math.abs(x - c)))));
  return { offset: mid.reduce((s, x) => s + x, 0) / mid.length, spread, error: 1.2 * spread / Math.sqrt(keep.length), used: keep.length, rejected: a.length - keep.length };
}

/**
 * One tap test. The UI plays a click / flashes at each time in `beats` (performance.now() ms) and forwards taps, or calls attach(input).
 * If a click or flash really happened at another moment (frame timestamps!), correct it with shown(i, actualMs).
 * Events: 'beat' is not emitted (schedule from `beats`) · 'tap' {index, offsetMs, counted} · 'done' result
 */
export class TapTest extends Emitter {
  constructor({ kind = 'audio', startAt = 0, intervalMs = 600, count = 24, warmup = 4 } = {}) {
    super(); this.kind = kind; this.intervalMs = intervalMs; this.warmup = warmup; this.beats = Array.from({ length: count }, (_, i) => startAt + i * intervalMs); this.taps = new Map(); this.extra = 0; this.finished = null; this.last = -1e9;
  }
  get endsAt() { return this.beats[this.beats.length - 1] + this.intervalMs * .6; }
  shown(i, actualMs) { if (i in this.beats) this.beats[i] = actualMs; }
  /** Feed every strum/fret press of an InputManager. Returns the detach function. */
  attach(input, player = null) { return this.off = input.on('input', (e) => { if ((player === null || e.player === player) && ((e.type === 'strum' && !e.auto) || (e.type === 'fret' && e.down))) this.tap(e.time); }); }
  tap(time) {
    if (this.finished || time - this.last < 90) return null; this.last = time;                               // fret + strum of the same gesture
    let i = Math.round((time - this.beats[0]) / this.intervalMs), best = -1, bd = Infinity; for (let k = Math.max(0, i - 1); k <= Math.min(this.beats.length - 1, i + 1); k++) { const d = Math.abs(time - this.beats[k]); if (d < bd) { bd = d; best = k; } }
    if (best < 0 || bd > this.intervalMs * .5) { this.extra++; return null; }
    const offsetMs = time - this.beats[best], counted = best >= this.warmup, had = this.taps.get(best); if (had) { this.extra++; had.push(offsetMs); return null; }
    this.taps.set(best, [offsetMs]); const r = { index: best, offsetMs, counted }; this.emit('tap', r); return r;
  }
  /** Call after `endsAt` (or on "finish"). */
  finish() { if (this.finished) return this.finished; this.off?.(); this.finished = this.result(); this.emit('done', this.finished); return this.finished; }
  /** {ok, kind, offsetMs, spreadMs, errorMs, used, rejected, missed, quality:'great'|'good'|'poor', advice} */
  result() {
    const beatsHit = [...this.taps].filter(([i]) => i >= this.warmup).sort((a, b) => a[0] - b[0]).map(x => x[1]), rough = robustOffset(beatsHit.map(x => x[0])).offset;
    // Two taps on one beat: believe the one that agrees with the rest.
    const counted = beatsHit.map(x => x.reduce((p, q) => Math.abs(q - rough) < Math.abs(p - rough) ? q : p)), r = robustOffset(counted), beats = this.beats.length - this.warmup, half = counted.length >> 1;
    const drift = counted.length >= 8 ? Math.abs(robustOffset(counted.slice(0, half)).offset - robustOffset(counted.slice(half)).offset) : 0;
    const ok = r.used >= Math.max(6, beats * .45) && r.error < 14 && r.spread < 55 && drift < 40, quality = !ok ? 'poor' : r.spread < 16 && r.error < 5 ? 'great' : 'good';
    const advice = ok ? '' : r.used < Math.max(6, beats * .45) ? 'Not enough taps landed near the beat. Tap once on every beat.' : drift >= 40 ? 'Your timing drifted. Settle into the pulse and try again.' : 'The taps were all over the place. Close your eyes, feel the pulse, try again.';
    return { ok, kind: this.kind, offsetMs: Math.round(r.offset), spreadMs: Math.round(r.spread), errorMs: +r.error.toFixed(1), used: r.used, rejected: r.rejected, missed: beats - counted.length, extra: this.extra, quality, advice };
  }
}
/** Settings from the test results. With only one test done the other value is left out. */
export function offsetsFrom({ audio = null, visual = null, currentAudio = 0 } = {}) {
  const out = {}, lim = (x) => Math.max(-250, Math.min(400, Math.round(x))); if (audio?.ok) out.audioOffsetMs = lim(audio.offsetMs); if (visual?.ok) out.videoOffsetMs = lim(visual.offsetMs - (out.audioOffsetMs ?? currentAudio)); return out;
}

/**
 * Watches hit offsets during play and suggests a small audioOffsetMs correction. Only strummed notes count (hammer-ons are pressed early by nature).
 * It speaks up only when many hits agree, across the whole stretch, that the player is consistently off in one direction.
 */
export class AutoCalibrator extends Emitter {
  constructor({ need = 80, keep = 400, minMs = 7, current = () => 0 } = {}) { super(); Object.assign(this, { need, keep, minMs, current }); this.hits = []; this.muted = false; }
  /** Listen to a GameSession. Returns the detach function. */
  watch(session) { return session.on('hit', (e) => { if ((e.note?.kind ?? 0) === 0 && !e.auto) this.add(e.offsetMs); }); }
  add(offsetMs) { if (!Number.isFinite(offsetMs)) return; this.hits.push(offsetMs); if (this.hits.length > this.keep) this.hits.splice(0, this.hits.length - this.keep); if (!this.muted && this.hits.length >= this.need && this.hits.length % 20 === 0) { const s = this.suggestion(); if (s) { this.muted = true; this.emit('suggest', s); } } }
  /** null or {deltaMs, audioOffsetMs, hits, spreadMs, text}. `current` (constructor) or the argument is the setting in force. */
  suggestion(currentMs = this.current()) {
    const n = this.hits.length; if (n < this.need) return null; const r = robustOffset(this.hits), third = Math.floor(n / 3), parts = [0, 1, 2].map(k => robustOffset(this.hits.slice(k * third, (k + 1) * third)).offset);
    if (Math.abs(r.offset) < this.minMs || Math.abs(r.offset) < 3 * r.error || parts.some(p => Math.sign(p) !== Math.sign(r.offset)) || Math.max(...parts) - Math.min(...parts) > 14) return null;
    const deltaMs = Math.round(r.offset); return { deltaMs, audioOffsetMs: Math.round(currentMs + deltaMs), hits: r.used, spreadMs: Math.round(r.spread), text: `You hit ${Math.abs(deltaMs)} ms ${deltaMs > 0 ? 'late' : 'early'} on average.` };
  }
  /** Call after applying or dismissing a suggestion, and when the offset changes: old hits no longer describe the new setting. */
  reset() { this.hits.length = 0; this.muted = false; }
}
