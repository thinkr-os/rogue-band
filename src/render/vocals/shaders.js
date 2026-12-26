import { Fn, If, abs, atan, clamp, dot, exp, float, floor, fract, fwidth, int, ivec2, length, max, min, mix, saturate, sin, smoothstep, step, texture, varying, vec2, vec3, vec4 } from 'three/tsl';
import { BUCKET, H0, HIST, S, corner, flat, inst } from './gpu.js';

/** 1 below a, 0 above b (WGSL rejects a reversed smoothstep). */
const fall = (a, b, x) => smoothstep(a, b, x).oneMinus();
/** What a plate is. One shader draws all of them; only the ground and the trails, which cover a lot of screen, have their own. */
export const PLATE = { BEAT: 1, END: 2, STAR: 3, FREE: 4, RING: 5, NOW: 6, SHOUT: 7, WAIT: 8, VOICE: 10 };
/** How a word takes its light. */
export const TEXT = { SONG: 0, LINE: 1, STILL: 2, SHOUT: 3 };
/** One shape per singer: circle, rounded diamond, rounded triangle. p in units of the radius, y up. */
const shape = (p, id) => {
  const a = abs(p), circle = length(p).sub(1), diamond = a.x.add(a.y).mul(.7071).sub(.74).max(length(a).sub(1.16)), t = vec2(a.x, p.y.add(.16)), tri = max(t.x.mul(.866).add(t.y.mul(.5)), t.y.negate()).sub(.60);
  return mix(mix(circle, diamond, step(.5, id)), tri.max(length(p.add(vec2(0, .1))).sub(1.18)), step(1.5, id));
};

/** Vocabulary shared by the materials. Positions are screen heights, x right from the left edge, y down from the top. */
function words(st) {
  const at = (s) => st.at(s), pick = (s, i) => st.pick(s, i), V = at(S.VIEW), px = V.z;
  const clip = (p) => vec4(p.x.div(V.x).mul(2).sub(1), p.y.mul(2).oneMinus(), .5, 1), g = corner();
  const cover = (d) => clamp(float(.5).sub(d.div(px)), 0, 1), box = (p, h, r) => { const q = abs(p).sub(h).add(r); return length(max(q, 0)).add(min(max(q.x, q.y), 0)).sub(r); };
  /** Left and right ends of the lane dissolve. */
  const veil = (x) => { const F = at(S.FADE); return smoothstep(F.x, F.y, x).mul(smoothstep(F.z, F.w, x).oneMinus()); };
  /** Position on the scrolling axis → x on screen. */
  const roll = (x) => x.sub(at(S.SCROLL).x).add(V.y);
  /** The last second of every voice at a moment `age` seconds ago: [height, trail opacity, tube filled, by whom], between two buckets. */
  const bucket = (age) => at(S.SCROLL).z.sub(age.div(BUCKET)), slot = (who, k) => { const b = at(S.SCROLL).w.add(k).add(HIST * 4), i = int(b.sub(floor(b.div(HIST)).mul(HIST)).add(.5)); return st.node.element(int(float(who).add(.5)).mul(HIST).add(i).add(H0)); };
  return { at, pick, V, px, clip, g, cover, box, veil, roll, bucket, slot };
}

/** Ink glass: solid behind the words, gone below the lane. The song's progress is its lower edge. i0 = x, y, half width, half height. It covers a third of the screen, so it does nothing else. */
export function groundMaterial(st) {
  const { at, V, px, clip, g, cover } = words(st), i0 = inst(0), P = at(S.PITCH), pos = vec2(i0.x.add(g.x.mul(i0.z)), i0.y.sub(g.y.mul(i0.w))), s = varying(pos, 'gP');
  const frag = Fn(() => {
    const Q = at(S.PANEL), awake = P.w, below = s.y.sub(Q.x).toVar(), soft = fall(0, .034, below), a = mix(float(.30), Q.z, awake).mul(soft.mul(soft)), lift = fall(P.y.sub(.012), P.y.add(.012), abs(s.y.sub(P.x))).mul(.0042).mul(awake), edge = cover(abs(below).sub(px.mul(1.3))), done = step(s.x.div(V.x), Q.w);
    return vec4(vec3(1, .97, .94).mul(lift).add(at(S.BONE).xyz.mul(edge).mul(mix(.05, .42, done))), max(a, edge.mul(.8)));
  })();
  return flat('ground', clip(pos), frag);
}

