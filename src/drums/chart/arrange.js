import { CRASH, DRUM_PADS, FLOOR, HAT, KICK, SNARE, TOM } from '../lanes.js';
import { LIMITS, stick } from './hands.js';
import { B, F, H, K, P, S, T, TPB, X } from './listen.js';

export const DIFFS = ['beginner', 'easy', 'medium', 'hard', 'expert'];
/**
 * How much of the drummer's part each difficulty keeps. Shortest gaps per voice in seconds (0 = the voice is not in play), any = between any two
 * movements, steady = pulse of an added hat, crash = between crashes, hands and all = strikes per second a passage may ask for.
 */
export const LEVEL = {
  beginner: { hat: .62, snare: .55, kick: 1.3, tom: 0, perc: 0, crash: 0, any: .4, steady: .9, together: 0, hands: 1.05, all: 1.5 },
  easy: { hat: .44, snare: .4, kick: .5, tom: .4, perc: 0, crash: 3.4, any: .3, steady: .62, together: 0, hands: 2.1, all: 3 },
  medium: { hat: .29, snare: .29, kick: .34, tom: .28, perc: 0, crash: 2.6, any: .19, steady: .45, together: 1, hands: 3.2, all: 4.3 },
  hard: { hat: .195, snare: .165, kick: .265, tom: .165, perc: .3, crash: 1.6, any: .12, steady: .3, together: 2, hands: 4.7, all: 6.3 },
  expert: { hat: .094, snare: .094, kick: .225, tom: .094, perc: .19, crash: .9, any: .09, steady: .28, together: 2, hands: 6.7, all: 8.9 },
};
const met = (tick) => { const q = ((tick % TPB) + TPB) % TPB, b = Math.floor(tick / TPB) & 3; return q === 0 ? (b === 0 ? 1 : b === 2 ? .85 : .74) : q === 12 ? .5 : q === 16 ? .36 : q === 8 ? .3 : q === 6 || q === 18 ? .24 : .08; };
const med = (a) => { if (!a.length) return .5; const s = a.slice().sort((x, y) => x - y); return s[s.length >> 1]; }, clamp = (x, a, b) => x < a ? a : x > b ? b : x;

/**
 * What every difficulty shares: who plays what in each passage, where the backbeat is, where the fills are and which crashes count.
 * live = seconds up to which the music has been heard; a passage that is still running is then judged by the last four bars.
 */
