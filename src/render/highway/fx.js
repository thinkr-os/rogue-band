import * as THREE from 'three/webgpu';
import { abs, attribute, clamp, cos, dot, exp, float, floor, fract, max, min, mix, normalize, pow, saturate, sin, smoothstep, step, texture, v as vary, vec2, vec3, vec4, makeMaterial, fall } from './tsl.js';
import { atan, select } from 'three/tsl';
import { BOARD } from './layout.js';
import { GLYPH_COLS, GLYPH_ROWS, ICON_COLS, ICON_ROWS } from './textures.js';

const VENOM = vec3(.56, 1, .012);
const corner = () => attribute('position', 'vec3'); // sheet(1,1): x -1..1, z 0..1

/**
 * Sparks, embers, dust, blood, coins. Everything is a function of age, so a spawn is one write.
 * i0 = x, y, d, birth  i1 = vx, vy, vd, life  i2 = rgb, size  i3 = kind (0 spark, 1 ember, 2 smoke, 3 drop, 4 shard), gravity, drag, seed
 */
export function particleMaterial(B) {
  const { S, at, inst } = B, g = corner(), i0 = inst(0), i1 = inst(1), i2 = inst(2), i3 = inst(3), now = at(S.TIME).x, age = now.sub(i0.w), t = saturate(age.div(i1.w.max(.001))), alive = step(0, age).mul(step(age, i1.w)).mul(step(.001, i1.w));
  const kind = i3.x, drag = i3.z, travel = float(1).sub(exp(drag.mul(age).negate())).div(drag), curl = sin(age.mul(i3.w.mul(5).add(4)).add(i3.w.mul(40))).mul(step(.5, kind)).mul(.10);
  const posAt = (tr, a) => vec3(i0.x.add(i1.x.mul(tr)).add(curl), i0.y.add(i1.y.mul(tr)).sub(i3.y.mul(a).mul(a).mul(.5)).max(.02), i0.z.add(i1.z.mul(tr)).negate());
  const c0 = B.project(B.warp(posAt(travel, age))), a1 = age.sub(.028).max(0), c1 = B.project(B.warp(posAt(float(1).sub(exp(drag.mul(a1).negate())).div(drag), a1)));
  const P = at(S.PROJ), aspect = P.y.div(P.x), dir = c0.xy.div(c0.w).sub(c1.xy.div(c1.w)).mul(vec2(aspect, 1)), len = dir.length().max(1e-5), u = dir.div(len), streak = step(kind, .5).add(step(2.5, kind).mul(step(kind, 3.5)));
  const grow = select(kind.sub(2).abs().lessThan(.5), t.sqrt().mul(2.4).add(.5), float(1).sub(t.mul(t)).mul(.8).add(.2)), px = i2.w.mul(grow).mul(P.y).div(c0.w), long = px.add(len.mul(streak).mul(.6));
  const q = vec2(g.x, g.z.mul(2).sub(1)), off = u.mul(q.y).mul(long).add(vec2(u.y.negate(), u.x).mul(q.x).mul(px)), tail = u.mul(len.mul(streak).mul(-.5));
  const pos = vec4(c0.xy.add(off.add(tail).div(vec2(aspect, 1)).mul(c0.w)), c0.z, c0.w), clip = mix(vec4(0, 0, 2, 1).mul(c0.w), pos, alive);
  const vQ = vary(q, 'vQ'), vT = vary(t, 'vT'), vC = vary(i2.xyz, 'vC'), vK = vary(kind, 'vK'), vSeed = vary(i3.w, 'vSeed'), vF = vary(B.fade(i0.z), 'vF');
  const shard = step(3.5, vK), r = mix(vQ.length(), abs(vQ.x.mul(vSeed.mul(.8).add(.8))).add(abs(vQ.y)), shard), soft = saturate(r.oneMinus()), smoky = step(vK.sub(2).abs(), .5), solid = step(2.5, vK), hard = fall(.70, .95, r), nz = B.noise(vQ.mul(.17).add(vec2(vSeed, vT.mul(.12)))).x;
  const spark = vC.mul(pow(soft, 1.6).mul(2.6)).add(vec3(1, .9, .75).mul(pow(soft, 6)).mul(1.8)).mul(vT.oneMinus()), sa = soft.mul(soft).mul(nz.mul(1.5)).mul(vT.oneMinus()).mul(.55);
  const rgb = mix(mix(spark, vC.mul(sa), smoky), vC.mul(vQ.y.mul(.35).add(.75)).add(pow(saturate(float(1).sub(vQ.sub(vec2(-.3, .35)).length().mul(2.2))), 2).mul(.7).mul(shard.oneMinus())).mul(hard), solid), a = mix(mix(float(0), sa, smoky), hard, solid);
  return makeMaterial('particle', { vertex: clip, fragment: vec4(rgb, a).mul(vF), blend: 'premul', side: THREE.DoubleSide });
}

