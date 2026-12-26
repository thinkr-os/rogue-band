import { abs, attribute, cos, dot, exp, float, floor, fract, makeMaterial, max, min, mix, normalize, reflect, saturate, sin, smoothstep, step, texture, v as vary, vec2, vec3, vec4, fall } from '../tsl.js';
import { select } from 'three/tsl';
import { ICON_COLS, ICON_ROWS } from '../textures.js';
import { ICONS } from '../icons.js';
import { ZONE } from '../geometry.js';
import { BOARD } from '../layout.js';
import { CRASH, FLOOR, HAT, SNARE, TOM } from '../../../drums/lanes.js';

const VENOM = vec3(.56, 1, .012), WHITE = vec3(1, .95, .86), INK = vec3(.010, .009, .012);
/**
 * Lacquer and metal of the drum notes, lit by the same studio as the guitar's gems and dressed by the same looks (plating, gloss, glow).
 * i0 = x, y, d, lane (-1 = kick)   i1 = scale xyz, trim (accent 0..1; on the kick: 1 accent, 2 Villainy, 3 both)   i2 = opacity, crumble 0..1, dead 0..1, seed
 * Every pad carries a mark of its own, always: two wires, a dot, a ring, a split edge, rays. In the colour-blind setting the big symbols of the guitar take over.
 */
export function padMaterial(B, part, icons) {
  const { S, at, pick, inst } = B, i0 = inst(0), i1 = inst(1), i2 = inst(2), chunk = attribute('chunk', 'vec4'), lane = i0.w, col = select(lane.lessThan(-.5), at(S.OPEN).xyz, pick(S.COL0, max(lane, 0)).xyz);
  // the same way of falling apart as a guitar gem
  const c = i2.y, a0 = attribute('position', 'vec3').mul(i1.xyz), n0 = attribute('normal', 'vec3'), cc = chunk.xyz.mul(i1.xyz), rnd = chunk.w, ang = c.mul(rnd.mul(9).sub(3)), ca = cos(ang), sa = sin(ang);
  const spin = (p) => { const q = vec3(p.x.mul(ca).sub(p.y.mul(sa)), p.x.mul(sa).add(p.y.mul(ca)), p.z); return vec3(q.x, q.y.mul(ca).sub(q.z.mul(sa)), q.y.mul(sa).add(q.z.mul(ca))); };
  const out = vec3(cc.x.mul(2.6), rnd.mul(1.7).add(.55).sub(c.mul(rnd.mul(1.1).add(.75))), cc.z.mul(2.2).add(.5)), p1 = cc.add(spin(a0.sub(cc)).mul(float(1).sub(c.mul(.45)))).add(out.mul(c)).add(vec3(i0.x, i0.y, i0.z.negate()));
  const vP = vary(B.warp(p1), 'vP'), vN = vary(spin(n0), 'vN'), vL = vary(attribute('position', 'vec3'), 'vL'), vA = vary(B.aux, 'vA'), vC = vary(col, 'vC'), vS = vary(i2, 'vS'), vD = vary(i0.z, 'vD'), vLane = vary(lane, 'vLane'), vT = vary(i1.w, 'vT');

  const N = normalize(vN), V = normalize(B.eye().sub(vP)), R = reflect(V.negate(), N), F = B.fresnel(saturate(dot(N, V))), zone = vA.x, is = (z) => step(abs(zone.sub(z)), .5), star = at(S.STAR).x, met = at(S.METAL), beat = at(S.SONG).y, far = saturate(vD.div(at(S.WARP).y));
  const wear = smoothstep(.60, .78, B.noise(vec2(vL.x.mul(1.7).add(vL.y), vL.z.mul(1.7)).add(vS.w.mul(.37))).x), steel = mix(met.xyz, vec3(.20, .24, .10), star.mul(.75));
  const plate = (tint, rough) => tint.mul(B.studio(R, float(rough).add(wear.mul(.25)))).mul(mix(1, .72, wear)).add(tint.mul(N.y.mul(.05).add(.05)));
  const body = (k, inner = 1) => k.mul(N.y.mul(.42).add(.62).add(N.z.mul(.16))).add(k.mul(at(S.GEMK).x.mul(inner).mul(mix(.7, 1.3, far)))).add(B.studio(R, float(.12).add(wear.mul(.14))).mul(F.mul(.8).add(.02)).mul(at(S.CAPC).w));
  const metal = plate(steel, met.w), well = vC.mul(.05).add(B.studio(R, .3).mul(.03)), on = (l) => step(abs(vLane.sub(l)), .5);
  const symbol = (sx, sz) => { const k = max(vLane, 0).add(ICONS.indexOf('sym0')), u = vec2(vL.x.div(sx).add(.5), vL.z.div(sz).add(.5)).clamp(0, 1); return texture(icons, vec2(k.mod(ICON_COLS).add(u.x).div(ICON_COLS), floor(k.div(ICON_COLS)).add(u.y).div(ICON_ROWS))).x; };
  const cb = at(S.LOOK).y, r = vec2(vL.x.div(.44), vL.z.div(.33)).length();

  const face = body(vC, .5).mul(.72);   // flat tops catch all the light there is: held back until the paint comes out as the palette says, not as its pastel cousin
  let rgb = vec3(0); const put = (z, x) => { rgb = rgb.add(x.mul(is(z))); };
  if (part === 'drum') {
    const line = (z) => fall(.022, .036, abs(vL.z.sub(z))).mul(fall(.25, .28, abs(vL.x))), mark = on(SNARE).mul(max(line(-.075), line(.075))).add(on(TOM).mul(fall(.24, .30, r))).add(on(FLOOR).mul(fall(.07, .11, abs(r.sub(.48))))), sym = symbol(.50, .38);
    put(ZONE.METAL, mix(metal, WHITE.mul(1.2), vT.mul(.55))); put(ZONE.BODY, body(vC)); put(ZONE.WELL, well); put(ZONE.CAP, mix(mix(face, INK, mark.mul(.90).mul(cb.oneMinus())), WHITE.mul(1.05), sym.mul(cb)));
  } else if (part === 'cymbal') {
    const spoke = abs(fract(vA.y.mul(10)).sub(.5)), grooves = sin(r.mul(58)).mul(.07).add(.98), mark = on(HAT).mul(fall(.030, .055, abs(r.sub(.72)))).add(on(CRASH).mul(smoothstep(.30, .38, spoke)).mul(smoothstep(.46, .54, r))), sym = symbol(.62, .46);
    put(ZONE.METAL, mix(metal, WHITE.mul(1.2), vT.mul(.55))); put(ZONE.BODY, mix(mix(face.mul(grooves), INK, mark.mul(.88).mul(cb.oneMinus())), WHITE.mul(1.05), sym.mul(cb))); put(ZONE.GLOW, mix(mix(body(vC, .9), INK, on(HAT).mul(.85).mul(cb.oneMinus())), WHITE.mul(1.05), sym.mul(cb))); put(ZONE.WELL, well);
  } else if (part === 'collar') {
    put(ZONE.METAL, plate(steel.mul(.8), .25)); put(ZONE.WELL, INK); put(ZONE.GLOW, WHITE.mul(beat.mul(.25).add(1.15)));
  } else { // kick
    const loud = step(.5, vT.mod(2)), venom = step(1.5, vT), tint = mix(vC, VENOM.mul(1.05), venom), chev = step(.5, fract(abs(vL.x).mul(2.4).sub(abs(vL.z).mul(2.2)))), core = fall(.02, .045, abs(vL.z));
    put(ZONE.METAL, metal); put(ZONE.WELL, INK); put(ZONE.BODY, body(tint, .9)); put(ZONE.GLOW, tint.mul(loud.mul(.7).add(.9)).mul(mix(1, beat.mul(.5).add(.9), venom)));
    put(ZONE.CAP, mix(body(tint, 1).mul(.86), mix(tint.mul(.35), WHITE.mul(1.5), max(chev, core)), loud));
  }
  const dead = vS.z, ash = vec3(.15, .14, .132).mul(N.y.mul(.6).add(.5)).add(B.studio(R, .7).mul(.07)).mul(mix(1, .5, wear)).add(vC.mul(.16)); rgb = mix(rgb, ash, dead);
  const hide = at(S.MOD), sight = smoothstep(hide.x.sub(1.6), hide.x.add(1.6), vD).mul(fall(hide.y.sub(1.6), hide.y.add(1.6), vD));
  return makeMaterial('drum-' + part, { vertex: B.place(p1), fragment: vec4(rgb, vS.x.mul(B.fade(vD)).mul(sight).mul(float(1).sub(smoothstep(.70, 1, vS.y)))), blend: 'solid' });
}