export function castParts({ moments, bars, groups, of }, { sections = [], cues = [], energy, duration, live = 0, ears = false }) {
  const at = bars.map(() => []); for (const m of moments) { m.fill = false; m.back = 0; m.crash = 0; at[m.bar]?.push(m); }
  const eAt = (a, b) => { if (!energy?.values?.length) return .6; const i = clamp(Math.floor(a / energy.hop), 0, energy.values.length - 1), j = clamp(Math.ceil(b / energy.hop), i + 1, energy.values.length); let s = 0; for (let k = i; k < j; k++) s += energy.values[k]; return s / (j - i); };
  const starts = new Set([0]); for (const s of sections) { let b = 0, d = 9; bars.forEach((q, i) => { const x = Math.abs(q.t0 - s.t); if (x < d) { d = x; b = i; } }); if (d < 1.2) starts.add(b); }
  // passages of up to four bars that never cross a section
  const blocks = []; for (let b = 0; b < bars.length;) { let z = b + 1; while (z < bars.length && z - b < 4 && !starts.has(z)) z++; blocks.push({ a: b, z }); b = z; }
  const near = (i, f) => { let s = 0, n = 0; for (let k = Math.max(0, i - 1); k <= Math.min(blocks.length - 1, i + 1); k++) { s += f(blocks[k]) * (k === i ? 2 : 1); n += k === i ? 2 : 1; } return s / n; };
  for (const B0 of blocks) { const n = B0.z - B0.a, c = new Float32Array(8); let reg = 0; for (let b = B0.a; b < B0.z; b++) for (const m of at[b]) for (let q = 0; q < 8; q++) if (m.w[q]) { c[q] += 1 / n; if (q === P && (m.freq?.[P] ?? 0) > .5) reg += 1 / n; } if (live && bars[B0.z - 1].t1 > live) { let len = 0; for (let b = B0.a; b < B0.z; b++) len += (bars[b].t1 - bars[b].t0) / n; const a = Math.max(bars[0].t0, live - 4 * len), k = Math.max(1, (live - a) / len); c.fill(0); reg = 0; for (const m of moments) if (m.t > a && m.t <= live) for (let q = 0; q < 8; q++) if (m.w[q]) { c[q] += 1 / k; if (q === P && (m.freq?.[P] ?? 0) > .5) reg += 1 / k; } } B0.c = c; B0.reg = reg; B0.sec = Math.max(.1, bars[B0.z - 1].t1 - bars[B0.a].t0); B0.bar = B0.sec / n; B0.e = eAt(bars[B0.a].t0, bars[B0.z - 1].t1); }
  blocks.forEach((q, i) => {
    const per = 2 / q.bar, c = q.c;   // counts are judged per two seconds, so that a bar of 70 and one of 140 are treated alike
    q.kick = c[K] * per >= .4 ? K : c[B] * per >= .4 ? B : -1; q.snare = c[S] * per >= .3 ? S : q.reg * per >= .45 && q.reg * per < 3 ? P : -1; q.hats = c[H] * per >= 1.6 || (c[H] * per >= .9 && near(i, z => z.c[H] * 2 / z.bar) >= 1.4);
    q.drums = q.kick === K || q.snare >= 0 || c[H] * per >= 1.6 || c[T] + c[F] >= 1.5; q.follow = !q.drums; q.steady = !q.hats && q.drums && (c[K] + c[S]) * per < 6 && (q.kick === K || q.snare === S) && q.e > .22;
  });
  const blockOf = new Array(bars.length); for (const q of blocks) for (let b = q.a; b < q.z; b++) blockOf[b] = q;
  // backbeat: the snares that carry the song (2: on two and four, or alone in their bar. 1: elsewhere, but in every bar like this one). fills: busy ends of bars that the matching bars do not have
  for (let b = 0; b < bars.length; b++) {
    const l = at[b], q = blockOf[b], sv = q.snare >= 0 ? q.snare : S, sn = l.filter(m => m.w[sv]), top = Math.max(0, ...sn.map(m => m.v[sv])), n = l[0]?.n ?? 1, len = bars[b].n * TPB, lone = sn.length <= 2;
    for (const m of sn) if (m.v[sv] >= top * .6 && (n < 3 || m.freq[sv] >= .5)) m.back = lone || m.tick % (2 * TPB) === TPB ? 2 : n >= 3 && m.freq[sv] >= .7 ? 1 : 0;
    const novel = l.filter(m => m.tick >= len / 2 - 1 && ((m.w[T] || m.w[F]) && (m.freq?.[T] ?? 0) + (m.freq?.[F] ?? 0) < .6 || m.w[S] && n >= 3 && (m.freq?.[S] ?? 0) < .4 || m.roll > 2 && m.w[S])), toms = l.filter(m => m.w[T] || m.w[F]);
    const run = toms.length >= 3 && toms.some((m, i) => i + 2 < toms.length && toms[i + 2].t - m.t < 1.1); if (novel.length >= 2 || (run && toms.at(-1).tick > len / 2)) { const from = Math.min(novel[0]?.tick ?? 1e9, run ? toms[0].tick : 1e9); for (const m of l) if (m.tick >= from) m.fill = true; }
  }
  // crashes: heard ones, plus the first beat of a passage that opens up. A drummer who rides the crash is playing it like a hat.
  const ones = new Map(); for (const s of sections) { const p = sections[sections.indexOf(s) - 1], jump = p ? s.energy - p.energy : 0; if (p && ((s.kind === 'chorus' || s.kind === 'drop') && jump > -.08 && s.energy > .4 || jump > .2)) ones.set(s.t, .55 + Math.max(0, jump)); } for (const c of cues) if ((c.type === 'drop' || c.type === 'hit') && c.strength >= .55) ones.set(c.t, Math.max(.5, c.strength));
  // the ears often call a crash a ride: a ride stroke on beat one with a foot or a hand under it, and no ride pattern within two beats of it, is a crash
  if (ears) { const rides = moments.filter(m => m.ride >= .5); for (const m of rides) if (m.tick <= 0 && !m.w[X] && (m.w[K] || m.w[S]) && rides.filter(r => r !== m && Math.abs(r.k - m.k) <= 2 * TPB).length <= 3) { m.w[X] = m.ride; m.v[X] = Math.max(m.v[X], m.v[H]); } }
  for (const q of blocks) q.crashRide = q.c[X] > 1.6;
  for (const m of moments) if (m.w[X]) { const q = blockOf[m.bar], one = m.tick <= 0; if (q.crashRide && !one) { if (!m.w[H]) { m.w[H] = m.w[X]; m.v[H] = m.v[X]; } continue; } m.crash = m.w[X] * (.55 + .45 * m.v[X]) + (one ? .45 : m.tick % TPB === 0 ? .1 : -.12) + (m.w[K] || m.w[S] ? .1 : 0); }
  for (const [t, s] of ones) { let best = null, d = .14; for (const m of moments) { if (m.t > t + .2) break; const x = Math.abs(m.t - t); if (x < d && (m.w[K] || m.w[B] || m.w[S] || m.w[X])) { d = x; best = m; } } if (best && !blockOf[best.bar].follow) best.crash = Math.max(best.crash, .5 + .5 * Math.min(1, s)); }
  const typical = [K, S, H, T, F, X, P, B].map(q => med(moments.filter(m => m.w[q]).map(m => m.v[q]))); return { blocks, blockOf, at, typical, starts };
}

