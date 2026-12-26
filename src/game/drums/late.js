import { KICK } from '../../drums/lanes.js';
import { lowerBound } from '../notes.js';
import { laneOf } from './notes.js';
/**
 * How late a camera drummer's hits really arrive, learned from the song itself. The soundcheck measures the same thing, but a minute with half the hits unseen, or a headphone
 * swapped since, leaves a wrong number behind, and then every hit is judged beside its note. Each hit votes for all delays that would put it on a note of its kind; wrong delays
 * scatter, the true one piles up. A song with even notes has several piles: the one nearest to what is already believed wins.
 */
const FROM = -.12, STEP = .01, N = 54, WIDE = 3, FADE = .985, ENOUGH = 14, TRUST = .16, USUAL = .09;     // USUAL: a camera without a measurement is about this late
export class Late {
  /** ms: what is believed now. */
  constructor(ms = 0) { this.ms = this.start = Number.isFinite(ms) ? ms : 0; this.votes = new Float64Array(N); this.hits = 0; this.moved = false; }
  /** t: chart time of a hit without any correction. True when the belief has changed. */
  hit(t, lane, notes, rate = 1) {
    const kick = lane === KICK, near = [], v = this.votes; for (let i = lowerBound(notes, t - (FROM + N * STEP) * rate); i < notes.length && notes[i].t <= t - FROM * rate; i++) if ((laneOf(notes[i]) === KICK) === kick) near.push((t - notes[i].t) / rate, laneOf(notes[i]) === lane ? 1 : .4);
    if (!near.length) return false; for (let i = 0; i < N; i++) v[i] *= FADE; this.hits++;
    for (let k = 0; k < near.length; k += 2) { const at = (near[k] - FROM) / STEP; for (let i = Math.max(0, Math.ceil(at - 2 * WIDE)); i <= Math.min(N - 1, at + 2 * WIDE); i++) v[i] += near[k + 1] * Math.exp(-.5 * ((i - at) / WIDE) ** 2); }
    return this.hits >= ENOUGH && this.hits % 4 === 0 && this.#think();
  }
  #think() {
    const v = this.votes, mid = Math.max(USUAL, this.ms / 1000), like = (i) => (FROM + i * STEP < 0 ? .55 : 1) * Math.exp(-.5 * ((FROM + i * STEP - mid) / TRUST) ** 2); let best = 0, top = -1, sum = 0; for (let i = 0; i < N; i++) { const x = v[i] * like(i); sum += v[i]; if (x > top) { top = x; best = i; } }
    const here = v[Math.max(0, Math.min(N - 1, Math.round((this.ms / 1000 - FROM) / STEP)))]; if (v[best] < 2.1 * sum / N || v[best] < 1.12 * here) return false;      // no pile worth the name, or the belief is as good
    let a = 0, b = 0; for (let i = Math.max(0, best - WIDE); i <= Math.min(N - 1, best + WIDE); i++) { a += v[i] * i; b += v[i]; } const ms = (FROM + a / b * STEP) * 1000; if (Math.abs(ms - this.ms) < 6) return false; this.ms = ms; this.moved = true; return true;
  }
}
