import { STAR } from './constants.js';
/** Star power. Phrases and whammied phrase sustains fill it, half a meter arms it, eight bars drain it. */
export class Villainy {
  constructor(s) { this.s = s; this.phrases = []; this.reset(); }
  reset() { this.meter = Math.min(1, this.s.tuning.starStart); this.active = false; this.ready = this.meter >= STAR.ready; this.whammyT = -9; this.anchor = 0; this.deployed = 0; this.earned = 0; this.time = 0; this.whammied = 0; this.ok = 0; this.lost = 0; this.open = -1; }
  rockGain() { return this.active ? STAR.rockGain : 1; }
  rockLoss() { return this.active ? STAR.rockLoss : 1; }
  gain(x, t) {
    const s = this.s; if (s.modRules.noVillainy || !(x > 0)) return; x *= s.tuning.starGain;
    if (s.link?.starGain) { s.link.starGain(s, x, t); return; }
    this.earned += x; this.setMeter(this.meter + x, t);
  }
  setMeter(v, t) {
    this.meter = v < 0 ? 0 : v > 1 ? 1 : v; const ready = !this.active && this.meter >= STAR.ready - 1e-9;
    if (ready && !this.ready) this.s.emit('starReady', { meter: this.meter }, t); this.ready = ready;
  }
  deploy(t) {
    const s = this.s; if (this.active || s.modRules.noVillainy) return false;
    if (s.link?.starDeploy) return s.link.starDeploy(s, t);
    if (this.meter < STAR.ready - 1e-9) return false; this.begin(t); return true;
  }
  begin(t) { const s = this.s; if (this.active) return; this.active = true; this.ready = false; this.deployed++; s.emit('starOn', { meter: this.meter }, t); s.fx.purge(t); s.refreshMult(t); }
  end(t) { const s = this.s; if (!this.active) return; this.active = false; this.setMeter(this.meter, t); s.emit('starOff', {}, t); s.refreshMult(t); }
  /** Whammy only counts while the bar is really moving. */
  whammy(v, t) { if (Math.abs(v - this.anchor) >= .05) { this.anchor = v; this.whammyT = t; } }
  tick(t, beats, dt) {
    const s = this.s; if (this.open >= 0) this.finish(this.open, t);
    if (t - this.whammyT < STAR.whammyHold && s.judge.holds.length && !s.modRules.noVillainy) {
      for (const h of s.judge.holds) if (h.ph >= 0 && h.relT < 0 && !h.auto && !this.phrases[h.ph].broken) { this.whammied += dt; this.gain(STAR.whammyPerBeat * beats * s.tuning.whammyGain, t); break; }
    }
    if (!this.active) return; if (!s.done) this.time += dt;
    if (s.link?.starGain) return;   // a shared meter is drained by its owner
    this.setMeter(this.meter - beats / (STAR.bars * s.tempo.perBar) * s.tuning.starDrain, t);
    if (this.meter <= 0) this.end(t);
  }
  // ---- phrases ----
  addPhrase(i) { this.phrases[i] ??= { left: 0, total: 0, broken: false, done: false }; }
  onHit(n, t) {
    if (n.ph < 0) return; const p = this.phrases[n.ph]; p.left--; if (p.left <= 0) this.finish(n.ph, t);
  }
  /** All known notes of phrase i were hit. A live chart may still be writing it, then this waits. */
  finish(i, t) {
    const p = this.phrases[i], c = this.s.chart; if (p.left > 0 || p.broken || p.done) return; if (this.s.live && c.duration < c.phrases[i].end - .01) { this.open = i; return; }
    this.open = -1; p.done = true; this.ok++; this.gain(STAR.phrase, t); this.s.emit('phrase', { index: i, ok: true }, t);
  }
  onMiss(n, t) {
    if (n.ph < 0) return; const p = this.phrases[n.ph]; p.left--; if (p.broken || p.done) return;
    p.broken = true; this.lost++; const i = n.ph, notes = this.s.notes;
    for (let k = this.s.front; k < notes.length && notes[k].ph <= i; k++) if (notes[k].ph === i) notes[k].phrase = -1;   // the highway stops dressing them up
    n.phrase = -1; this.s.emit('phrase', { index: i, ok: false }, t);
  }
}