/**
 * Where a voice has just been: a ribbon that thins out and fades with age. It is cut into upright slices, one per bucket of the history, and each slice is only as
 * tall as the ribbon is there: shading the whole pitch area once per singer cost more than the rest of the lane. i0 = slice (0 = newest), singer, seconds shown
 */
export function trailMaterial(st) {
  const { at, pick, V, px, clip, g, cover, veil, bucket, slot } = words(st), i0 = inst(0), P = at(S.PITCH), dx = float(BUCKET).mul(at(S.SCROLL).y), who = i0.y;
  const pos = Fn(() => {
    const lo = float(9).toVar(), hi = float(-9).toVar(), W = pick(S.SING0, who); for (let k = -2; k <= 2; k++) { const a = slot(who, i0.x.negate().add(k)).toVar(), on = a.y.greaterThan(.02).and(i0.x.negate().add(k).lessThan(.5)); lo.assign(on.select(min(lo, a.x), lo)); hi.assign(on.select(max(hi, a.x), hi)); }
    const near = i0.x.lessThan(1.5).and(W.y.greaterThan(.02)); lo.assign(near.select(min(lo, W.x), lo)); hi.assign(near.select(max(hi, W.x), hi)); const there = step(lo, hi), pad = P.z.mul(.30).add(px.mul(4));
    return vec2(V.y.sub(i0.x.add(g.x.mul(-.5).add(.5)).mul(dx)), P.x.sub(mix(lo.sub(pad), hi.add(pad), g.y.mul(.5).add(.5)).mul(there)));
  })(), s = varying(pos, 'rP'), v0 = varying(i0, 'r0');
  const frag = Fn(() => {
    const age = V.y.sub(s.x).div(at(S.SCROLL).y).toVar(), b = bucket(age).toVar(), k0 = floor(b).toVar(), best = float(1).toVar(), op = float(0).toVar(), yy = P.x.sub(s.y);
    const seg = (A0, B0, oa, ob, there) => { const ab = B0.sub(A0), t = saturate(dot(A0.negate(), ab).div(max(dot(ab, ab), 1e-9))), d = length(A0.add(ab.mul(t))); If(min(oa, ob).mul(there).greaterThan(.02).and(d.lessThan(best)), () => { best.assign(d); op.assign(mix(oa, ob, t)); }); };
    const pts = [-1, 0, 1, 2].map(j => { const a = slot(v0.y, k0.add(j)).toVar(); return { k: k0.add(j), o: a.y, p: vec2(k0.add(j).sub(b).mul(dx), a.x.sub(yy)).toVar() }; }); for (let j = 0; j < 3; j++) seg(pts[j].p, pts[j + 1].p, pts[j].o, pts[j + 1].o, step(pts[j + 1].k, .5));
    const head = slot(v0.y, 0).toVar(), W3 = pick(S.SING0, v0.y); seg(vec2(b.negate().mul(dx), head.x.sub(yy)), vec2(age.mul(at(S.SCROLL).y), W3.x.sub(yy)), head.y, W3.y, float(1)); // on to the pointer
    const young = saturate(float(1).sub(age.div(v0.z))).toVar(), w = P.z.mul(.30).mul(young.mul(.75).add(.25)), core = cover(best.sub(w)).mul(op), rim = cover(best.sub(w).sub(px.mul(2.5))).mul(op), fade = young.mul(young.oneMinus().mul(.8).add(1)).min(1).mul(veil(s.x)), col = mix(pick(S.COL0, v0.y).xyz, at(S.BONE).xyz, .55);
    return vec4(col.mul(core), rim.mul(.30)).mul(fade);
  })();
  return flat('trail', clip(pos), frag);
}