/**
 * One standing flame per lane. i0 = x, y, 0, lane. Reads HOT[lane] = burn, age, power. Shape comes from two scrolling noise reads.
 */
export function flameMaterial(B) {
  const { S, at, pick, inst } = B, g = corner(), i0 = inst(0), lane = i0.w, H = pick(S.HOT0, lane), t = at(S.TIME).x, A = at(S.FLA), M = at(S.FLB), E = at(S.FLC);
  const hit = H.z.mul(exp(H.y.mul(-6.5))), burn = H.x, power = max(hit, burn.mul(.62)), rise = smoothstep(0, .05, H.y).mul(.35).add(.65), h = power.mul(1.15).add(.2).mul(E.w).mul(rise), w = float(.50).add(power.mul(.22));
  const base = vec3(pick(S.LANE0, lane).w, .16, -.10), vertex = B.billboard(base, vec2(g.x.mul(w), g.z.mul(h).sub(.10)));
  const vU = vary(vec2(g.x, g.z), 'vU'), vP = vary(power, 'vP'), vL = vary(lane, 'vL'), vC = vary(pick(S.COL0, lane).xyz, 'vC');
  const y = vU.y, sway = B.noise(vec2(vL.mul(.21).add(vU.x.mul(.12)), y.mul(.22).sub(t.mul(.85)))).x.sub(.5), n = B.noise(vec2(vU.x.mul(.20).add(sway.mul(.12)).add(vL.mul(.37)), y.mul(.30).sub(t.mul(1.45)))).x;
  const px = vU.x.add(sway.mul(y).mul(1.5)), body = float(1).sub(abs(px).div(smoothstep(-.02, .20, y).sqrt().mul(pow(y.oneMinus(), .75)).mul(.92).add(.04))), heat = saturate(body.mul(1.15).add(n.sub(.55).mul(1.55)).sub(y.mul(y).mul(.75))).mul(smoothstep(0, .12, y)).mul(saturate(vP.mul(4))).mul(fall(.62, .96, abs(vU.x)));
  const tint = (c, k) => mix(c, vC.mul(k), A.w), hot = tint(E.xyz, .55).mul(smoothstep(.03, .30, heat)).mul(.85).add(tint(M.xyz, 1.4).mul(smoothstep(.22, .70, heat)).mul(1.05)).add(mix(A.xyz, vec3(1), A.w.mul(.4)).mul(smoothstep(.62, 1, heat)).mul(1.1));
  const smoke = M.w.mul(smoothstep(.04, .35, heat)).mul(fall(.30, .75, heat)).mul(.85);
  return makeMaterial('flame', { vertex, fragment: vec4(hot.mul(mix(1, .75, smoke)), max(smoke, smoothstep(.12, .6, heat).mul(.62))), blend: 'premul', depthTest: false, side: THREE.DoubleSide });
}