/** The kick at the strike line: light that runs along the whole bar, over the rims, and dies away. One quad. i0 = age, strength, 0, 0   i1 = rgb, width   z runs away from the player: the other way round the quad faces down and is never drawn. */
export function thumpMaterial(B) {
  const { S, at, inst } = B, g = attribute('position', 'vec3'), i0 = inst(0), i1 = inst(1), z = g.z.mul(2).oneMinus(), half = BOARD.half + .1, p = vec3(g.x.mul(half), .06, z.mul(1.25)), vX = abs(vary(g.x, 'vX')), vZ = vary(z, 'vZ'), vI = vary(i0, 'vI'), vC = vary(i1, 'vC');
  const k = exp(vI.x.mul(-9)).mul(vI.y), off = vX.sub(saturate(vI.x.mul(9))).div(.16), wave = exp(off.mul(off).negate()).mul(exp(vI.x.mul(-7))).mul(vI.y), line = exp(vZ.mul(vZ).mul(-190)), halo = exp(vZ.mul(vZ).mul(-6)), ends = fall(.90, 1, vX);
  return makeMaterial('drum-thump', { vertex: B.place(p), fragment: vec4(vC.xyz.mul(k.mul(line.mul(.60).add(halo.mul(.045))).add(wave.mul(line.mul(.55).add(halo.mul(.05))))).mul(ends).mul(mix(1, .5, min(1, at(S.TENSION).w))), 0), blend: 'add', depthTest: false });
}
