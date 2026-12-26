import { SR } from '../../../audio/dsp/constants.js';
import { Timeline } from '../../../audio/dsp/timeline.js';
import { OctaveUp } from '../../../audio/dsp/bender.js';
import { Bus } from './bus.js';
import { LeadSpace } from './space.js';
const Q = 128, EARLY = 120, FADE_IN = 192, FADE_OUT = 480, OPEN = 1 / 120, SHUT = 1 / 720, LET_GO = 1 / 1440, ROLL = Math.round(.17 * SR), MAXLAG = 2200;
const smooth = (t) => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
/** What the player did with a note, as the audio thread sees it. */
export const PLAYED = { OPEN: 0, HIT: 1, MISS: 2, DROP: 3, STRUM: 4 };

/**
 * One string of the player's guitar: walks the note regions of its stem with a read head and a gate.
 * The gate follows the player, note by note: a note that was hit sounds, one that was missed does not. Since a hit is only known a moment
 * after its beat, a note starts to sound on trust while the player is on form and stops if nothing was played; after a miss the string waits
 * for the player, and a note played then starts from its pick attack, however late the news arrives.
 */
class Voice {
  constructor(clip, v) { this.c = clip; this.L = v.L; this.R = v.R; this.at = v.at; this.r = v.regions; this.k = -1; this.g = 0; this.to = 0; this.sp = OPEN; this.lag = 0; this.old = null; this.until = 0; this.heard = false; this.bent = false; }
  /** After a rewind the regions are found again. */
  rewind() { this.k = -1; this.g = this.to = this.lag = 0; this.old = null; }
  #leave(speed) { this.old = this.g > 0 ? { lag: this.lag, g: this.g, sp: speed } : null; }
  #enter(k, q, st) {
    const r = this.r[k], c = this.c, s = r.i < 0 || c.auto ? PLAYED.HIT : c.state[r.i]; if (this.lag) { this.#leave(1 / 160); this.g = 0; } this.k = k; this.lag = 0; this.bent = false; this.until = r.a + ROLL;
    this.to = r.i < 0 || c.auto ? 1 : !st.judged ? st.free : s === PLAYED.HIT ? 1 : s === PLAYED.OPEN && st.trust ? 1 : 0; this.sp = OPEN; this.heard = this.to > 0;
    // hit news that came between two regions, or a rewind into the middle of a note
    if (q > r.a + 480 && this.to) this.g = 0;
  }
  note(i, how, q, st) {
    const r = this.r[this.k]; if (!r || r.i !== i) return;
    if (how === PLAYED.HIT) { const late = q - r.a; if (!this.heard && !this.c.rigid && late > 144 && late < Math.min(.3 * SR, .8 * (r.b - r.a))) { this.lag = late + 64; this.g = 0; } this.to = 1; this.sp = this.heard ? 1 / 240 : 1 / 64; this.heard = true; this.until = q + ROLL; }
    else if (how === PLAYED.STRUM) { this.until = q + ROLL; if (this.to === 0) { this.to = 1; this.sp = OPEN; } }
    else { this.to = 0; this.sp = how === PLAYED.DROP ? LET_GO : SHUT; }
  }
  /** Best place to jump to when a bent recording has fallen too far behind: where the waveform repeats itself. */
  #hop(x) { const L = this.L, from = Math.floor(x - this.lag); let best = -Infinity, at = 64; for (let lag = 40; lag < 1100; lag += 3) { const o = Math.floor(x - lag); let c = 0, e = 1e-9; for (let i = -480; i < 32; i += 7) { const a = L[from + i] || 0, b = L[o + i] || 0; c += a * b; e += b * b; } const s = c / Math.sqrt(e); if (s > best) { best = s; at = lag; } } this.#leave(1 / 320); this.lag = at; this.g = 0; this.sp = 1 / 320; }
  /** Adds n samples from clip position q to l, r. slip = how far the bend falls behind per sample. */
  run(q, n, l, r, st, amp) {
    const { L, R, at, r: rs, c } = this, last = rs.length - 1;
    for (let i = 0; i < n; i++, q++) {
      while (this.k < last && q >= rs[this.k + 1].a - EARLY) this.#enter(this.k + 1, q, st);
      if (this.k < 0) continue; const rg = rs[this.k]; if (q >= rg.b + (this.lag | 0) && !this.old) { if (this.k === last) return; continue; }
      if (st.judged && !c.auto && rg.i >= 0) {
        if (this.to > 0 && c.state[rg.i] === PLAYED.OPEN && q - rg.a > st.grace) { this.to = 0; this.sp = SHUT; st.trust = false; }
        else if (rg.roll && this.to > 0 && q > this.until) { this.to = 0; this.sp = LET_GO; }
      }
      if (this.lag && rg.hold && q > rg.e && this.to) { this.to = 0; this.sp = LET_GO; }
      if (this.g !== this.to) this.g = this.to > this.g ? Math.min(this.to, this.g + this.sp) : Math.max(this.to, this.g - this.sp);
      if (st.slip[i] > 0) { if (rg.hold && this.to > 0 && q > rg.a + 960) { this.lag += st.slip[i]; this.bent = true; if (c.rigid && this.lag > MAXLAG && !this.old) this.#hop(q - at); } }
      else if (this.bent) { this.bent = false; if (c.rigid) { this.#leave(1 / 960); this.lag = 0; this.g = 0; this.sp = 1 / 960; } else this.lag = Math.round(this.lag); }
      if (this.g > 0) { const x = q - at - this.lag, g = this.g >= 1 ? amp[i] : this.g * this.g * (3 - 2 * this.g) * amp[i], j = Math.floor(x), f = x - j; if (f === 0) { if (j >= 0 && j < L.length) { l[i] += L[j] * g; r[i] += R[j] * g; } } else if (j > 0 && j + 2 < L.length) { l[i] += herm(L, j, f) * g; r[i] += herm(R, j, f) * g; } }
      const o = this.old; if (o) { o.g -= o.sp; if (o.g <= 0) this.old = null; else { const j = Math.floor(q - at - o.lag), g = o.g * o.g * (3 - 2 * o.g) * amp[i]; if (j >= 0 && j < L.length) { l[i] += L[j] * g; r[i] += R[j] * g; } } }
    }
  }
}
const herm = (x, i, f) => { const a = x[i - 1], b = x[i], c = x[i + 1], d = x[i + 2]; return b + .5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a))); };

/**
 * Everything the audio thread does for the riff band, free of Web Audio so tests run the very same code.
 * Sound arrives as buffers (`buf`), is placed on the timeline as clips (`clip`), and any number of clips may overlap: the cymbals of one riff
 * ring into the next. Positions are samples of chart time; the Timeline is the one the song player uses, so the main thread and this one
 * always agree on what is heard when.
 */
export class Stage {
  constructor() {
    this.map = new Timeline(); this.bufs = new Map(); this.clips = []; this.state = { last: -1, judged: false, trust: true, free: 1, grace: Math.round(.07 * SR), slip: new Float64Array(Q) }; this.bend = { to: 0, v: 0, ph: 0 }; this.fx = false; this.oct = new OctaveUp(); this.space = new LeadSpace(); this.bus = new Bus({ input: .5, drive: 1.76 });
    for (const k of ['bl', 'br', 'ql', 'qr', 'xl', 'xr', 'wl', 'wr', 'amp', 'mono']) this[k] = new Float32Array(Q); this.fxOf = null; this.lost = 0;
  }
  on(m) {
    switch (m.t) {
      case 'seg': this.map.push(m.s); if (m.s.jump) for (const c of this.clips) c.voices?.forEach(v => v.rewind()); break;
      case 'buf': this.bufs.set(m.id, m); break;
      case 'clip': this.clips.push({ ...m.c, state: null, voices: null }); this.clips.sort((a, b) => a.from - b.from); break;
      case 'unclip': this.clips = this.clips.filter(c => c.id !== m.id); break;
      case 'note': { const c = this.clips.find(c => c.id === m.clip && c.lead); if (!c) break; this.#wake(c); const s = m.how; const st = this.state, order = c.seq * 4096 + m.i; if (s === PLAYED.HIT || s === PLAYED.MISS) c.state[m.i] = s; if (s === PLAYED.HIT) { st.trust = true; st.last = order; } else if (s === PLAYED.MISS && order > st.last) st.trust = false; const q = Math.round(this.map.pos(this.f)) - c.at; for (const v of c.voices || []) v.note(m.i, s, q, this.state); break; }
      case 'judged': this.state.judged = m.v; this.state.trust = true; this.state.last = -1; break;
      case 'grace': this.state.grace = m.v; break;
      case 'gate': this.state.free = m.v; if (!this.state.judged) for (const c of this.clips) if (!c.auto) c.voices?.forEach(v => { v.to = m.v; v.sp = m.v ? OPEN : SHUT; }); break;
      case 'whammy': this.bend.to = m.v; break;
      case 'fx': this.fx = m.v; break;
      case 'clear': this.wipe = { f: this.map.last.f0, old: new Set([...this.clips, ...(this.wipe?.old || [])]), drops: this.wipe?.drops || [] }; this.fxOf = null; this.state.trust = true; this.state.last = -1; this.state.free = 1; this.bend.to = 0; break;
    }
  }
  /** A stop fades out first: what was playing goes, with its buffers, once the transport has stood still. */
  wipe = null; #wiped() { const { old, drops } = this.wipe; this.wipe = null; this.clips = this.clips.filter(c => !old.has(c)); this.onfree(drops); }
  onfree = (ids) => { for (const id of ids) this.drop(id); };
  /** Takes a buffer out and returns it, so its memory can be released elsewhere than on the audio thread. */
  drop(id) { if (this.wipe) { this.wipe.drops.push(id); return null; } const b = this.bufs.get(id); this.bufs.delete(id); return b; }
  f = 0;
  #wake(c) { if (c.voices) return true; const b = this.bufs.get(c.buf); if (!b) { return false; } c.state ??= new Uint8Array(c.notes); c.voices = b.voices.map(v => new Voice(c, v)); return true; }
  #transport(f) { const a = this.map.segs; let i = a.length - 1; while (i > 0 && a[i].f0 > f) i--; const s = a[i], nx = a[i + 1], pv = a[i - 1]; if (!s.on) return 0; let g = 1; if (s.jump || (pv && !pv.on)) g = smooth((f - s.f0) / FADE_IN); if (nx && (nx.jump || !nx.on)) g *= smooth((nx.f0 - f) / FADE_OUT); if (s.fade) g *= smooth((Timeline.raw(s, f) - s.fade[0]) / (s.fade[1] - s.fade[0])); return g; }
  /** Renders frames f .. f+127. lead receives the player's guitar in mono, shim its octave, for the Villainy sends. */
  process(f, outL, outR, lead, shim) {
    this.f = f; if (this.wipe && f >= this.wipe.f) this.#wiped(); const old = this.wipe?.old, { map, bl, br, ql, qr, xl, xr, wl, wr, amp, mono, state: st, bend } = this, t0 = this.#transport(f), t1 = this.#transport(f + Q); bl.fill(0); br.fill(0); ql.fill(0); qr.fill(0); xl.fill(0); xr.fill(0); wl.fill(0); wr.fill(0); map.prune(f - 65536);
    if (t0 > 0 || t1 > 0) {
      const p = Math.round(map.pos(f)); for (let i = 0; i < Q; i++) { amp[i] = t0 + (t1 - t0) * i / Q; }
      for (let i = 0; i < Q; i++) { bend.v += (bend.to - bend.v) * .0016; if (bend.v < .003 && !bend.to) { st.slip[i] = 0; bend.v = 0; continue; } bend.ph += 5.6 / SR; if (bend.ph > 1) bend.ph -= 1; const semis = bend.v * (1.9 + .44 * (1 - Math.cos(2 * Math.PI * bend.ph))); st.slip[i] = 1 - Math.exp(-semis * .057762265); }
      for (const c of this.clips) {
        if (p + Q <= c.from) break; if (p >= c.to || old && !old.has(c)) continue; if (c.lead) { if (!this.#wake(c)) { this.lost++; continue; } if (c.fx && this.fxOf !== c.id && p + Q > c.at) { this.fxOf = c.id; this.space.set(c.fx); } const l = c.raw ? wl : ql, r = c.raw ? wr : qr; for (const v of c.voices) v.run(p - c.at, Q, l, r, st, amp); continue; }
        const b = this.bufs.get(c.buf); if (!b) { this.lost++; continue; } const { L, R } = b, l = c.raw ? xl : bl, r = c.raw ? xr : br, o = p - c.at, a = Math.max(0, -o, c.from - p), z = Math.min(Q, L.length - o, c.to - p), fi = c.in || 0, fo = c.out || 0, g = c.gain ?? 1;
        for (let i = a; i < z; i++) { let e = amp[i] * g; if (fi && p + i < c.from + fi) e *= smooth((p + i - c.from) / fi); if (fo && p + i > c.to - fo) e *= smooth((c.to - p - i) / fo); l[i] += L[o + i] * e; r[i] += R[o + i] * e; }
      }
    }
    for (let i = 0; i < Q; i++) { mono[i] = (ql[i] + qr[i]) * .5 * this.bus.input * this.bus.drive + (wl[i] + wr[i]) * .5; bl[i] += ql[i]; br[i] += qr[i]; } this.space.run(ql, qr, bl, br, Q); this.bus.run(bl, br, Q);
    if (lead) lead.set(mono); if (shim) { if (this.fx) this.oct.run(mono, shim, Q); else shim.fill(0); }
    for (let i = 0; i < Q; i++) { outL[i] = bl[i] + xl[i] + wl[i]; outR[i] = br[i] + xr[i] + wr[i]; }
  }
  /** Clips that can no longer be heard, even after a short rewind. */
  prune(f, keep = SR * 5) { const p = this.map.pos(f) - keep; if (this.clips.length && this.clips.some(c => c.to < p)) this.clips = this.clips.filter(c => c.to >= p); }
}