/** Fire crawling along both rails (fever, amp fire). i0 = side, phase, d, width */
export function railFireMaterial(B) {
  const { S, at, inst } = B, g = corner(), i0 = inst(0), t = at(S.TIME).x, F = at(S.FIRE), M = at(S.FLB), A = at(S.FLA), E = at(S.FLC), star = at(S.STAR).x, level = max(F.x, at(S.TENSION).z.mul(.50)), local = saturate(level.mul(1.35).sub(i0.z.div(BOARD.length).mul(.35)));
  const h = local.mul(1.55).add(.05).mul(sin(t.mul(2.1).add(i0.y.mul(6.283))).mul(.18).add(1)), vertex = B.billboard(vec3(i0.x.mul(BOARD.half + .20), .10, i0.z.negate()), vec2(g.x.mul(i0.w).mul(local.mul(.5).add(.5)), g.z.mul(h).sub(.05)));
  const vU = vary(vec2(g.x, g.z), 'vU'), vI = vary(i0, 'vI'), vL = vary(local, 'vL'), y = vU.y, n = B.noise(vec2(vU.x.mul(.20).add(vI.y), y.mul(.28).sub(t.mul(mix(.8, 1.2, fract(vI.y.mul(7))))))).x, sway = B.noise(vec2(vI.y.mul(3.1), y.mul(.2).sub(t.mul(.6)))).w.sub(.5);
  const heat = saturate(float(1).sub(abs(vU.x.add(sway.mul(y).mul(1.3))).div(mix(1, .12, y))).add(n.sub(.58).mul(1.6)).sub(y.mul(y).mul(.8))).mul(smoothstep(0, .22, y)).mul(saturate(vL.mul(5))).mul(fall(.55, .95, abs(vU.x)));
  const pal = E.xyz.mul(smoothstep(.03, .3, heat)).mul(1.1).add(M.xyz.mul(smoothstep(.25, .65, heat)).mul(1.3)).add(A.xyz.mul(smoothstep(.6, .98, heat)).mul(1.3)), c = mix(pal, VENOM.mul(pow(heat, 1.3)).mul(2).add(smoothstep(.7, 1, heat)), star.mul(.85));
  return makeMaterial('railfire', { vertex, fragment: vec4(c.mul(B.fade(vI.z)).mul(mix(1, .62, at(S.TENSION).w)), 0), blend: 'add', depthTest: false, side: THREE.DoubleSide });
}

/** Rings, flashes and scorch on the board. i0 = x, y, d, birth  i1 = r0, r1, life, style (0 ring, 1 double, 2 starburst, 3 flash, 4 scorch, 5 dust ring)  i2 = rgb, squash */
export function ringMaterial(B) {
  const { S, at, inst } = B, g = corner(), i0 = inst(0), i1 = inst(1), i2 = inst(2), age = at(S.TIME).x.sub(i0.w), t = saturate(age.div(i1.z.max(.001))), alive = step(0, age).mul(step(age, i1.z)).mul(step(.001, i1.z));
  const r = mix(i1.x, i1.y, float(1).sub(pow(float(1).sub(t), 3))).mul(alive), q = vec2(g.x, g.z.mul(2).sub(1)), p = vec3(i0.x.add(q.x.mul(r)), i0.y.add(.03), i0.z.negate().add(q.y.mul(r).mul(i2.w)));
  const vQ = vary(q, 'vQ'), vT = vary(t, 'vT'), vC = vary(i2.xyz, 'vC'), vS = vary(i1.w, 'vS'), vX = vary(p.x, 'vX'), vF = vary(B.fade(i0.z), 'vF').mul(fall(BOARD.half + .1, BOARD.half + .75, abs(vX))), R = vQ.length(), a = atan(vQ.y, vQ.x), is = (k) => step(abs(vS.sub(k)), .5);
  const band = (c, w) => { const e = R.sub(c).div(w); return exp(e.mul(e).negate()); }, th = mix(.075, .022, vT), ring = band(.86, th), dbl = band(.90, th.mul(.8)).add(band(.60, th.mul(.7)).mul(.7));
  const ray = pow(abs(cos(a.mul(6).add(sin(a.mul(3)).mul(.4)))), 14).mul(fall(.12, .95, R)).mul(smoothstep(.10, .25, R)), flash = pow(saturate(R.oneMinus()), 2.4), nz = B.noise(vQ.mul(.22).add(vT.mul(.05))).x;
  const lum = is(0).mul(ring).add(is(1).mul(dbl)).add(is(2).mul(ray.mul(1.5).add(band(.88, th.mul(.7)).mul(.6)))).add(is(3).mul(flash.mul(1.6))).add(is(5).mul(band(.75, .22).mul(nz.mul(1.6)).mul(.5))).mul(pow(vT.oneMinus(), 1.6)), scorch = is(4).mul(fall(.2, .95, R.add(nz.sub(.5).mul(.7)))).mul(fall(.55, 1, vT));
  const ember = is(4).mul(band(.55, .3)).mul(smoothstep(.55, .75, nz)).mul(pow(vT.oneMinus(), 4));
  return makeMaterial('ring', { vertex: B.place(p), fragment: vec4(vC.mul(lum).mul(1.8).add(vec3(1.6, .4, .08).mul(ember)), scorch.mul(.75).add(is(5).mul(lum).mul(.4))).mul(vF), blend: 'premul', side: THREE.DoubleSide });
}

