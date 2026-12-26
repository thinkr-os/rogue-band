// What people do at a concert. Every move writes one flat pose; poses blend by plain interpolation.
// Arm targets are in arm lengths from the shoulder: x outwards, y up, z forwards. Hands: X = towards the fingers, Y = back of the hand.
const { sin, cos, PI, abs, max, min, pow, floor, exp } = Math, TAU = PI * 2;
export const cl = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, mix = (a, b, t) => a + (b - a) * t, ss = (a, b, x) => { const t = cl((x - a) / (b - a)); return t * t * (3 - 2 * t); };
/** Pose layout. */
export const Q = { hop: 0, dip: 1, sx: 2, sz: 3, lean: 4, roll: 5, tw: 6, hp: 7, hy: 8, hr: 9, wide: 10, prop: 11, lie: 12, L: 16, R: 32, size: 48 };
/** Sharp on the beat, settles until the next one. */
export const hit = (b, k = 3) => { const p = b - floor(b); return exp(-p * k) * (1 - pow(p, 8)); };
/** Smooth down-up with the bottom on the beat. */
export const dipOn = (b) => .5 + .5 * cos(b * TAU);
const arm = (P, o, x, y, z, px, py, pz, X, Y, a, b, t, w = 1) => { const v = [x, y, z, px, py, pz, X[0], X[1], X[2], Y[0], Y[1], Y[2], a, b, t]; for (let i = 0; i < 15; i++) P[o + i] = w === 1 ? v[i] : mix(P[o + i], v[i], w); };
const DOWN = [0, -1, .1], CLENCH = [0, .94, .34], KNUCKLES = [.12, .34, -.94], OUT = [1, 0, 0], UP = [.05, 1, .05], AWAY = [0, .05, 1], BACK = [0, .1, -1];
const hang = (P, o, s, b = 0) => arm(P, o, .17 + .02 * s, -.94, .10 + .05 * s, .35, -.2, -1, DOWN, [.9, 0, .3], .42, .48, .3, 1);
const both = (P, f) => { f(Q.L, 1); f(Q.R, -1); };
/** f(P, b beat, a amplitude, r personal randoms, t seconds) */
export const MOVES = {
  idle(P, b, a, r, t) { P[Q.sx] = .035 * sin(t * .5 + r[0] * 9); P[Q.roll] = -.03 * sin(t * .5 + r[0] * 9); P[Q.hy] = .5 * sin(t * .23 + r[1] * 9) * sin(t * .11 + r[2] * 5); P[Q.hp] = .04 + .05 * sin(t * .7); P[Q.lean] = .02 + .015 * sin(t * 1.3); both(P, (o, s) => hang(P, o, sin(t * .6 + s))); },
  nod(P, b, a, r, t) { MOVES.idle(P, b, a, r, t); const d = dipOn(b); P[Q.dip] = .030 * a * d; P[Q.hp] = -.05 + .42 * a * d; P[Q.lean] = .03 + .07 * a * d; P[Q.sx] = .03 * sin(b * PI / 2 + r[0]); if (r[3] > .55) arm(P, Q.R, .02, -.46, .46, .9, -.6, -.2, [-.5, .4, .8], [.5, .5, -.4], .8, .85, .6); },
  crossed(P, b, a, r, t) { MOVES.idle(P, b, a, r, t); P[Q.lean] = -.05; P[Q.hr] = .07 * (r[1] - .5); P[Q.hp] = .02 + .06 * a * dipOn(b); both(P, (o, s) => arm(P, o, -.42, -.44 - .05 * s, .40 + .06 * s, .9, -.7, .15, [-1, .15, -.1], [0, .35, 1], .35, .4, .2)); },
  bored(P, b, a, r, t) { MOVES.idle(P, b, a, r, t); P[Q.lean] = .10; P[Q.hp] = .52 + .04 * sin(t * .4); P[Q.hy] = -.12; arm(P, Q.R, -.10, -.46, .52, .5, -1, -.1, [-.25, .55, .8], [.3, -.65, .6], .08, .10, .60); P[Q.prop] = 1; },
  shake(P, b, a, r, t) { MOVES.crossed(P, b, a, r, t); P[Q.hy] = .34 * sin(t * 5.2 + r[0] * 6); P[Q.hp] = .12; },
  boo(P, b, a, r, t) { const w = sin(t * 7 + r[0] * 6); P[Q.lean] = .16 + .05 * w; P[Q.hp] = -.12; P[Q.sz] = .03; if (r[2] > .5) both(P, (o) => arm(P, o, -.24, .24, .50, 1, -.6, .1, [-.5, .7, .5], [.7, .2, .5], .12, .12, .3)); else { hang(P, Q.L, 0); arm(P, Q.R, .20 + .16 * w, .52 + .1 * w, .62, .7, -.4, -.3, [.1, .3, 1], [0, 1, -.3], .1, .1, .2); } },
  sway(P, b, a, r) { const s = sin(b * PI / 2); P[Q.sx] = .075 * s * a; P[Q.roll] = -.10 * s * a; P[Q.hr] = -.10 * s; P[Q.dip] = .012 + .012 * abs(s); P[Q.hp] = -.04; both(P, (o, q) => arm(P, o, .10, -.72 + .05 * q * s, .34, .6, -.5, -.6, [-.2, -.2, 1], [.5, .8, 0], .45, .5, .3)); },
  // ---- the barrier row: forearms on the rail, one fist over it, both hands out for the stage
  lean(P, b, a, r, t) { MOVES.idle(P, b, a, r, t); const k = dipOn(b); P[Q.lean] = .30 + .03 * k * a; P[Q.sz] = -.03; P[Q.dip] = .03 + .018 * k * a; P[Q.hp] = -.24 + .16 * k * a; P[Q.roll] = .04 * (r[4] - .5); P[Q.sx] = .025 * sin(b * PI / 2 + r[0] * 6) * a; both(P, (o, s) => arm(P, o, -.12 - .10 * r[2] + .03 * s, -.52, .62 + .04 * s, 1, -.55, -.35, [-.75, .05, .5], [.1, 1, .1], .35, .4, .3)); },
  grip(P, b, a, r) { const k = hit(b + (r[4] > .7 ? .5 : 0), 2.6), y = mix(.42, .92 - .12 * r[2], k); P[Q.lean] = .22 + .10 * k; P[Q.dip] = .03 * (1 - k); P[Q.hop] = r[3] > .5 ? .035 * a * k : 0; P[Q.hp] = -.22 + .12 * k; P[Q.tw] = .10 * (1 - k); arm(P, Q.L, .06, -.56, .60, .9, -.6, -.4, [-.2, -.1, 1], [.1, 1, .1], .85, .9, .7); arm(P, Q.R, .10, y * a, .36 - .10 * k, .9, -.15, -.5, r[5] > .6 ? [.12, 1, .15] : CLENCH, r[5] > .6 ? BACK : KNUCKLES, r[5] > .6 ? .04 : 1, 1, .9); },
  reach(P, b, a, r) { const k = dipOn(b), s = sin(b * PI + r[0] * 5); P[Q.lean] = .30 + .08 * k * a; P[Q.dip] = .02 + .03 * k * a; P[Q.hop] = .03 * a * (1 - k); P[Q.hp] = -.28 + .1 * k; both(P, (o, q) => arm(P, o, .06 + .10 * s * q, .34 + .30 * r[q > 0 ? 1 : 2] + .06 * k, .74 - .22 * r[q > 0 ? 1 : 2], .9, -.6, -.2, [-.05, .55, 1], [.1, 1, -.5], .14 + .2 * k, .10 + .2 * k, .15)); },
  wave(P, b, a, r) { const s = sin(b * PI / 2); MOVES.sway(P, b, a, r); P[Q.hp] = -.16; both(P, (o, q) => arm(P, o, .14 + .30 * s * q * a, .92 - .30 * r[q > 0 ? 3 : 4] * r[5] - .05 * abs(s), .12 + .22 * r[5], .8, 0, -.4, [.45 * s * q, 1, .05], BACK, .08 + .1 * r[1], .10, .15)); if (r[2] > .6) arm(P, Q.L, .10, -.5, .42, .8, -.6, -.3, [-.5, .3, .8], [.5, .5, -.3], .5, .5, .4); },
  clap(P, b, a, r) { const o = pow(abs(sin(b * PI)), .75), up = r[1] > .45; P[Q.dip] = .020 * dipOn(b); P[Q.hp] = -.10; P[Q.lean] = .02; both(P, (q, s) => arm(P, q, -.315 + .30 * o, up ? .70 : -.12, up ? .40 : .60, .9, -.5, 0, [-.10 - .1 * o, .92, .35], [1, .05, -.1 - .3 * o], .06, .06, .1)); },
  fist(P, b, a, r) { const k = hit(b + (r[4] > .7 ? .5 : 0), 2.6), y = mix(.38, .93, k); P[Q.dip] = .035 * a * (1 - k); P[Q.hop] = r[3] > .5 ? .05 * a * k : 0; P[Q.hp] = -.16 + .10 * k; P[Q.lean] = .03 + .05 * k; P[Q.tw] = .14 * (1 - k); hang(P, Q.L, 0); if (r[2] > .5) arm(P, Q.L, .08, -.42, .45, .7, -.7, -.2, [-.4, .5, .7], [.5, .4, -.5], .95, 1, .8); arm(P, Q.R, .10, y * a, .28 - .10 * k, .9, -.15, -.5, CLENCH, KNUCKLES, 1, 1, .9); if (r[5] > .8) arm(P, Q.L, .12, y * a, .24 - .08 * k, .9, -.15, -.5, CLENCH, KNUCKLES, 1, 1, .9); },
  horns(P, b, a, r) { const k = dipOn(b); P[Q.dip] = .030 * a * k; P[Q.hp] = -.05 + .30 * a * k; P[Q.lean] = .06 + .06 * k; P[Q.sx] = .03 * sin(b * PI); hang(P, Q.L, 0); arm(P, Q.R, .16, .90 - .10 * k, .22 + .06 * k, .9, -.1, -.4, [.12, 1, .10 + .15 * k], BACK, .04, 1, 1); if (r[5] > .55) arm(P, Q.L, .20, .86 - .12 * k, .20 + .06 * k, .9, -.1, -.4, [.2, 1, .1], BACK, .04, 1, 1); },
  jump(P, b, a, r) { const p = b - floor(b), h = 4 * p * (1 - p), l = exp(-p * 9) + exp(-(1 - p) * 11) * .8; P[Q.hop] = (.13 + .09 * r[0]) * a * h; P[Q.dip] = .085 * a * l; P[Q.lean] = .05 + .06 * l; P[Q.hp] = -.10 + .22 * l; const y = .80 + .14 * h - .1 * l; if (r[1] > .30) both(P, (o, s) => arm(P, o, .16 + .05 * s * (r[2] - .5), y - (s > 0 && r[4] > .6 ? .25 : 0), .22 + .12 * l, .9, -.1, -.4, [.15, 1, .1], BACK, r[3] > .5 ? 1 : .08, r[3] > .5 ? 1 : .10, .7)); else both(P, (o) => arm(P, o, .22, -.70 + .16 * h, .34, .7, -.4, -.6, [-.1, -.2, 1], [.7, .6, 0], .9, .95, .7)); },
  bounce(P, b, a, r) { const k = dipOn(b); P[Q.dip] = .055 * a * k; P[Q.hop] = .025 * a * (1 - k); P[Q.hp] = .05 + .25 * a * k; P[Q.sx] = .04 * sin(b * PI + r[0]); P[Q.tw] = .10 * sin(b * PI); both(P, (o, s) => arm(P, o, .10, -.55 + .10 * k, .42, .8, -.6, -.4, [-.3, .3, .9], [.6, .5, -.2], .85, .9, .7)); },
  bang(P, b, a, r) { const k = dipOn(b), w = r[2] > .7 ? sin(b * PI) : 0; P[Q.dip] = .06 * a * k; P[Q.lean] = .16 + .42 * a * k; P[Q.hp] = -.10 + .72 * a * k; P[Q.hr] = .35 * w; P[Q.hy] = .25 * w; P[Q.wide] = .06; both(P, (o, s) => arm(P, o, .16, -.76, .30 - .1 * k, .8, -.2, -.6, [-.1, -.6, .8], [.9, .3, 0], .8, .9, .6)); if (r[1] > .55) arm(P, Q.R, .12, .62 + .16 * k, .55, .9, -.2, -.3, [.1, .9, .35], BACK, .04, 1, 1); },
  mosh(P, b, a, r, t) { const p = b * PI, s = sin(p + r[0] * 2), k = dipOn(b); P[Q.dip] = .06 + .05 * k; P[Q.hop] = .05 * a * abs(sin(p)); P[Q.lean] = .22 + .10 * k; P[Q.tw] = .55 * s * a; P[Q.sx] = .10 * sin(p * .5 + r[1] * 6); P[Q.sz] = .08 * cos(p * .5 + r[2] * 6); P[Q.hp] = -.10 + .2 * k; P[Q.wide] = .10; both(P, (o, q) => arm(P, o, .30 + .18 * s * q, -.18 + .20 * s * q, .36, 1, .10, -.6, [-.8, .3, .6], [.4, .7, .3], 1, 1, .9)); },
  point(P, b, a, r) { const k = hit(b, 2.2); P[Q.hp] = -.10 + .06 * k; P[Q.lean] = .05 + .05 * k; P[Q.dip] = .02 * k; hang(P, Q.L, 0); if (r[2] > .6) arm(P, Q.L, -.22, -.12, .42, .6, -1, .1, [-.7, .5, .5], [.3, .2, 1], .5, .5, .5); arm(P, Q.R, -.02, .28 + .05 * k, .84 + .10 * k, .9, -.6, -.2, [0, .25, 1], [.35, .9, -.2], .35, 1, .8); },
  phone(P, b, a, r) { MOVES.idle(P, b, a, r, b * .3); P[Q.sx] = .03 * sin(b * PI / 4 + r[0]); P[Q.hp] = -.10; P[Q.hy] = -.05; arm(P, Q.R, -.10 + .1 * r[2], .56 + .22 * r[1], .56, .8, -.7, -.1, [-.05, 1, .06], AWAY, .06, .08, .62); if (r[3] > .5) arm(P, Q.L, -.28, .50 + .22 * r[1], .58, .8, -.7, -.1, [-.5, .8, .1], AWAY, .4, .5, .4); P[Q.prop] = 1; },
  flame(P, b, a, r) { const s = sin(b * PI / 2); MOVES.sway(P, b, a, r); P[Q.hp] = -.14; arm(P, Q.R, .10 - .22 * s, .88, .22, .9, -.2, -.3, [-.75, .35, .5], [.2, .1, 1], .75, .85, .30); P[Q.prop] = 1; },
  cheer(P, b, a, r, t) { const w = sin(t * 9 + r[0] * 6), h = abs(sin(t * 5.5 + r[1] * 6)); P[Q.hop] = .09 * h * a; P[Q.dip] = .03 * (1 - h); P[Q.hp] = -.24; P[Q.lean] = -.04; P[Q.tw] = .06 * w; both(P, (o, s) => arm(P, o, .26 + .06 * w * s, .88 + .04 * w, .10, .9, 0, -.4, [.25, 1, .05], BACK, r[2] > .5 ? .06 : 1, r[2] > .5 ? .06 : 1, .3)); },
  applaud(P, b, a, r, t) { const o = abs(sin(t * 11 + r[0] * 6)); P[Q.hp] = -.08; P[Q.lean] = .03; both(P, (q) => arm(P, q, -.315 + .20 * o, r[1] > .5 ? .52 : -.10, .58, .9, -.6, 0, [-.1 - .1 * o, .9, .4], [1, .05, -.1], .06, .06, .1)); },
  head(P, b, a, r, t) { MOVES.idle(P, b, a, r, t); P[Q.lean] = -.04; P[Q.hp] = .02; both(P, (o) => arm(P, o, -.12, .66, .02, 1, .25, .1, [-.9, .4, -.2], [.1, .9, .1], .25, .25, .2)); },
  rise(P, b, a, r) { const k = dipOn(b * 2), y = mix(-.15, .92 - .20 * r[3], cl(a)); P[Q.dip] = .03 + .035 * k * a; P[Q.hp] = -.12 * a; P[Q.lean] = .05; both(P, (o, s) => arm(P, o, .16 + .03 * sin(b * 9 + r[0] * 9 + s), y, .34 - .15 * a, .9, -.3, -.4, [.1, 1, .25], [.1, .2, -1], .12, .14, .2)); },
  air(P, b, a, r) { const k = dipOn(b), s = sin(b * TAU * 2); P[Q.dip] = .05 + .03 * k; P[Q.lean] = .10 + .12 * k; P[Q.hp] = .10 + .30 * a * k; P[Q.wide] = .10; P[Q.roll] = .06; arm(P, Q.L, .42 + .05 * sin(b * PI), -.16, .52, .7, -.9, 0, [.1, .5, .8], [.2, -.7, .6], .6, .55, .3); arm(P, Q.R, -.10, -.52 + .10 * s, .44, 1, -.3, -.4, [-.8, -.4, .3], [.1, .2, 1], .55, .7, .5); },
  carry(P, b, a, r) { P[Q.dip] = .02 + .015 * dipOn(b); P[Q.hp] = -.45; P[Q.lean] = -.04; both(P, (o) => arm(P, o, .03, .955, .10, .9, 0, -.2, [.1, .15, -1], [0, -1, -.1], .15, .15, .2)); },
  surf(P, b, a, r, t) { const w = sin(t * 3 + r[0] * 6), v = sin(t * 4.3 + r[1] * 6); P[Q.lie] = 1; P[Q.hp] = -.10 + .2 * w; P[Q.hy] = .4 * v; P[Q.tw] = .12 * w; P[Q.lean] = -.10 + .08 * v; arm(P, Q.L, .55 + .25 * w, .62, .30 + .2 * v, .6, -.3, -.6, [.5, .8, .2], BACK, .04, 1, 1); arm(P, Q.R, .55 - .25 * v, .60, .35, .6, -.3, -.6, [.5, .8, .2], BACK, r[2] > .5 ? 1 : .05, 1, .6); }
};
void max; void min;
/** The same for the barrier row, which cannot jump far but can lean, pump and reach. */
export function pickRail(s, r, x) {
  const m = s.crowd + (r[6] - .5) * .2, k = s.kind; if (s.mode === 'win') return x < .5 ? 'cheer' : x < .8 ? 'reach' : 'grip'; if (s.mode === 'lose') return x < .4 ? 'head' : x < .7 ? 'boo' : 'lean';
  if (k === 'menu') return x < .75 ? 'lean' : 'idle'; if (m < .2) return x < .55 ? 'lean' : x < .75 ? 'boo' : 'crossed'; if (m < .42) return x < .7 ? 'lean' : 'nod';
  const hot = k === 'drop' ? .95 : k === 'chorus' || k === 'build' ? .78 : k === 'solo' ? .7 : k === 'breakdown' ? .35 : .5 * cl(m + s.energy * .4); if (x > hot) return k === 'breakdown' ? 'wave' : 'lean'; const y = x / hot; return y < .42 ? 'grip' : y < .72 ? 'reach' : k === 'build' ? 'rise' : r[0] > .5 ? 'bang' : 'horns';
}
/** Who does what, given how the night is going. weight(kind, energy, r) lists; the first matching mood wins. */
export function pick(s, r, roll, prop) {
  const m = s.crowd + (r[6] - .5) * .24, e = s.energy + (r[7] - .5) * .2, k = s.kind, W = [], add = (n, w) => { if (w > 0) W.push([n, w]); };
  if (s.mode === 'lose') { add('head', 2.5); add('shake', 2); add('boo', 3); add('crossed', 2); add('idle', 1); }
  else if (s.mode === 'win') { add('cheer', 5); add('applaud', 3); add('horns', 1.6); add('jump', 1.2); add('fist', 1); }
  else if (k === 'menu') { add('idle', 3); add('crossed', .8); add('nod', 2); add('bored', prop === 'phone' ? 2 : 0); add('sway', 1.4); }
  else if (m < .2) { add('boo', 3); add('shake', 1.6); add('crossed', 2.6); add('bored', prop === 'phone' ? 5 : 0); add('idle', .8); }
  else if (m < .42) { add('crossed', 2); add('idle', 1.8); add('nod', 2 + e); add('bored', prop === 'phone' ? 3 : 0); add('sway', .6); add('clap', .4 * e); }
  else {
    const hot = cl(m * .7 + e * .55 - .25), q = r[0];
    if (prop && (k === 'breakdown' || k === 'intro' || k === 'outro')) add(prop === 'phone' ? 'phone' : 'flame', 9); else if (prop === 'phone') add('phone', k === 'solo' ? 3 : 1.2 * (1 - hot) + .3);
    if (k === 'intro') { add('nod', 1.4); add('clap', 2); add('fist', 1.2 * hot); add('horns', 1); add('sway', .8); }
    else if (k === 'verse') { add('nod', 2.2); add('bounce', 1.8 * hot); add('fist', 1.6 * hot); add('clap', .7); add('horns', .9 * hot); add('sway', .7); add('bang', q > .5 ? 1.6 * hot : .2); add('point', .4); }
    else if (k === 'chorus') { add('fist', 2.4); add('jump', 2.6 * hot); add('horns', 1.3); add('wave', 1 * (1 - hot) + .3); add('bang', q > .4 ? 1.8 * hot : 0); add('point', .8); add('bounce', .8); }
    else if (k === 'build') { add('rise', 4 * (s.build > .3 ? 1.5 : .5)); add('clap', 2.4); add('bounce', 1.6); }
    else if (k === 'drop') { add('jump', 5); add('bang', q > .45 ? 3 : .3); add('mosh', q > .6 ? 2.6 : 0); add('fist', 1.2); add('horns', .8); }
    else if (k === 'breakdown') { add('wave', 3); add('sway', 1.8); add('clap', .6); add('nod', .6); }
    else if (k === 'solo') { add('horns', 2.4); add('air', q > .6 ? 2.2 : .2); add('fist', 1.4); add('bang', q > .5 ? 1.4 * hot : 0); add('point', 1); add('nod', .8); }
    else { add('wave', 1.6); add('applaud', 1); add('horns', 1); add('sway', 1); add('fist', .8); }
  }
  let sum = 0; for (const w of W) sum += w[1]; let x = roll * sum; for (const w of W) { x -= w[1]; if (x <= 0) return w[0]; } return 'idle';
}
