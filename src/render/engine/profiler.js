import { GPUTimer } from 'three/webgpu';
/**
 * GPU cost of a frame, per pass and in total. The main thread submits pass by pass, so the span from first to last timestamp mostly shows how
 * fast the CPU was; what counts for dynamic resolution is the time the GPU was busy. A timer that collects the interval of every pass gives both
 * the busy time (gaps left out, overlaps counted once) and the breakdown. WebGL only has the span.
 */
export class SpanTimer {
  #open = 0;
  constructor(pool) { this.pool = pool; this.issued = 0; this.ended = false; this.lost = false; this.spans = []; this.marks = []; this.elapsed = 0; this.at = 0n; this.promise = new Promise(f => { this.resolve = f; }); pool.timers.add(this); }
  // the pool widens [begin, finish] pass by pass; answering null every time makes it hand over each pass instead
  get begin() { return null; } set begin(v) { this.at = v; }
  get finish() { return null; } set finish(v) { this.spans.push([this.at, v]); }
  // a job that is spread over several refreshes has its first passes read back while it still draws, so passes are counted as they are issued, not as they are open
  get pending() { return this.#open; } set pending(v) { if (v > this.#open) this.issued++; this.#open = v; }
  mark(name) { this.marks.push([name, this.issued]); }
  end() { return this.pool.endTimer(this); }
  /** { total, passes } in ms. */
  read() {
    const list = [], passes = {}; let k = 0, last = 0n, total = 0; for (const [name, to] of this.marks) { passes[name] ??= 0; for (; k < to && k < this.spans.length; k++) list.push([...this.spans[k], name]); }
    list.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)); for (const [a, b, name] of list) { const from = a > last ? a : last; if (b > from) { const d = Number(b - from) / 1e6; passes[name] += d; total += d; last = b; } } return { total, passes };
  }
}
const median = (a) => { const b = [...a].sort((x, y) => x - y); return b.length ? b[b.length >> 1] : 0; };
export class Profiler {
  constructor(renderer) {
    this.renderer = renderer; const b = renderer.backend; this.gl = !b.isWebGPUBackend; this.supported = this.gl || !!b.hasFeature?.('timestamp-query'); this.whole = new GPUTimer(renderer); this.samples = []; this.passes = {}; this.busy = 0; this.misses = 0; this.ms = 0; this.span = 0; this.timer = null; this.onSample = null; this.at = ''; this.owner = {}; this.pictures = 0;
  }
  begin() {
    this.on = this.supported && this.busy < 1; this.pictures = 0; if (!this.on) return; this.busy++; this.whole.begin(); const p = this.renderer.backend.timestampQueryPool; this.timer = !this.gl && p?.timers instanceof Set && typeof p.endTimer === 'function' ? new SpanTimer(p) : null;
  }
  /** Everything since the last mark belongs to `name`. */
  mark = (name) => { if (this.on) { this.owner[name] = this.at; this.timer?.mark(name); } };
  /** One picture went to the display. A stage job spans several; what belongs to slice 'each' was drawn for every one of them. */
  shown() { this.pictures++; }
  end(discard = false) {
    if (!this.on) return; this.on = false; const t = this.timer, n = Math.max(1, this.pictures), own = t?.end(); this.whole.end().then(async (m) => {
      if (discard) return;
      if (!m || !(m.delta > 0)) { if (++this.misses > 60 && !this.samples.length) this.supported = false; return; }
      if (own) await own; const r = t && !t.lost ? t.read() : null, ms = r && r.total > 0 ? r.total : m.delta; this.span = m.delta; if (r) for (const k in r.passes) { const a = this.passes[k] ||= []; a.push(this.owner[k] === 'each' ? r.passes[k] / n : r.passes[k]); if (a.length > 90) a.shift(); }
      this.samples.push(ms); if (this.samples.length > 31) this.samples.shift(); this.ms = median(this.samples); this.onSample?.(ms);
    }).catch(() => { }).finally(() => { this.busy--; });
  }
  /** GPU ms per slice of the stage; 'each' is the share of every single refresh. */
  groups() { const o = {}; for (const k in this.passes) { const s = this.owner[k]; o[s] = (o[s] || 0) + median(this.passes[k]); } return o; }
  /** Medians in ms: every pass, total (GPU busy) and span (first to last command, waiting included). */
  report() { const o = {}; for (const k in this.passes) o[k] = +median(this.passes[k]).toFixed(3); o.total = +this.ms.toFixed(3); o.span = +this.span.toFixed(3); return o; }
}
/**
 * Dynamic resolution: a slow, quantised controller. Steps stay under 2.5 % so the temporal upscaler hides them, and the dead band stops hunting.
 * `base` is the frame budget at the display's rate. When even the smallest scale cannot meet it, the target drops to 2/3 and then 1/2 of that rate:
 * a sharp picture at 117 fps beats a blurred one at 120. `over` counts how long the smallest scale has been too slow.
 */
export class ScaleController {
  constructor() { this.scale = 1; this.min = .5; this.max = 1; this.base = 6; this.slack = 1; this.a = []; this.over = 0; this.easy = 0; }
  get budget() { return this.base * this.slack; }
  reset() { this.a.length = 0; this.over = this.easy = 0; this.slack = 1; }
  sample(ms) {
    const a = this.a; a.push(ms); if (a.length < 9) return false; a.sort((x, y) => x - y); const m = a[4], hi = a[7], B = this.budget; a.length = 0; let s = this.scale;
    if (m > B) s *= Math.max(.94, 1 - (m / B - 1) * .35 - .006); else if (hi < B * .86) s *= Math.min(1.02, 1 + (B * .93 / m - 1) * .2);
    s = Math.max(this.min, Math.min(this.max, s)); this.over = m > B * 1.1 && s <= this.min + 1e-3 ? this.over + 1 : 0; if (this.over > 20 && this.slack < 2) { this.slack += .5; this.over = 0; }
    this.easy = this.slack > 1 && hi < this.base * (this.slack - .5) * .8 ? this.easy + 1 : 0; if (this.easy > 40) { this.slack -= .5; this.easy = 0; }
    const ch = Math.abs(s - this.scale) > .002; if (ch) this.scale = s; return ch;
  }
}