/** Lightning. i0 = x0, y0, d0, birth  i1 = x1, y1, d1, life  i2 = rgb, width  i3 = seed, jag, sag, hold (0 fades, 1 stays bright) */
export function boltMaterial(B) {
  const { S, at, inst } = B, g = attribute('position', 'vec3'), i0 = inst(0), i1 = inst(1), i2 = inst(2), i3 = inst(3), now = at(S.TIME).x, age = now.sub(i0.w), t = saturate(age.div(i1.w.max(.001))), alive = step(0, age).mul(step(age, i1.w)).mul(step(.001, i1.w));
  const step30 = floor(now.mul(26)).mul(.137).fract(), sd = i3.x.add(step30), a = vec3(i0.x, i0.y, i0.z.negate()), b = vec3(i1.x, i1.y, i1.z.negate());
  const jag = (s) => { const env = sin(s.mul(3.1416)).max(0).pow(.6), n1 = B.noise(vec2(s.mul(.33).add(sd), sd.mul(3.7))).level(0), n2 = B.noise(vec2(s.mul(1.4).add(sd.mul(1.9)), sd.mul(5.1).add(.4))).level(0); return vec3(n1.x.sub(.5).mul(2.2).add(n2.w.sub(.5).mul(.9)), n1.w.sub(.35).mul(1.5).add(n2.x.sub(.5).mul(.5)), n1.y.sub(.5).mul(.5)).mul(env).mul(i3.y).add(vec3(0, env.mul(i3.z), 0)); };
  const at3 = (s) => mix(a, b, s).add(jag(s)), s0 = g.z, e = .02, p0 = B.project(B.warp(at3(s0))), p1 = B.project(B.warp(at3(s0.add(e).min(1.02)))), P = at(S.PROJ), asp = P.y.div(P.x);
  const dir = p1.xy.div(p1.w).sub(p0.xy.div(p0.w)).mul(vec2(asp, 1)), u = dir.div(dir.length().max(1e-5)), w = i2.w.mul(P.y).div(p0.w).mul(mix(1, .5, s0)), off = vec2(u.y.negate(), u.x).mul(g.x.mul(w)).div(vec2(asp, 1)).mul(p0.w);
  const clip = mix(vec4(0, 0, 2, 1), vec4(p0.xy.add(off), p0.z, p0.w), alive), vX = vary(g.x, 'vX'), vT = vary(t, 'vT'), vC = vary(i2.xyz, 'vC'), vS = vary(vec3(s0, i3.x, i3.w), 'vS'), vF = vary(B.fade(mix(i0.z, i1.z, s0)), 'vF');
  const ax = abs(vX), core = fall(.05, .20, ax), halo = pow(saturate(ax.oneMinus()), 2.6), flick = mix(step(.28, fract(sin(floor(now.mul(33)).add(vS.y.mul(91))).mul(437.5))), 1, mix(.45, .8, vS.z)), env = mix(pow(vT.oneMinus(), 1.4), fall(.8, 1, vT), vS.z);
  return makeMaterial('bolt', { vertex: clip, fragment: vec4(vec3(1, 1, .96).mul(core).mul(2.6).add(vC.mul(halo).mul(1.5)).mul(flick).mul(env).mul(vF).mul(mix(1, .5, at(S.TENSION).w)), 0), blend: 'add', side: THREE.DoubleSide });
}