/** Is this hat on the u-th calmest pulse? 0 everything, 1 eighths (or the swung ones), 2 beats, 3 half bars, 4 bars, 5 nothing. */
const onPulse = (c, u, rank) => { const k = c.m.tick; if (!u || (u < 3 && rank > 2 && c.m.roll)) return true; return u === 1 ? k % 12 === 0 || k % TPB === 16 : u === 2 ? k % TPB === 0 : u === 3 ? k % (2 * TPB) === 0 : u === 4 ? k <= 0 : false; };

/** Accepts candidates best first as long as they keep `gap(candidate)` seconds from what is already in. */
function thin(list, gap, fixed = []) {
  const t = fixed.slice(), keep = []; const pos = (x) => { let a = 0, b = t.length; while (a < b) { const m = (a + b) >> 1; if (t[m] < x) a = m + 1; else b = m; } return a; };
  for (const c of list.slice().sort((a, b) => b.imp - a.imp || a.m.t - b.m.t)) { const i = pos(c.m.t), g = typeof gap === 'function' ? gap(c) : gap; if ((i < t.length && t[i] - c.m.t < g - 1e-4) || (i && c.m.t - t[i - 1] < g - 1e-4)) continue; t.splice(i, 0, c.m.t); keep.push(c); }
  return keep.sort((a, b) => a.m.t - b.m.t);
}

/**
 * One difficulty. song: result of vote(), parts: result of castParts().
 * opts.time(tick) = seconds of a tick, opts.guitar = the guitar chart (rhythm for passages without drums), opts.from / past / state = live: only what
 * comes after `from` is written, `past` are the notes already given out and `state` is where hands and foot are.
 */
