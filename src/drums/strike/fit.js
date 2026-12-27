import { DRUM_LANES, KICK, HAND_LANES } from '../lanes.js';
import { J } from '../joints.js';
import { Body, SHOULDER } from './features.js';
import { createStrike, homes } from './index.js';
/**
 * What one minute of hitting on the click says about a player. frames: every joints frame of the minute, plan: see src/ui/drums/plan.js. Numbers only.
 * → null when there was too little to learn from, else
 *   { version, offsetMs   how much later than the click a hit is reported: camera, its app, the speakers and the player's own habit, all in one
 *     spreadMs            1 sigma around it
 *     lanes               {lane: {seen, asked}},   falseHits   hits while asked to freeze
 *     pads                {lane: [x, y]} where the pads hang for the tips of the sticks, in shoulder widths from between the shoulders (for drawing)
 *     places              the same as ten numbers in the model's own measure,   gain  loudness,   kickMs  how much later the foot is than the hands,   lefty, kick, fps }
 */
const median = (l) => { const a = [...l].sort((x, y) => x - y), n = a.length; return n ? n % 2 ? a[n >> 1] : (a[n / 2 - 1] + a[n / 2]) / 2 : 0; }, spread = (l, m = median(l)) => 1.4826 * median(l.map(x => Math.abs(x - m)));
const FROM = -80, TO = 520, LEAN = .25 * SHOULDER;
export function fitSoundcheck(frames, plan, { weights } = {}) {
  // calm = 0: here every hit is asked for
  if (!frames?.length || !plan?.steps?.length) return null; const lefty = !!plan.lefty, play = (fit, off) => { const s = createStrike({ weights, fit, lefty }), out = []; s.calm = 0; if (off !== undefined) s.expect(asked(plan, off)); s.setKick(plan.kick === 'key' ? 'key' : plan.kick || 'auto'); for (const f of frames) for (const h of s.push(f)) if (h.type === 'hit') out.push(h); else if (h.type === 'settle') { const o = out.findLast(x => x.id === h.id); if (o) o.time = h.time; } return out; };
  let hits = play(null), off = delay(hits, plan); if (off === null) return null;
  // Where the hand was when each pad was asked for. What it hit decides nothing here, the question does.
  const at = Array.from({ length: HAND_LANES }, () => []); for (const p of pair(hits, plan, off)) if (p.hit && p.lane !== KICK) at[p.lane].push(p.hit.at);
  const home = homes(lefty), places = new Array(10).fill(NaN); let mx = 0, my = 0, n = 0; at.forEach((l, i) => { if (l.length < 2) return; places[i * 2] = median(l.map(p => p[0])); places[i * 2 + 1] = median(l.map(p => p[1])); mx += places[i * 2] - home[i * 2]; my += places[i * 2 + 1] - home[i * 2 + 1]; n++; });
  if (n) for (let i = 0; i < HAND_LANES; i++) if (Number.isNaN(places[i * 2])) { places[i * 2] = home[i * 2] + mx / n; places[i * 2 + 1] = home[i * 2 + 1] + my / n; }      // a pad that was skipped hangs where the others suggest
  // The kit is drawn, so the player comes to the pads: a pad only leans towards where the hand went, by how often it was seen, and never far enough to crowd its neighbour.
  at.forEach((l, i) => { const k = l.length < 3 ? 0 : l.length / (l.length + 2), dx = (places[i * 2] - home[i * 2]) * k, dy = (places[i * 2 + 1] - home[i * 2 + 1]) * k, far = Math.hypot(dx, dy) || 0, q = far > LEAN ? LEAN / far : 1; places[i * 2] = home[i * 2] + (dx * q || 0); places[i * 2 + 1] = home[i * 2 + 1] + (dy * q || 0); });
  const fit = { version: 3, lefty, kick: plan.kick, places: n ? places : null, gain: 1, kickMs: 0 }; hits = play(fit, off); off = delay(hits, plan) ?? off; let P = pair(hits, plan, off); const err = (l) => l.map(p => p.hit.time - p.t);
  const hand = P.filter(p => p.hit && p.lane !== KICK), foot = P.filter(p => p.hit && p.lane === KICK); if (hand.length >= 6 && foot.length >= 5) { fit.kickMs = Math.max(-45, Math.min(45, median(err(foot)) - median(err(hand)))) * foot.length / (foot.length + 5); for (const h of hits) if (h.lane === KICK) h.time -= fit.kickMs; }
  const all = err(P.filter(p => p.hit)); if (all.length < 6) return null; off = median(all); P = pair(hits, plan, off); const e = err(P.filter(p => p.hit)); fit.offsetMs = median(e); fit.spreadMs = spread(e); fit.lanes = {}; for (const p of P) { const l = fit.lanes[p.lane] ??= { seen: 0, asked: 0 }; l.asked++; if (p.hit) l.seen++; }
  fit.falseHits = plan.steps.filter(s => s.kind === 'still').reduce((a, s) => a + hits.filter(h => h.time - fit.offsetMs > s.from + 250 && h.time - fit.offsetMs < s.to).length, 0); const loud = hand.map(p => p.hit.velocity); if (loud.length > 5) fit.gain = Math.max(.75, Math.min(1.5, .75 / Math.max(.2, median(loud))));
  const w = width(frames); fit.pads = {}; if (n) for (let i = 0; i < HAND_LANES; i++) fit.pads[i] = [places[i * 2] * w, places[i * 2 + 1] * w]; else fit.pads = null; const gaps = frames.slice(1).map((f, i) => f.t - frames[i].t).filter(x => x > 0); fit.fps = gaps.length ? 1000 / median(gaps) : 0; return fit;
}
/** For Strike.expect: the click says when a hit is due, as in a song the notes do. off: how late the camera is. */
export function asked(plan, off, wide = 110) { const P = prompts(plan), at = [P.filter(p => p.lane !== KICK).map(p => p.t), P.filter(p => p.lane === KICK).map(p => p.t)]; return (ms, kick, taken) => { let d = 1e9; if (taken) return 0; for (const t of at[kick ? 1 : 0]) d = Math.min(d, Math.abs(ms - off - t)); return due(d, wide); }; }
/** 1 close to the moment, 0 from `wide` on. */
export const due = (d, wide) => d >= wide ? 0 : d <= wide * .5 ? 1 : (wide - d) / (wide * .5);
const prompts = (plan) => plan.steps.flatMap(s => s.hits.map(h => ({ t: h.t, lane: h.lane, step: s }))).filter(p => plan.kick !== 'key' || p.lane !== KICK);
/** The delay under which most prompts have an answer. A click is 600 ms from the next, so a delay of up to half a second is found without a doubt. */
function delay(hits, plan) {
  const P = prompts(plan); let best = 0, at = null; const score = (o) => { let s = 0, j = 0; for (const p of P) { let b = 0; for (let i = 0; i < hits.length; i++) { if ((hits[i].lane === KICK) !== (p.lane === KICK)) continue; const e = (hits[i].time - p.t - o) / 45; if (e > -3 && e < 3) b = Math.max(b, Math.exp(-.5 * e * e)); } s += b; } return s; };
  for (let o = FROM; o <= TO; o += 15) { const s = score(o); if (s > best) { best = s; at = o; } } return at === null || best < Math.max(4, P.length * .22) ? null : at;
}
/** Each prompt with the hit that answers it, nearest first. */
function pair(hits, plan, off, tol = 170) {
  const P = prompts(plan), C = [], used = new Set(); P.forEach((p, i) => hits.forEach((h, j) => { if ((h.lane === KICK) === (p.lane === KICK)) { const e = Math.abs(h.time - p.t - off); if (e < tol) C.push([e, i, j]); } })); C.sort((a, b) => a[0] - b[0]);
  for (const [, i, j] of C) if (!P[i].hit && !used.has(j)) { P[i].hit = hits[j]; used.add(j); } return P;
}
/** How many shoulder widths, as the screens measure them, one s is. */
function width(frames) { const b = new Body(), r = []; let i = 0; for (const f of frames) { if (!f.ok) continue; b.push(f); if (++i % 8) continue; const k = f.kp, L = J.shoulderL * 3, R = J.shoulderR * 3, dx = Math.abs(k[R] - k[L]), w = Math.max(.03, dx, Math.hypot(dx, k[R + 1] - k[L + 1]) * .9); r.push(b.s / w); } return r.length ? median(r) : 1 / SHOULDER; }
