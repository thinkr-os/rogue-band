/** Tick <-> seconds for a piecewise constant tempo map. */
export class TempoMap {
  /** @param {number} resolution ticks per quarter @param {{tick:number,bpm:number}[]} tempos */
  constructor(resolution, tempos) {
    this.res = resolution; const m = new Map([[0, 120]]); for (const t of [...tempos].sort((a, b) => a.tick - b.tick)) if (t.bpm > 0) m.set(Math.max(0, t.tick), t.bpm);
    let at = 0, prev = null; this.map = [...m].sort((a, b) => a[0] - b[0]).map(([tick, bpm]) => { if (prev) at += (tick - prev.tick) * 60 / (prev.bpm * resolution); prev = { tick, bpm, at }; return prev; });
  }
  #find(key, x) { const a = this.map; let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m][key] <= x) lo = m + 1; else hi = m; } return a[Math.max(0, lo - 1)]; }
  time(tick) { const s = this.#find('tick', tick); return s.at + (tick - s.tick) * 60 / (s.bpm * this.res); }
  tick(time) { const s = this.#find('at', time); return s.tick + (time - s.at) * s.bpm * this.res / 60; }
  /** Tempo that covers the most seconds between tick 0 and endTick, averaged over its near neighbours. */
  mainBpm(endTick) {
    const sum = new Map();
    this.map.forEach((s, i) => { const d = (Math.min(this.map[i + 1]?.tick ?? endTick, endTick) - s.tick) * 60 / (s.bpm * this.res); if (d <= 0) return; const k = Math.round(s.bpm), v = sum.get(k) || { sec: 0, w: 0 }; v.sec += d; v.w += d * s.bpm; sum.set(k, v); });
    let best = null; for (const v of sum.values()) if (!best || v.sec > best.sec) best = v; return best ? best.w / best.sec : this.map[0].bpm;
  }
}
