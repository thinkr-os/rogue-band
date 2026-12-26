// What kind of drums does this song have? Listens to a stretch of the song around its own drum hits and answers with numbers, from which a kit is built that could have been in the room.
import { RFFT, hann } from '../../core/fft.js';
import { clamp } from '../../core/math.js';
import { KICK, SNARE } from '../lanes.js';
import { KITS, blend } from './kits.js';

const N = 2048, ss = (x, a, b) => { const u = clamp((x - a) / (b - a)); return u * u * (3 - 2 * u); }, dB = (x) => 10 * Math.log10(x + 1e-12), median = (a) => a.length ? [...a].sort((x, y) => x - y)[a.length >> 1] : 0;
/** Seconds of the song worth listening to: up to 32 from the first third on, where the band is usually complete. */
export const excerpt = (duration) => { const len = Math.min(32, duration), from = Math.max(0, Math.min(duration - len, duration * .33)); return [from, from + len]; };
/**
 * channels: the excerpt, t0: song second of its first sample. hits: [{t, lane}] of the song's own drum part when there is a chart, else they are found here.
 * @returns traits: small plain object, worth keeping next to the chart.
 */
export function characterOf({ channels, sampleRate }, { t0 = 0, bpm = 120, hits = [] } = {}) {
  const [l, r = l] = channels, hop = Math.round(sampleRate * .008), n = Math.floor((l.length - N) / hop); if (n < 60) return null;
  const f = new RFFT(N), w = hann(N), y = new Float32Array(N), m = new Float32Array(f.bins), P = new Float32Array(n * f.bins), hz = sampleRate / N, bin = (x) => Math.round(x / hz), T = (i) => t0 + (i * hop + N / 2) / sampleRate, at = (t) => Math.round(((t - t0) * sampleRate - N / 2) / hop);
  for (let i = 0; i < n; i++) { for (let k = 0, o = i * hop; k < N; k++) y[k] = (l[o + k] + r[o + k]) * .5 * w[k]; f.magnitude(y, m); for (let k = 0; k < f.bins; k++) P[i * f.bins + k] = m[k] * m[k]; }
  const band = (a, b) => { const o = new Float32Array(n), k0 = bin(a), k1 = Math.max(k0 + 1, bin(b)); for (let i = 0; i < n; i++) { let s = 0; for (let k = k0; k < k1; k++) s += P[i * f.bins + k]; o[i] = s; } return o; }, total = (x) => x.reduce((s, v) => s + v, 0) / n;
  const low = band(35, 115), mids = band(350, 1500), snap = band(1500, 6000), air = band(7000, Math.min(15000, sampleRate * .45));
  // the drums' own moments
  const rises = (x, gap = 14) => { const o = []; for (let i = 3; i < n - 45; i++) { const d = dB(x[i + 1] + 1e-9) - dB(x[i - 3] + 1e-9); let top = true; for (let k = -3; k <= 3 && top; k++) if (i + k > 2) top = dB(x[i + k + 1] + 1e-9) - dB(x[i + k - 3] + 1e-9) <= d; if (top && d > 3 && (!o.length || i - o.at(-1)[0] > gap)) o.push([i, d]); } return o; };
  const near = (lane, x) => hits.filter(h => h.lane === lane).map(h => at(h.t)).filter(i => i > 6 && i < n - 45).map(i => { let b = i, g = -1; for (let k = -3; k <= 3; k++) { const d = x[i + k + 1] - x[i + k - 2]; if (d > g) { g = d; b = i + k; } } return b; });
  const best = (list, k) => list.sort((a, b) => b[1] - a[1]).slice(0, k).map(a => a[0]), kicks = near(KICK, low), snares = near(SNARE, snap); if (kicks.length < 6) kicks.push(...best(rises(low), 50)); if (snares.length < 6) snares.push(...best(rises(snap, 30), 40));
  // spectrum a hit adds to what was there before, middle of all hits, so other instruments drop out
  const added = (list, a, b, k0, k1) => { const o = []; for (let k = bin(k0); k <= bin(k1); k++) o.push([k * hz, median(list.map(i => { let s = 0, p = 0; for (let j = a; j < b; j++) s += P[(i + j) * f.bins + k]; for (let j = -6; j < -2; j++) p += P[(i + j) * f.bins + k]; return Math.max(0, s / (b - a) - p / 4); }))]); return o; };
  const peakOf = (s, step = hz) => { let i = 0; s.forEach((x, k) => { if (x[1] > s[i][1]) i = k; }); const [a, b, c] = [s[i - 1]?.[1] ?? 0, s[i][1], s[i + 1]?.[1] ?? 0], d = a - 2 * b + c; return b > 0 ? s[i][0] + (d ? .5 * (a - c) / d : 0) * step : 0; };
  /** Seconds until what a hit added has fallen by 10 dB. */
  const tail = (list, x) => median(list.map(i => { const p = (x[i - 5] + x[i - 4] + x[i - 3]) / 3; let top = 0, j0 = 0; for (let j = 0; j < 6; j++) if (x[i + j] > top) { top = x[i + j]; j0 = j; } for (let j = j0; j < 44; j++) if (x[i + j] - p < (top - p) * .1) return (j - j0) * .008; return .36; }));
  // the cellar needs a finer look: 3 kHz copy, 3 Hz per line
  const D = Math.round(sampleRate / 3000), rate = sampleRate / D, M = 1024, d = new Float32Array(Math.floor(l.length / D)); for (let i = 0; i < d.length; i++) { let q = 0; for (let k = 0, o = i * D; k < D; k++) q += l[o + k] + r[o + k]; d[i] = q / D / 2; }
  const g = new RFFT(M), z = new Float32Array(M), q = new Float32Array(g.bins), lineHz = rate / M, lines = (a, b, S) => { let e = 0; for (let k = Math.round(a / lineHz); k < b / lineHz; k++) e += S[k]; return e; }, look = (o, len) => { z.fill(0); for (let k = 0; k < len; k++) z[k] = (d[o + k] || 0) * (.5 - .5 * Math.cos(2 * Math.PI * k / len)); g.magnitude(z, q); return q.map(v => v * v); };
  const all = new Float64Array(g.bins); for (let o = 0; o + M < d.length; o += M) { const S = look(o, M); for (let k = 0; k < g.bins; k++) all[k] += S[k]; } const deep = lines(28, 62, all), punch = lines(62, 130, all), bass = lines(28, 130, all), voice = lines(300, 1400, all);
  const W = Math.round(rate * .13), added2 = kicks.map(i => { const o = Math.round((i * hop + N / 2) / D + rate * .012), a = look(o, W), b = look(Math.max(0, o - W - Math.round(rate * .03)), W); return a.map((v, k) => Math.max(0, v - b[k])); }), line = (k) => median(added2.map(a => a[k])), thump = []; for (let k = Math.round(36 / lineHz); k <= 100 / lineHz; k++) thump.push([k * lineHz, line(k)]);
  const fill = median(Array.from(mids)) / (total(mids) + 1e-12);   // guitars hold on between the hits, a beat does not
  return {
    v: 1, bpm: Math.round(bpm), kickF: Math.round(peakOf(thump, lineHz)), kickTail: +tail(kicks, low).toFixed(3), snareF: Math.round(peakOf(added(snares, 1, 5, 140, 290))), snareTail: +tail(snares, snap).toFixed(3),
    sub: +(dB(deep) - dB(punch)).toFixed(1), bass: +(dB(bass) - dB(voice)).toFixed(1), air: +(dB(total(air)) - dB(total(snap))).toFixed(1), wall: +fill.toFixed(2), dirt: +(dB(total(mids)) - dB(total(snap) + total(air))).toFixed(1),
  };
}
/** Without a song to listen to: only the tempo is known. */
export const guess = (bpm = 120) => ({ v: 1, bpm, kickF: 0, kickTail: .12, snareF: 0, snareTail: .1, sub: -4, bass: 2, air: -8, wall: .7, dirt: 3 });
/** How much of each kit is in a song. c.kit: what the drum chart heard (chart.drums.kit). '808' and 'acoustic' are strong hints, 'electronic' it also says of a rock song with a clap in it. */
export function weightsOf(c) {
  const machine = ss(c.sub, -3.5, 4) * .6 + ss(c.bass, 3, 9) * .4 - ss(c.wall, .72, .95) * .6, rough = ss(c.dirt, 5, 12) * ss(-c.air, 7, 14), big = ss(c.wall, .45, .85) * .8 + ss(c.snareTail, .1, .22) * .4; const e = clamp(machine + ({ 808: .55, acoustic: -.45 }[c.kit] || 0)), g = clamp(rough) * (1 - e), k = clamp(big) * (1 - e) * (1 - g); return { 808: e, garage: g, rock: k, house: Math.max(.15, 1 - e - g - k) };
}
/** Traits to a kit in the shape of kits.js. */
export function kitFor(c) {
  if (!c) return structuredClone(KITS.house); const w = weightsOf(c), p = blend(w), beat = 60 / clamp(c.bpm || 120, 60, 220), room = clamp((beat / .5) ** .6, .6, 1.25), bright = 2 ** clamp((c.air + 8) / 14, -.5, .4);
  if (c.kickF >= 40 && c.kickF <= 78) p.kick.f = p.kick.f * .4 + Math.min(68, c.kickF) * .6; if (c.snareF >= 158 && c.snareF <= 285) p.snare.f = p.snare.f * .5 + c.snareF * .5;
  p.kick.decay = clamp(p.kick.decay * clamp(c.kickTail / .13, .8, 1.5), .045, .22) * Math.min(1, room); p.snare.wires *= clamp(c.snareTail / .11, .75, 1.35) * room; p.room.time *= room * clamp(c.snareTail / .1, .8, 1.4); p.crash.decay *= room; p.tom.decay *= Math.min(1.1, room); p.floor.decay *= Math.min(1.1, room);
  p.snare.air *= bright; p.hat.lo *= bright ** .5; p.crash.bright *= bright; p.kick.clickF *= bright ** .7; return p;
}