/** Rolling dark: blackout smoke and Shadow Clone / venom mist. Three drifting layers. i0 = layer 0..2, height, 0, 0 */
export function smokeMaterial(B) {
  const { S, at, inst } = B, g = attribute('position', 'vec3'), i0 = inst(0), F = at(S.FIRE), t = at(S.TIME), d = mix(.6, BOARD.length, g.z), p = vec3(g.x.mul(BOARD.half + .7), i0.y.add(sin(d.mul(.7).add(i0.x.mul(2)).add(t.x)).mul(.06)), d.negate()), on = max(F.y, F.z);
  const vX = vary(g.x, 'vX'), vD = vary(d, 'vD'), vL = vary(i0.x, 'vL'), uv = vec2(vX.mul(.30).add(vL.mul(.37)).add(t.x.mul(.011).mul(vL.add(1))), vD.add(t.y.mul(mix(.35, .75, vL.mul(.5)))).mul(.045).add(vL.mul(.21)));
  const a = B.noise(uv).x, b = B.noise(uv.mul(2.3).add(vec2(a.mul(.18), t.x.mul(.03)))).w, dens = smoothstep(.30, .72, a.mul(.65).add(b.mul(.45))), body = fall(.80, 1, abs(vX)), dark = F.y.mul(smoothstep(4.2, 7.6, vD)), mist = F.z.mul(fall(.0, 7, vD)).mul(.42);
  const cover = saturate(dark.mul(dens.mul(.55).add(.62)).add(mist.mul(dens))).mul(body).mul(B.fade(vD)), lit = pow(saturate(b.sub(a).mul(2.2).add(.25)), 2).mul(.055), tint = mix(vec3(.030, .029, .036).add(lit), at(S.POWC0).xyz.mul(.10).add(lit.mul(.4)), saturate(F.z));
  return makeMaterial('smoke', { vertex: mix(vec4(0, 0, 2, 1), B.place(p), step(.004, on)), fragment: vec4(tint, cover.mul(.82)), blend: 'alpha', side: THREE.DoubleSide });
}

/** Lettering. i0 = x, y, d, birth  i1 = w, h, glyph, mode (0 lies on the board, 1 faces you)  i2 = rgb, alpha  i3 = dx, dy, life (0 = until replaced), punch */
export function textMaterial(B, atlas) {
  const { S, at, inst } = B, g = corner(), i0 = inst(0), i1 = inst(1), i2 = inst(2), i3 = inst(3), age = at(S.TIME).x.sub(i0.w), life = i3.z, t = select(life.greaterThan(0), saturate(age.div(life.max(.001))), float(0));
  const pop = float(1).add(exp(age.mul(-16)).mul(i3.w)), rise = t.mul(t.oneMinus().mul(.4).add(.6)).mul(.45), q = vec2(g.x.mul(i1.x).add(i3.x), g.z.mul(2).sub(1).mul(i1.y).add(i3.y)).mul(pop);
  const flat = B.place(vec3(i0.x.add(q.x), i0.y, i0.z.negate().sub(q.y))), up = B.billboard(vec3(i0.x, i0.y, i0.z.negate()), q.add(vec2(0, rise))), vertex = mix(flat, up, step(.5, i1.w));
  const cell = vec2(i1.z.mod(GLYPH_COLS), floor(i1.z.div(GLYPH_COLS))), pad = .82, uv = vec2(cell.x.add(g.x.mul(.5 * pad).add(.5)).div(GLYPH_COLS), cell.y.add(float(.5).sub(g.z.sub(.5).mul(pad))).div(GLYPH_ROWS)), vU = vary(uv, 'vU'), vC = vary(i2, 'vC'), vT = vary(t, 'vT'), vM = vary(i1.w, 'vM'), vF = vary(mix(B.fade(i0.z), 1, step(.5, i1.w)), 'vF'), vY = vary(g.z, 'vY');
  const s = texture(atlas, vU), fill = smoothstep(.35, .62, s.x), outline = smoothstep(.30, .60, s.y), a = vC.w.mul(fall(.72, 1, vT)).mul(vF);
  return makeMaterial('text', { vertex, fragment: vec4(mix(vec3(.006, .005, .007), vC.xyz.mul(vY.mul(.5).add(.72)), fill), max(outline.mul(mix(.55, .92, vM)), fill).mul(a)), blend: 'alpha', depthTest: false, side: THREE.DoubleSide });
}