/**
 * Beat lines, zones, the now-line, badges and pointers.
 * i0 = x, y, half width, half height   i1 = kind, scrolls (0|1), a, b   i2 = rgb, opacity
 */
export function plateMaterial(st) {
  const { at, pick, V, px, clip, g, cover, box, veil, roll } = words(st), i0 = inst(0), i1 = inst(1), i2 = inst(2);
  const cx = mix(i0.x, roll(i0.x), i1.y), c = vec2(cx, i0.y), voice = step(9.5, i1.x), W = pick(S.SING0, i1.z), P = at(S.PITCH), y = mix(c.y, P.x.sub(W.x), voice), pos = vec2(c.x.add(g.x.mul(i0.z)), y.sub(g.y.mul(i0.w)));
  const vP = varying(vec4(pos, vec2(g.x.mul(i0.z), g.y.mul(i0.w))), 'vP'), vH = varying(i0.zw, 'vH'), v1 = varying(i1, 'v1'), v2 = varying(i2, 'v2');
  const frag = Fn(() => {
    const kind = v1.x.add(.5).floor().toVar(), p = vP.zw.toVar(), s = vP.xy.toVar(), h = vH, rgb = v2.xyz.toVar(), A = v2.w.toVar(), out = vec4(0).toVar(), is = (k, f) => If(kind.equal(k), f), calm = at(S.LOOK).z, pulse = at(S.LOOK).w;
    is(PLATE.BEAT, () => { out.assign(vec4(rgb, .0).mul(cover(abs(p.x).sub(px.mul(.75)))).mul(A).mul(veil(s.x))); });
    is(PLATE.END, () => { const d = box(p, h, min(h.x, h.y)), ahead = mix(float(1), smoothstep(V.y, V.y.add(.03), s.x), v1.z); out.assign(vec4(rgb, 1).mul(cover(d)).mul(A).mul(ahead).mul(veil(s.x))); }); // a dash between syllables (a = 1) is gone at the now-line, where a held word may stand
    is(PLATE.STAR, () => { // a Villainy phrase: a breath of venom behind it and a fine line above and below
      const line = cover(abs(abs(p.y).sub(h.y.sub(px.mul(3)))).sub(px.mul(1.4))), ends = fall(h.x.sub(.05), h.x, abs(p.x)), up = p.y.div(h.y).abs(); out.assign(vec4(rgb.mul(line.mul(.55).add(up.mul(up).mul(.010)).add(.003)), 0).mul(ends).mul(veil(s.x)));
    });
    is(PLATE.FREE, () => { // anything goes: a soft field with a few slow glints in the singers' colours
      const q = vec2(p.x.sub(at(S.VIEW).w.mul(.012).mul(calm.oneMinus())), p.y).div(.034), cell = floor(q), r1 = fract(sin(dot(cell, vec2(12.9898, 78.233))).mul(43758.5453)), r2 = fract(sin(dot(cell, vec2(39.346, 11.135))).mul(24634.6345)), f = fract(q).sub(vec2(r1.mul(.6).add(.2), r2.mul(.6).add(.2)));
      const tw = mix(sin(V.w.mul(r2.mul(1.6).add(1.1)).add(r1.mul(40))).mul(.5).add(.5), float(.55), calm), l = length(f).mul(.034), dotR = float(.0011).add(r1.mul(.0011)), glint = cover(l.sub(dotR.mul(tw.mul(.5).add(.5)))).mul(tw.mul(.6).add(.1)).mul(step(.42, r2)), who = floor(r1.mul(2.999)), col = mix(at(S.BONE).xyz, pick(S.COL0, who).xyz, .7);
      const ends = fall(h.x.sub(.09), h.x, abs(p.x)), tall = fall(.55, 1, abs(p.y).div(h.y)); out.assign(vec4(col.mul(glint).add(rgb.mul(.014)), 0).mul(ends).mul(tall).mul(veil(s.x)).mul(A));
    });
    is(PLATE.RING, () => { // how much of this phrase is sung: a round meter with the singer's own shape in the middle
      const M = pick(S.AIM0, v1.z), W2 = pick(S.SING0, v1.z), col = pick(S.COL0, v1.z).xyz, R = h.x.mul(.80), w = h.x.mul(.115), l = length(p), arc = abs(l.sub(R)).sub(w), a = atan(p.x, p.y).div(6.28319).add(1).fract(), share = M.y, body = cover(arc);
      const tipA = share.mul(6.28319), tip = length(p.sub(vec2(sin(tipA), sin(tipA.add(1.570796))).mul(R))).sub(w), start = length(p.sub(vec2(0, R))).sub(w), on = max(step(a, share).mul(body), max(cover(tip), cover(start))).mul(step(.004, share)), glow = M.z;
      const sh = shape(p.div(h.x.mul(.36)), v1.z).mul(h.x).mul(.36), lit = saturate(W2.y.mul(W2.z.mul(.7).add(.3))), venom = v2.w, rim = cover(abs(l.sub(R)).sub(w.mul(1.42))).sub(body).max(0);
      const base = vec3(.050, .048, .052), c2 = mix(base, mix(col, at(S.BONE).xyz, glow.mul(.55)), on).mul(body); out.assign(vec4(c2, body)); out.addAssign(vec4(at(S.VENOM).xyz.mul(.75).mul(rim), rim).mul(venom));
      const m = cover(sh); out.assign(mix(out, vec4(mix(pick(S.DEEP0, v1.z).xyz.mul(.7), col, lit), 1), m)); out.addAssign(vec4(col.mul(exp(arc.max(0).div(h.x.mul(.16)).negate())).mul(glow).mul(.30).mul(fall(h.x.mul(.88), h.x, l)).mul(calm.oneMinus().mul(.7).add(.3)), 0));
      const pa = M.w.mul(6.28319), notch = cover(abs(dot(p, vec2(sin(pa.add(1.570796)), sin(pa).negate()))).sub(px.mul(1.6))).mul(step(0, dot(p, vec2(sin(pa), sin(pa.add(1.570796)))))).mul(body).mul(step(.02, M.w)).mul(step(M.w, .98)); out.assign(mix(out, vec4(at(S.BONE).xyz.mul(mix(.55, .02, step(M.w, share))), 1), notch)); // enough for a good line
    });
    is(PLATE.NOW, () => { const d = box(p, h, h.x); out.assign(vec4(rgb, 1).mul(cover(d)).mul(A).mul(P.w)); });
    is(PLATE.SHOUT, () => { // the place to shout: a venom pill in the gap, only while Villainy is loaded
      const L = at(S.LOOK), d = box(p, h, h.y), on = L.y.mul(veil(s.x)), edge = cover(abs(d.add(px.mul(2))).sub(px.mul(1.6))); out.assign(vec4(rgb.mul(edge.mul(pulse.mul(.35).add(.65)).add(.010)), .5).mul(cover(d)).mul(on)); });
    is(PLATE.WAIT, () => { // a long rest: a bar that runs out exactly when the singing starts
      const Q = at(S.WAIT), d = box(p, h, h.y), run = p.x.add(h.x), len = h.x.mul(2).mul(Q.x).max(h.y.mul(2)), d2 = box(vec2(run.sub(len.mul(.5)), p.y), vec2(len.mul(.5), h.y), h.y); out.assign(vec4(rgb.mul(.10), .6).mul(cover(d)).mul(Q.y)); out.assign(mix(out, vec4(rgb.mul(.8), 1), cover(d2).mul(Q.y))); });
    is(PLATE.VOICE, () => { // the pointer: the singer's shape in a ring, solid when in tune, with a small arrow towards the note when not
      const W2 = pick(S.SING0, v1.z), M = pick(S.AIM0, v1.z), col = pick(S.COL0, v1.z).xyz, R = P.z.mul(1.42).mul(v1.w), q = p.div(R), l = length(p), d = l.sub(R), ring = cover(abs(d.add(px.mul(2.5))).sub(px.mul(2.5))), disc = cover(d), sh = cover(shape(q.div(.56), v1.z).mul(R).mul(.56)), ok = W2.w, a = W2.y;
      const halo = exp(d.max(0).div(R.mul(.38)).negate()).mul(W2.z).mul(ok).mul(.34).mul(calm.oneMinus().mul(.6).add(.4)), shade = cover(d.sub(px.mul(4)));
      const body = mix(vec3(.012, .011, .013), pick(S.DEEP0, v1.z).xyz, ok), c2 = mix(mix(body, col, ring), mix(col, at(S.BONE).xyz, ok.mul(.85)), sh); out.assign(vec4(c2.mul(disc), max(disc, shade.mul(.75)))); out.addAssign(vec4(col.mul(halo), 0));
      const dir = M.x, up = p.y.mul(dir.sign()).sub(R.mul(1.95)), ch = abs(up.add(abs(p.x).mul(.85)).sub(R.mul(.10))).sub(R.mul(.15)), arrow = cover(max(ch.mul(.76), abs(p.x).sub(R.mul(.62)))).mul(saturate(abs(dir).mul(2).sub(.4))); out.assign(mix(out, vec4(at(S.BONE).xyz, 1), arrow.mul(.95))); out.mulAssign(a);
    });
    return out;
  })();
  return flat('plate', clip(pos), frag);
}