export function writeLevel(song, parts, d, { time, guitar, from = -1, to = 1e9, past = [], state = null, beat = .5 } = {}) {
  const Lv = LEVEL[d], Li = LIMITS[d], pads = new Set(DRUM_PADS[d]), rank = DIFFS.indexOf(d), { bars, moments } = song, { blocks, blockOf, typical } = parts, C = [];
  const recent = past.filter(n => n.t > from - 3), was = (...lanes) => recent.filter(n => lanes.includes(31 - Math.clz32(n.lanes))).map(n => n.t);
  // loudness within the voice, seen across the matching bars where there are some, so that the same bar gets the same decision
  const G = song.groups, mean = (m, q) => { if (!(m.n >= 3) || !(m.freq[q] >= .5)) return m.v[q]; const s = G[song.of[m.bar]]?.sum?.get(m.tick); return s?.c[q] ? s.v[q] / s.c[q] : m.v[q]; };
  const rel = (m, q) => clamp(.5 + (mean(m, q) - typical[q]) * .9, 0, 1), rep = (m, q) => m.n >= 3 ? m.freq[q] : .6, vel = (m, q) => clamp(.6 + (m.v[q] - typical[q]) * .6, .32, .79);
  const live = moments.filter(m => m.t > from && m.t <= to && !blockOf[m.bar]?.follow);
  // --- foot
  const foot = []; for (const m of live) { const q = blockOf[m.bar].kick, v = q >= 0 && m.w[q] ? q : m.w[K] ? K : -1; if (v < 0) continue; foot.push({ m, imp: 1.1 * met(m.tick) + .5 * rel(m, v) + .5 * rep(m, v) - (m.fill && rank > 1 && met(m.tick) < .7 ? .5 : 0), vel: Math.max(vel(m, v), m.tick <= 0 ? .7 : 0) }); }
  let kicks = thin(foot.filter(c => rank > 2 || met(c.m.tick) >= (rank === 0 ? .7 : rank === 1 ? .45 : beat > .62 ? .2 : .45) || c.imp > 1.5), Lv.kick, was(KICK));
  // --- hands
  const put = (m, lane, imp, v, voice) => { C.push({ m, lane, imp, vel: v, voice }); };
  for (const m of live) {
    const q = blockOf[m.bar], sv = m.w[S] ? S : q.snare === P && m.w[P] ? P : -1;
    if (sv >= 0) { const ghost = m.v[sv] < .34 && !m.back; if (!ghost || (rank === 4 && m.v[sv] > .2)) put(m, SNARE, (m.back ? m.fill ? 8 : 30 * m.back : 0) + 2 + 2 * met(m.tick) + 1.6 * rel(m, sv) + 1.2 * rep(m, sv) + (m.fill ? 5 : 0) + (m.roll ? 2 : 0), m.roll ? .92 : m.back ? Math.max(.74, vel(m, sv)) : vel(m, sv), 'snare'); }
    if (m.w[T] || m.w[F]) { const low = m.w[F] > m.w[T], v = low ? F : T, lane = low ? (pads.has(FLOOR) ? FLOOR : SNARE) : pads.has(TOM) ? TOM : pads.has(FLOOR) && m.tick % (2 * TPB) >= TPB * 1.5 ? FLOOR : SNARE; if (Lv.tom && !(lane === SNARE && sv >= 0)) put(m, lane, 4.5 + 2 * met(m.tick) + rel(m, v) + (m.fill ? 5 : 0), vel(m, v), 'tom'); }
    if (m.crash >= (rank === 4 ? .6 : rank === 3 ? .72 : .85)) { if (Lv.crash) put(m, CRASH, 12 + 6 * m.crash + (m.tick <= 0 ? 6 : 0), .95, 'crash'); else put(m, HAT, 4.6, .85, 'hat'); }
    if (q.hats && m.w[H] && !(m.fill && rank < 4 && (sv >= 0 || m.w[T] || m.w[F]))) put(m, HAT, .8 + 2.2 * met(m.tick) + .5 * rel(m, H) + .5 * rep(m, H) + (m.open > .5 ? .5 : 0) + (m.roll ? 1.2 : 0), m.roll ? .9 : m.open > .5 ? .82 : vel(m, H) - .08, 'hat');
    if (Lv.perc && m.w[P] && sv !== P && !(m.w[T] || m.w[F]) && (m.n < 3 || m.freq[P] > .5 || m.v[P] > .6)) put(m, TOM, 1.6 + met(m.tick) + rel(m, P), vel(m, P), 'perc');
  }
  // an added steady hand where the song has a beat but no hat: a calm pulse, in time with what is there, and only in bars that are playing
  if (time) for (const q of blocks) {
    if (!q.steady) continue; const one = q.bar / bars[q.a].n, swung = song.triplet > .3, u = [.5, 1, 2, 4].find(x => one * x >= Lv.steady && !(x === .5 && swung)) ?? 4;
    for (let b = q.a; b < q.z; b++) { const l = parts.at[b]; if (!l.some(m => m.w[K] || m.w[S] || m.w[B])) continue; for (let k = 0; k < bars[b].n * TPB; k += u * TPB) { const t = time(bars[b].b0 * TPB + k); if (t <= from || t > to) continue; const m = l.find(x => Math.abs(x.t - t) < .045) || { t, bar: b, tick: k, w: [], v: [] }; if (m.fill || l.some(x => x.fill && x.t < t)) continue; put(m, HAT, .7 + 1.6 * met(k), k % TPB ? .42 : .55, 'steady'); } }
  }
  // a voice is thinned on its own first: that keeps its shape
  const by = (n) => C.filter(c => c.voice === n); let hands = [];
  const sn = by('snare'), run = sn.concat(by('tom')); hands.push(...thin(run, c => c.voice === 'tom' ? Lv.tom : Lv.snare, was(SNARE, TOM, FLOOR))); hands.push(...thin(by('crash'), Lv.crash, was(CRASH))); const cr = new Set(hands.filter(c => c.voice === 'crash').map(c => c.m));
  let hats = thin(by('hat').concat(by('steady')).filter(c => !cr.has(c.m)), Lv.hat, was(HAT)); hands.push(...thin(by('perc'), Lv.perc, was(TOM)));
  // passages that would ask for too much step back to the next calmer pulse as a whole: eighths, quarters, halves. A regular part stays regular
  const lead = new Set(hands.map(c => c.m)), calm = new Map(); for (const q of blocks) {
    const t0 = bars[q.a].t0 - .02, t1 = bars[q.z - 1].t1 - .02, inside = (c) => c.m.t >= t0 && c.m.t < t1, L = Math.max(1, t1 - t0), base = hands.filter(inside).length, k = kicks.filter(inside).length, h = hats.filter(c => inside(c) && (Lv.together || !lead.has(c.m))), room = Math.min(Lv.hands * L - base, Lv.all * L - base - k) + 1;
    let u = 0; while (u < 5 && h.filter(c => onPulse(c, u, rank)).length > room) u++; if (u) calm.set(q, u);
  }
  if (calm.size) hats = hats.filter(c => onPulse(c, calm.get(blockOf[c.m.bar]) ?? 0, rank));
  hands.push(...hats);
  // --- songs and passages without drums: play their rhythm
  if (guitar) { const src = guitar[DIFFS[Math.max(0, rank - 1)]] || [], span = blocks.filter(q => q.follow && q.e > .06).map(q => [bars[q.a].t0, bars[q.z - 1].t1]); if (span.length) followRhythm(src, span, song, rank, pads, { from, to, time }).forEach(c => (c.lane === KICK ? kicks : hands).push(c)); kicks = thin(kicks, Lv.kick, was(KICK)); }
  // --- put together: one moment, at most two hands, and on the easier levels one thing after the other
  const mom = new Map(); for (const c of hands) { const l = mom.get(c.m.t) || mom.set(c.m.t, []).get(c.m.t), i = l.findIndex(x => x.lane === c.lane); if (i < 0) l.push(c); else if (c.imp > l[i].imp) l[i] = c; }
  for (const [t, l] of mom) { l.sort((a, b) => b.imp - a.imp); const two = Lv.together === 2 || (Lv.together === 1 && l.length > 1 && (l[0].m.back || l[0].voice === 'crash') && l[0].lane !== l[1].lane && (l[1].lane === HAT || l[1].lane === SNARE)); l.length = Math.min(l.length, two ? 3 : 1); }
  if (rank < 3) {   // limbs take turns: the kick counts as a movement too
    const all = [...mom].map(([t, l]) => ({ m: { t }, imp: l[0].imp, l, t })), kk = kicks.map(c => ({ m: c.m, imp: 3 + 3 * c.imp + (c.m.tick <= 0 ? 6 : 0), c, t: c.m.t })), one = rank === 0, join = one ? -1 : .001;
    const ok = thin(all.concat(kk.filter(x => one || !mom.has(x.t))), Lv.any, recent.map(n => n.t)); const T2 = new Set(ok.map(x => x.t)); for (const t of [...mom.keys()]) if (!T2.has(t) || (one && ok.some(x => x.t === t && x.c))) mom.delete(t); kicks = one ? ok.filter(x => x.c).map(x => x.c) : kicks.filter(c => T2.has(c.m.t));
  }
  const ms = [...mom].map(([t, notes]) => ({ t, notes })).sort((a, b) => a.t - b.t), r = stick(ms, Li, state), out = [], hold = [];
  ms.forEach((m, i) => m.notes.forEach((c, j) => { const h = r.hands[i][j]; if (h >= 0) { out.push({ t: m.t, lane: c.lane, vel: c.vel }); hold.push(h); } }));
  for (const c of kicks) out.push({ t: c.m.t, lane: KICK, vel: c.vel }); out.sort((a, b) => a.t - b.t || a.lane - b.lane);
  const seen = new Set(), notes = []; for (const n of out) { const t = Math.round(n.t * 1e4) / 1e4, k = t + ':' + n.lane; if (t < 0 || seen.has(k) || !pads.has(n.lane)) continue; seen.add(k); notes.push({ t, dur: 0, lanes: 1 << n.lane, kind: 0, vel: Math.round(clamp(n.vel, .25, 1) * 100) / 100 }); } return { notes, state: r.state };
}

