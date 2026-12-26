const N = 2048, RANGE = [[28, 150], [260, 3200], [4800, 14500]];
/**
 * Live energy for the visuals. Each band rides its own slowly forgetting peak, so quiet and loud masters both fill 0..1,
 * rises are instant and falls take about a tenth of a second. The analysis window is centred about as far back as the output latency,
 * so what is read now is what is heard now.
 */
export class Bands {
  constructor(ctx, node) { this.ctx = ctx; this.a = ctx.createAnalyser(); this.a.fftSize = N; this.a.smoothingTimeConstant = 0; node.connect(this.a); this.db = new Float32Array(N / 2); this.bins = RANGE.map(([a, b]) => [Math.max(1, Math.round(a * N / ctx.sampleRate)), Math.round(b * N / ctx.sampleRate)]); this.top = [.02, .02, .02, .02]; this.v = { bass: 0, mid: 0, high: 0, rms: 0 }; this.t = -1; this.raw = new Float64Array(4); }
  read() {
    const t = this.ctx.currentTime, dt = t - this.t; if (dt < .004) return this.v; this.t = t; const { db, raw, top, v } = this; this.a.getFloatFrequencyData(db); let all = 0;
    for (let k = 0; k < 3; k++) { const [a, b] = this.bins[k]; let s = 0; for (let i = a; i < b; i++) { const d = db[i]; if (d > -110) s += Math.exp(d * .2302585); } raw[k] = Math.sqrt(s); all += s; } raw[3] = Math.sqrt(all);
    const step = Math.min(dt, .1), fall = Math.exp(-step / .11), forget = Math.exp(-step / 9); let i = 0;
    for (const key in v) { const x = raw[i]; top[i] = Math.max(x, .012, top[i] * forget); const y = Math.min(1, (x / top[i]) ** 1.25); v[key] = y > v[key] ? y : y + (v[key] - y) * fall; if (v[key] < .001) v[key] = 0; i++; } return v;
  }
}