/**
 * Tubes for what is sung and bubbles for what is spoken. Both are shaded per pixel from the true distance to their outline, so there is no edge or facet at any size.
 * i0 = x0, x1, y low, y high (of the middle line)   i1 = first curve point, number of points, step, kind (0 tube, 1 bubble)
 * i2 = voice, star, start and end on the scrolling axis   i3 = half height of a bubble, y of its middle (down), small voice 0|1, how it was hit (-1 unknown, 0, 1)
 */
export function tubeMaterial(st, curves) {
  const { at, pick, V, px, clip, g, cover, box, veil, roll, bucket, slot } = words(st), i0 = inst(0), i1 = inst(1), i2 = inst(2), i3 = inst(3), P = at(S.PITCH), pad = P.z.mul(2.1);
  const bub = i1.w, lo = mix(i0.z.sub(pad), i3.x.negate().sub(pad), bub), hi = mix(i0.w.add(pad), i3.x.add(pad), bub), x = mix(i0.x.sub(pad), i0.y.add(pad), g.x.mul(.5).add(.5)), y = mix(lo, hi, g.y.mul(.5).add(.5)), pos = vec2(roll(x), mix(P.x, i3.y, bub).sub(y));
  const vP = varying(vec4(x, y, pos.x, 0), 'tP'), v0 = varying(i0, 't0'), v1 = varying(i1, 't1'), v2 = varying(i2, 't2'), v3 = varying(i3, 't3');
  const point = (i) => { const k = int(i.add(v1.x).add(.5)); return curves.load(ivec2(k.mod(1024), k.div(1024))).x; };
  const frag = Fn(() => {
    const X = vP.x, Y = vP.y, thin = mix(float(1), .70, v3.z), r = P.z.mul(thin).toVar(), d = float(1).toVar(), ny = float(0).toVar(), col = pick(S.COL0, v2.x).xyz, deep = pick(S.DEEP0, v2.x).xyz;
    If(v1.w.lessThan(.5), () => { // nearest point of the curve: nothing further away than the halo can matter, and that is four points each way
      const n = v1.y, f = clamp(X.sub(v0.x).div(v1.z), 0, n.sub(1)).toVar(), k0 = floor(f).toVar(), best = float(1).toVar(), by = float(0).toVar();
      const pts = Array.from({ length: 10 }, (_, j) => { const k = clamp(k0.add(j - 4), 0, n.sub(1)); return vec2(v0.x.add(k.mul(v1.z)), point(k)).toVar(); });
      for (let j = 0; j < 9; j++) { const A = pts[j], ab = pts[j + 1].sub(A), q = vec2(X, Y).sub(A), e = q.sub(ab.mul(saturate(dot(q, ab).div(max(dot(ab, ab), 1e-10))))), l = length(e); If(l.lessThan(best), () => { best.assign(l); by.assign(e.y); }); }
      d.assign(best.sub(r)); ny.assign(by.div(r));
    }).Else(() => { const hx = v0.y.sub(v0.x).mul(.5), q = vec2(X.sub(v0.x.add(hx)), Y); d.assign(box(q, vec2(hx, v3.x), v3.x)); ny.assign(Y.div(v3.x)); });
    const now = at(S.SCROLL).x, age = now.sub(X).div(at(S.SCROLL).y), past = saturate(age.div(.012)).toVar(), b = bucket(age.max(0)), k = floor(b), h0 = slot(v2.x, k), h1 = slot(v2.x, k.add(1).min(at(S.SCROLL).z.floor())), sung = mix(h0.z, h1.z, b.sub(k)).mul(past).toVar(), by = pick(S.COL0, h0.w).xyz, dark = mix(deep, pick(S.DEEP0, h0.w).xyz, sung.mul(v1.w.oneMinus()));
    const live = step(v2.z, now).mul(step(now, v2.w)), done = step(v2.w, now), bubble = v1.w; If(v3.w.greaterThanEqual(0), () => { sung.assign(v3.w); }); // the judge has spoken
    const miss = mix(past, max(done, step(0, v3.w)), bubble).mul(sung.oneMinus()).toVar(), tone = mix(col, by, sung.mul(bubble.oneMinus())), inside = cover(d), dome = saturate(ny.mul(.55).add(.62)), shine = smoothstep(.34, .52, ny).mul(fall(.60, .80, ny)).mul(smoothstep(0, r.mul(.35), d.negate()));
    // a tube: a pale rim around coloured glass. Sung: full of light. Left out: an empty shell.
    const glass = mix(dark, tone, dome.mul(mix(.80, .52, v3.z))), full = mix(tone, at(S.BONE).xyz, smoothstep(r.mul(.35), r.mul(.95), d.negate()).mul(.34)).mul(1.12), shell = dark.mul(.30), tube = mix(mix(glass, full, sung), shell, miss);
    // a bubble stays dark so that its word can be read; light comes in from its rim
    const wake = live.max(sung.mul(max(past, step(0, v3.w)))).mul(miss.oneMinus()), room = mix(vec3(.016, .015, .018), deep, wake.mul(.85).add(.08)).mul(mix(1, .5, miss)), body = mix(tube, room, bubble);
    const w = mix(r.mul(.19), max(px.mul(1.1), .0017).add(live.mul(.0010)), bubble), rim = cover(abs(d.add(w)).sub(w)), edge = mix(mix(mix(tone, at(S.BONE).xyz, mix(.42, .16, v3.z)), at(S.VENOM).xyz, v2.y), dark, miss).mul(mix(1, .62, bubble.mul(wake.oneMinus()).mul(miss.oneMinus()).mul(v2.y.oneMinus()))), c = mix(body, edge, rim).add(at(S.BONE).xyz.mul(shine).mul(.16).mul(bubble.oneMinus()).mul(miss.oneMinus()).mul(sung.oneMinus()));
    const shadow = exp(d.max(0).div(r.mul(.30)).negate()).mul(.62), star = exp(d.max(0).div(r.mul(.42)).negate()).mul(v2.y).mul(miss.oneMinus()).mul(.20), glow = exp(d.max(0).div(r.mul(.50)).negate()).mul(sung.max(live.mul(bubble).mul(.6))).mul(fall(0, .55, age.max(0))).mul(.30).mul(at(S.LOOK).z.mul(-.6).add(1));
    const vis = veil(vP.z).mul(P.w), near = fall(r.mul(.55), P.z.mul(2.1).sub(r).min(r.mul(1.1)), d); return vec4(c.mul(inside).add(at(S.VENOM).xyz.mul(star).add(tone.mul(glow)).mul(near).mul(inside.oneMinus())), max(inside, shadow.mul(near))).mul(vis);
  })();
  return flat('tube', clip(pos), frag);
}