/** Loot icons floating in their cage, and emblems stamped on the board. i0 = x, y, d, birth  i1 = size, icon, mode (0 floats, 1 stamp), life  i2 = rgb, alpha */
export function iconMaterial(B, atlas) {
  const { S, at, inst } = B, g = corner(), i0 = inst(0), i1 = inst(1), i2 = inst(2), now = at(S.TIME).x, age = now.sub(i0.w), t = select(i1.w.greaterThan(0), saturate(age.div(i1.w.max(.001))), float(0)), q = vec2(g.x, g.z.mul(2).sub(1));
  const alive = step(age, i1.w.add(step(i1.w, 0).mul(1e6))), size = i1.x.mul(mix(1, exp(age.mul(-9)).mul(1.3).add(1), i1.z)).mul(alive), tilt = q.y.mul(size), flat = B.place(vec3(i0.x.add(q.x.mul(size)), i0.y, i0.z.negate().sub(tilt.mul(1.5)))), up = B.billboard(vec3(i0.x, i0.y, i0.z.negate()), q.mul(size)), vertex = mix(up, flat, i1.z);
  const cell = vec2(i1.y.mod(ICON_COLS), floor(i1.y.div(ICON_COLS))), uv = vec2(cell.x.add(g.x.mul(.5).add(.5)).div(ICON_COLS), cell.y.add(g.z.oneMinus()).div(ICON_ROWS)), vU = vary(uv, 'vU'), vQ = vary(q, 'vQ'), vC = vary(i2, 'vC'), vM = vary(i1.z, 'vM'), vT = vary(t, 'vT'), vF = vary(B.fade(i0.z), 'vF'), beat = at(S.SONG).y;
  const m = smoothstep(.35, .6, texture(atlas, vU).x), R = vQ.length(), disc = fall(.90, .97, R), rim = fall(.05, .10, abs(R.sub(.90))), badge = vec3(.010, .009, .012).add(vC.xyz.mul(rim).mul(beat.mul(.8).add(1.1))), face = mix(badge, mix(vC.xyz, vec3(1), .55).mul(1.55), m), stampA = m.mul(fall(.35, 1, vT)).mul(vC.w), stamp = vC.xyz.mul(1.25);
  const hide = at(S.MOD), vD = vary(i0.z, 'vD'), sight = mix(smoothstep(hide.x.sub(1.6), hide.x.add(1.6), vD).mul(fall(hide.y.sub(1.6), hide.y.add(1.6), vD)), 1, vM);
  return makeMaterial('icon', { vertex, fragment: vec4(mix(face, stamp, vM), mix(disc.mul(vC.w), stampA, vM).mul(vF).mul(sight)), blend: 'alpha', side: THREE.DoubleSide });
}

/** Light bar and halo at the strike line. */
export function strikeMaterial(B) {
  const { S, at } = B, g = corner(), z = g.z.mul(2).sub(1), p = vec3(g.x.mul(BOARD.half + .1), .05, z.mul(1.1)), vX = vary(g.x.mul(BOARD.half + .1), 'vX'), vZ = vary(z, 'vZ'), star = at(S.STAR).x, rail = at(S.RAIL), beat = at(S.SONG).y;
  const line = exp(vZ.mul(vZ).mul(-90)), halo = exp(vZ.mul(vZ).mul(-7)), c = mix(mix(vec3(.9, .82, .68), rail.xyz, .5), VENOM, star), flinch = at(S.MULT).w, ends = fall(.86, 1, abs(vX).div(BOARD.half + .1));
  return makeMaterial('strike', { vertex: B.place(p), fragment: vec4(c.mul(line.mul(beat.mul(.35).add(.22)).add(halo.mul(beat.mul(.05).add(.02)))).add(vec3(1.4, .05, .02).mul(flinch).mul(halo.mul(.35).add(line))).mul(ends), 0), blend: 'add' });
}
export { corner };