/** Pads for a melody or a strummed part: the strong beats go to the foot and the snare, the rest walks over the pads as the tune does. */
function followRhythm(src, span, song, rank, pads, { from, to }) {
  const order = [HAT, SNARE, TOM, FLOOR].filter(l => pads.has(l)), out = [], { bars } = song; let i = 0, bi = 0, last = -9; const gap = [1, .55, .42, .3, .24][rank];
  for (const [a, z] of span) {
    while (i < src.length && src[i].t < a - .03) i++; for (; i < src.length && src[i].t < z - .03; i++) {
      const n = src[i]; if (n.t <= from || n.t > to || n.t - last < gap - .005) continue; while (bi + 1 < bars.length && bars[bi + 1].t0 <= n.t + .03) bi++; while (bi && bars[bi].t0 > n.t + .03) bi--; const b = bars[bi], x = (n.t - b.t0) / (b.t1 - b.t0) * b.n, q = Math.round(x * 4) / 4, tick = q * TPB, m = { t: n.t, bar: bi, tick, w: [], v: [] }; last = n.t;
      if (q < .1 || (b.n === 4 && Math.abs(q - 2) < .1 && rank > 1)) { out.push({ m, lane: KICK, imp: 2, vel: .6 }); if (rank < 2) continue; }
      if (b.n === 4 && (Math.abs(q - 1) < .1 || Math.abs(q - 3) < .1)) { out.push({ m, lane: SNARE, imp: 5, vel: .55, voice: 'snare' }); continue; } if (n.lanes === 0) continue;
      const g = 31 - Math.clz32(n.lanes & -n.lanes); out.push({ m, lane: order[Math.min(order.length - 1, Math.round(g * (order.length - 1) / 4))], imp: 3 + met(tick), vel: .5, voice: 'tom' });
    }
  }
  return out;
}
