/**
 * Two speeds. The highway is what the player reads, so it is drawn at every refresh of the display, whatever that costs the rest. The stage behind
 * it is one long job cut into slices (stage updates, lights, G-buffer, light transport, resolve) that are spread evenly over K refreshes; its picture
 * changes hands only when it is complete. K is the smallest number of refreshes that leaves every one of them enough room, so on a 60 Hz display, or
 * on a very fast machine, the stage runs at the full rate too.
 */
const KEYS = ['dt', 'events', 'onBeat', 'onBar'];
/** What happened since the stage last looked: time adds up, beats and events are kept. */
export class Backlog {
  constructor() { this.dt = 0; this.events = []; this.onBeat = this.onBar = false; this.show = {}; }
  add(show) { if (!show) return; this.dt += show.dt || 0; if (show.events?.length) this.events.push(...show.events); this.onBeat ||= !!show.onBeat; this.onBar ||= !!show.onBar; }
  /** A still copy of the show for one stage job, so all of its slices see the same moment. */
  take(show) {
    const s = this.show; if (show) for (const k in show) if (!KEYS.includes(k)) s[k] = show[k]; s.dt = Math.min(.1, this.dt); s.events = this.events; s.onBeat = this.onBeat; s.onBar = this.onBar; this.dt = 0; this.events = []; this.onBeat = this.onBar = false; return s;
  }
}

/** Splits slices (in order) into k groups with the smallest possible worst group. cost(i) in shares of a refresh. Returns the group of every slice. */
export function partition(costs, k) {
  const n = costs.length, sum = [0]; for (const c of costs) sum.push(sum.at(-1) + c); k = Math.max(1, Math.min(k, n)); const best = [sum.slice()], cut = [];
  for (let g = 1; g < k; g++) { const row = [0], at = [0]; for (let i = 1; i <= n; i++) { let v = Infinity, w = 0; for (let j = 0; j < i; j++) { const x = Math.max(best[g - 1][j], sum[i] - sum[j]); if (x < v) { v = x; w = j; } } row.push(v); at.push(w); } best.push(row); cut.push(at); }
  const out = new Array(n).fill(0); let i = n; for (let g = k - 1; g > 0; g--) { const j = cut[g - 1][i]; for (let q = j; q < i; q++) out[q] = g; i = j; } return { groups: out, worst: best[k - 1][n] };
}

export class Pacer {
  constructor() { this.cpu = new Map(); this.gpu = new Map(); this.order = []; this.plan = new Map(); this.k = 1; this.fixed = 1.5; this.reserve = .2; this.jobs = 0; this.easy = 0; this.miss = 0; this.worst = 0; this.iv = 0; this.trial = null; this.rest_ = 0; }
  /** A slice took `ms` on the main thread. Follows a rise quickly and a single spike hardly at all. */
  took(name, ms) { const a = this.cpu.get(name); this.cpu.set(name, a === undefined ? ms : a + (Math.min(ms, a * 3 + .3) - a) * .08); }
  /** The whole refresh except the stage slices: game, highway, final picture. */
  rest(ms) { this.fixed += (Math.min(ms, 8) - this.fixed) * .04; }
  /** One displayed frame took `raw` s at a display interval of `iv` ms. */
  shown(raw, iv) { this.miss += ((raw * 1000 > iv * 1.6 ? 1 : 0) - this.miss) * .01; this.iv = this.iv ? this.iv + (Math.min(100, raw * 1000) - this.iv) * .02 : iv; }
  /**
   * Refreshes are missed although the sums add up: leave the browser more room, and keep that only if it helps. When something else holds the display up
   * (the graphics card, another program), a slower stage would cost looks and gain nothing.
   */
  #listen() {
    const t = this.trial; if (this.rest_ > 0) { this.rest_--; return; }
    if (t) { if (++t.n < 14) return; const better = this.miss < t.miss * .75; this.trial = null; if (!better) { this.reserve = t.from; this.rest_ = 160; return; } }
    if (this.miss > .05 && this.reserve < .42) { this.trial = { from: this.reserve, miss: this.miss, n: 0 }; this.reserve = Math.min(.42, this.reserve + .16); } else if (this.miss < .015) this.reserve = Math.max(.2, this.reserve - .004);
  }
  /** Main-thread ms the stage may take from one refresh of `iv` ms. */
  room(iv) { return Math.max(iv * .16, iv * (1 - this.reserve) - this.fixed); }
  /** After every job: how many refreshes the next one gets, and which slice goes where. gpuFull: the GPU is too slow even at the smallest picture. */
  next(order, iv, { gpuFull = false, max = 6 } = {}) {
    this.jobs++; const same = order.length === this.order.length && order.every((n, i) => n === this.order[i]); this.order = order; if (same && this.jobs % 12) return this.k;
    this.#listen(); if (this.iv) max = Math.max(1, Math.min(max, Math.floor(1000 / this.iv / 38))); // the stage never falls below about 38 pictures a second, however few refreshes there really are
    const room = this.room(iv), share = order.map(n => Math.max((this.cpu.get(n) ?? 0) / room, (this.gpu.get(n) ?? 0) / (iv * .7))), cpuShare = order.map(n => (this.cpu.get(n) ?? 0) / room), fits = (k, lim) => partition(cpuShare, k).worst <= lim;
    let k = 1; while (k < max && !fits(k, 1)) k++; if (gpuFull && k < max) k = Math.max(k, Math.min(max, this.k + 1));
    if (k > this.k) { this.k = k; this.easy = 0; } else if (k < this.k && fits(k, .88) && !gpuFull) { if (++this.easy > 8) { this.k = k; this.easy = 0; } } else this.easy = 0; // up at once, down only after a while: a stage that keeps changing its rate looks worse than a slow one
    this.k = Math.min(this.k, max); const p = partition(share, this.k); this.plan.clear(); order.forEach((n, i) => this.plan.set(n, p.groups[i])); this.worst = p.worst; return this.k;
  }
  /** GPU ms of the busiest refresh, given `each` ms for what is drawn at every one of them. */
  peak(each) { const a = new Array(this.k).fill(each); for (const n of this.order) a[Math.min(this.k - 1, this.plan.get(n) ?? 0)] += this.gpu.get(n) ?? 0; return Math.max(...a); }
  report() { const r = (x) => +x.toFixed(2); return { refreshesPerStage: this.k, fixed: r(this.fixed), reserve: r(this.reserve), missed: r(this.miss), slices: Object.fromEntries(this.order.map(n => [n, [this.plan.get(n) ?? 0, r(this.cpu.get(n) ?? 0), r(this.gpu.get(n) ?? 0)]])) }; }
}