/**
 * Words. i0 = x, y (top left), width, height   i1 = texture rectangle   i2 = start and end on the scrolling axis, how it is lit (TEXT), voice
 * i3 = line index, or for words of the song the place where a held one is let go (score.js: hold), opacity, spoken 0|1, how it was hit (-1 unknown, 0, 1)
 */
export function textMaterial(st, atlas) {
  const { at, pick, V, px, clip, g, cover, veil, roll } = words(st), i0 = inst(0), i1 = inst(1), i2 = inst(2), i3 = inst(3), u = g.x.mul(.5).add(.5), v = g.y.mul(-.5).add(.5), songs = i2.z.lessThan(.5).or(i2.z.greaterThan(2.5)), held = V.y.sub(i0.z).sub(.006).sub(at(S.SCROLL).x.sub(i3.x).max(0)), pos = vec2(i2.z.lessThan(.5).select(max(roll(i0.x), held), songs.select(roll(i0.x), i0.x)).add(u.mul(i0.z)), i0.y.add(v.mul(i0.w)));
  const tP = varying(vec4(mix(i1.x, i1.z, u), mix(i1.y, i1.w, v), pos.x, u.mul(i0.z)), 'wP'), v2 = varying(i2, 'w2'), v3 = varying(i3, 'w3'), v0 = varying(i0, 'w0');
  const frag = Fn(() => {
    const uv = tP.xy.toVar(), fw = fwidth(uv).mul(.25).toVar(), T = (a, b) => atlas.sample(uv.add(fw.mul(vec2(a, b)))).level(0).r, ink = T(-1, -1).add(T(1, -1)).add(T(-1, 1)).add(T(1, 1)).mul(.25).toVar();
    const now = at(S.SCROLL).x, a = v2.x, b = v2.y, live = step(a, now).mul(step(now, b)), past = step(b, now), bone = at(S.BONE).xyz, col = pick(S.COL0, v2.w).xyz, c = bone.mul(.80).toVar(), o = float(1).toVar();
    If(v2.z.lessThan(.5), () => { // rides with the song. Now: white hot, and the part already sung keeps the singer's colour. Over: steps back.
      const run = saturate(now.sub(a).div(max(b.sub(a), 1e-4))), swept = step(tP.w.div(v0.z), run), wait = mix(bone.mul(.80), col, mix(step(.5, v2.w).mul(.75), 0, v3.z)); c.assign(mix(wait, mix(bone.mul(1.25), mix(col, bone, .25).mul(1.6), swept.mul(v3.z.oneMinus())), live)); c.assign(mix(c, mix(bone.mul(.26), bone.mul(.80), v3.w.max(0).mul(v3.z)), past)); o.assign(veil(tP.z).mul(at(S.PITCH).w).mul(v3.y));
    }).ElseIf(v2.z.lessThan(1.5), () => { const N = at(S.NEXT), on = abs(v3.x.sub(N.x)).lessThan(.5).select(N.y, float(0)).add(abs(v3.x.sub(N.z)).lessThan(.5).select(N.w, float(0))); c.assign(bone.mul(.38)); o.assign(on.mul(fall(V.x.sub(.09), V.x.sub(.03), tP.z))); })
      .ElseIf(v2.z.lessThan(2.5), () => { c.assign(mix(bone.mul(.62), col, v3.z)); o.assign(v3.y); }).Else(() => { c.assign(at(S.VENOM).xyz); o.assign(at(S.LOOK).y.mul(veil(tP.z))); });
    ink.mulAssign(o); return vec4(c.mul(ink), ink);
  })();
  return flat('text', clip(pos), frag);
}
