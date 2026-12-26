import { attribute, cos, dot, float, floor, fract, max, min, mix, normalize, pow, reflect, saturate, sin, smoothstep, step, texture, v as vary, vec2, vec3, vec4, makeMaterial, fall, abs } from './tsl.js';
import { select } from 'three/tsl';
import { ICON_COLS, ICON_ROWS } from './textures.js';
import { ICONS } from './icons.js';
import { ZONE } from './geometry.js';

/**
 * One lacquered-metal shader for every lofted object on the board, specialised per part at build time.
 * Instances: i0 = x, y, d, lane (-1 open, -2 plain)   i1 = scale xyz, yaw   i2 = glow, crumble 0..1, dead 0..1, seed or icon id
 */
export function solidMaterial(B, part, { icons, noteFade = true } = {}) {
  const { S, at, pick, inst } = B, i0 = inst(0), i1 = inst(1), i2 = inst(2), chunk = attribute('chunk', 'vec4');
  const lane = i0.w, col = select(lane.lessThan(-.5), at(S.OPEN).xyz, pick(S.COL0, max(lane, 0)).xyz);

  // ---- vertex: scale, crumble along pre-cut chunks, yaw, ride the board
  const c = i2.y, a0 = attribute('position', 'vec3').mul(i1.xyz), n0 = attribute('normal', 'vec3'), cc = chunk.xyz.mul(i1.xyz), rnd = chunk.w;
  const ang = c.mul(rnd.mul(9).sub(3)), ca = cos(ang), sa = sin(ang), spin = (p) => { const q = vec3(p.x.mul(ca).sub(p.y.mul(sa)), p.x.mul(sa).add(p.y.mul(ca)), p.z); return vec3(q.x, q.y.mul(ca).sub(q.z.mul(sa)), q.y.mul(sa).add(q.z.mul(ca))); };
  const out = vec3(cc.x.mul(2.6), rnd.mul(1.7).add(.55).sub(c.mul(rnd.mul(1.1).add(.75))), cc.z.mul(2.2).add(.5));
  const p0 = cc.add(spin(a0.sub(cc)).mul(float(1).sub(c.mul(.45)))).add(out.mul(c)), n1 = spin(n0);
  const cy = cos(i1.w), sy = sin(i1.w), yaw = (p) => vec3(p.x.mul(cy).add(p.z.mul(sy)), p.y, p.z.mul(cy).sub(p.x.mul(sy)));
  const p1 = yaw(p0).add(vec3(i0.x, i0.y, i0.z.negate()));
  const vP = vary(B.warp(p1), 'vP'), vN = vary(yaw(n1), 'vN'), vL = vary(attribute('position', 'vec3'), 'vL'), vA = vary(B.aux, 'vA'), vC = vary(col, 'vC'), vS = vary(i2, 'vS'), vD = vary(i0.z, 'vD'), vLane = vary(lane, 'vLane');

  // ---- fragment
  const N = normalize(vN), V = normalize(B.eye().sub(vP)), R = reflect(V.negate(), N), NV = saturate(dot(N, V)), F = B.fresnel(NV);
  const zone = vA.x, is = (z) => step(abs(zone.sub(z)), .5), glow = vS.x, dead = vS.z, star = at(S.STAR), met = at(S.METAL), cap = at(S.CAPC), beat = at(S.SONG).y;
  const grain = B.noise(vec2(vL.x.mul(1.7).add(vL.y), vL.z.mul(1.7).add(vL.y.mul(.6))).add(vS.w.mul(.37))), wear = smoothstep(.60, .78, grain.x);
  const far = saturate(vD.div(at(S.WARP).y));
  const venom = vec3(.56, 1, .012), brass = vec3(.60, .33, .085), white = vec3(1, .95, .86);
  const icon = (id, uv) => { const u = uv.clamp(.0, 1), k = float(id), cx = k.mod(ICON_COLS), cy = floor(k.div(ICON_COLS)); return texture(icons, vec2(cx.add(u.x).div(ICON_COLS), cy.add(u.y).div(ICON_ROWS))).x; };
  const symbolUV = (sx, sz) => vec2(vL.x.div(sx).add(.5), vL.z.div(sz).add(.5));
  const starred = star.x;

  const plate = (tint, rough) => tint.mul(B.studio(R, float(rough).add(wear.mul(.25)))).mul(mix(1, .72, wear)).add(tint.mul(N.y.mul(.05).add(.05)));
  const steel = mix(met.xyz, vec3(.20, .24, .10), starred.mul(.75));
  const body = (c, inner = 1) => { // lacquer over the lane colour: diffuse wrap, clear coat, light from inside
    const gloss = cap.w, wrap = N.y.mul(.42).add(.62).add(N.z.mul(.16)); const spec = B.studio(R, float(.10).add(wear.mul(.14))).mul(F.mul(.8).add(.022)).mul(gloss);
    return c.mul(wrap).add(c.mul(at(S.GEMK).x.mul(inner).mul(mix(.7, 1.3, far)))).add(spec);
  };
  const metal = plate(steel, met.w), well = vC.mul(.05).add(B.studio(R, .3).mul(.03));
  const symbol = (k, sx, sz) => at(S.LOOK).y.mul(icon(max(vLane, 0).add(ICONS.indexOf('sym0')), symbolUV(sx, sz))).mul(step(-.5, vLane)).mul(k);

  let rgb = vec3(0), alpha = null;
  const put = (z, x) => { rgb = rgb.add(x.mul(is(z))); };
  if (part === 'strum') {
    const sym = symbol(1, .44, .34); put(ZONE.METAL, metal); put(ZONE.BODY, body(vC)); put(ZONE.WELL, well);
    put(ZONE.CAP, mix(vC.mul(.42).add(plate(cap.xyz, .3).mul(.40)), white.mul(1.05), sym)); // no dark centre: that is what a tap looks like
  } else if (part === 'hopo') {
    const sym = symbol(1, .40, .30), r = saturate(vL.x.div(.24).pow(2).add(vL.z.div(.135).pow(2)));
    put(ZONE.BODY, body(vC)); put(ZONE.WELL, well); put(ZONE.CAP, mix(white.mul(1.75), vC.mul(1.2).add(.75), smoothstep(.35, 1, r)).mul(N.y.mul(.35).add(.65)).add(B.studio(R, .1).mul(.12)).mul(float(1).sub(sym.mul(.94))));
  } else if (part === 'tap') {
    const sym = symbol(1, .34, .26);
    put(ZONE.BODY, body(vC, .7).mul(.62)); put(ZONE.GLOW, body(vC, 2.4).mul(1.25)); put(ZONE.WELL, vec3(.006).add(B.studio(R, .12).mul(F.mul(.8).add(.05))).add(vC.mul(sym).mul(1.3)));
  } else if (part === 'shell') {
    const tip = smoothstep(.1, 1, vA.z); put(ZONE.METAL, plate(vec3(.10, .13, .045), .25)); put(ZONE.WELL, vec3(.01)); put(ZONE.GLOW, venom.mul(tip.mul(1.15).add(.35)).mul(beat.mul(.55).add(.85)).mul(mix(1, 1.35, far)).add(B.studio(R, .2).mul(.12)));
  } else if (part === 'cage') {
    put(ZONE.METAL, plate(brass.mul(1.5), .22)); put(ZONE.WELL, vec3(.01)); put(ZONE.GLOW, vec3(1, .62, .18).mul(beat.mul(.8).add(.9)));
  } else if (part === 'open') {
    const hopo = step(.5, glow), line = fall(.03, .055, abs(vL.z)), notch = step(.42, abs(vL.x)); const chev = step(.5, fract(abs(vL.x).mul(2.2).sub(abs(vL.z).mul(1.6))));
    put(ZONE.METAL, metal); put(ZONE.BODY, body(vC)); put(ZONE.CAP, body(vC, 1.6).mul(mix(.8, 1.08, chev)).add(white.mul(1.8).mul(hopo).mul(line).mul(notch)));
    const mask = icon(ICONS.indexOf('skull'), symbolUV(.50, .40)); put(ZONE.WELL, mix(vec3(.012), mix(vC.mul(1.5).add(.1), white.mul(1.7), hopo), mask));
  } else if (part === 'roll') {
    const haz = step(.5, fract(vL.x.mul(3.2).add(vL.z.mul(2.2)).add(at(S.TIME).x.mul(1.6)))); put(ZONE.METAL, plate(steel, met.w)); put(ZONE.WELL, well); put(ZONE.BODY, body(vC)); put(ZONE.CAP, mix(vec3(.012), body(vC, 2.2).mul(1.15), haz).mul(float(1).sub(symbol(.9, .4, .3))).add(white.mul(symbol(1.2, .4, .3))));
  } else if (part === 'link') {
    put(ZONE.METAL, plate(steel.mul(.8), .3)); put(ZONE.GLOW, mix(vec3(.55, .52, .47), venom.mul(1.1), starred).mul(N.y.mul(.5).add(.5)));
  } else if (part === 'housing') { // glow = pressed amount
    const lit = vC.mul(glow.mul(1.7).add(.42)); put(ZONE.METAL, plate(mix(steel.mul(.62), vC, .05), met.w.add(.06))); put(ZONE.GLOW, lit); put(ZONE.WELL, vC.mul(glow.mul(.5).add(.03)));
  } else if (part === 'plunger') {
    const sym = symbol(1, .40, .30); put(ZONE.METAL, plate(steel.mul(.7), .25)); put(ZONE.BODY, body(vC.mul(glow.mul(.55).add(.34)), glow.mul(3).add(.35)).add(vC.mul(glow).mul(.55))); put(ZONE.CAP, mix(plate(vec3(.05), .35).add(vC.mul(glow.mul(1.5).add(.03))).add(white.mul(glow.mul(glow).mul(.35))), white, sym));
  } else if (part === 'screw') {
    const slot = max(fall(.018, .026, abs(vL.x)), fall(.018, .026, abs(vL.z))).mul(fall(.066, .076, vL.xz.length())); put(ZONE.METAL, plate(steel.mul(.8), .28)); put(ZONE.CAP, plate(steel.mul(.8), .28).mul(float(1).sub(slot.mul(.93))).add(at(S.RAIL).xyz.mul(at(S.TENSION).x).mul(slot).mul(1.4)));
  } else if (part === 'bridge') {
    const holes = step(.35, abs(fract(vL.x.mul(1)).sub(.5))); put(ZONE.METAL, plate(steel.mul(.55), .30)); put(ZONE.WELL, vec3(.012)); put(ZONE.CAP, plate(vec3(.085, .080, .078), .42).mul(holes.mul(.3).add(.7)).mul(B.noise(vec2(vL.x.mul(.05), vL.z.mul(1.9))).z.mul(.7).add(.65))); put(ZONE.GLOW, at(S.RAIL).xyz.mul(at(S.RAIL).w).mul(.9));
  } else if (part === 'talon') { // shadow hands: smoke-black skin, lit rim, bright nail. i2.x = strike amount
    const rim = pow(float(1).sub(NV), 2.6), c = pick(S.POWC0, 0).xyz; const wisp = B.noise(vec2(vA.y.mul(.7), vA.z.mul(.8).sub(at(S.TIME).x.mul(.35)).add(vS.w))).x;
    const skin = vec3(.010, .008, .014).add(vC.mul(rim).mul(1.5)).add(B.studio(R, .25).mul(.05)); rgb = mix(skin, mix(vec3(.55, .5, .44).mul(B.studio(R, .2).add(.3)), vC.mul(2.2), glow), step(1.5, zone)); alpha = saturate(vS.z.oneMinus()).mul(fall(.0, .28, vA.z).oneMinus().mul(.45).add(.55)).mul(smoothstep(.0, .25, vA.z.add(wisp.mul(.25)).sub(.1)));
  }
  if (part !== 'talon' && part !== 'screw' && part !== 'bridge') { // dead notes turn to cold ash
    const fret = part === 'housing' || part === 'plunger', ash = vec3(.15, .14, .132).mul(N.y.mul(.6).add(.5)).add(B.studio(R, .7).mul(.07)).mul(mix(1, .5, wear)).add(vC.mul(fret ? .035 : .16)); rgb = mix(rgb, ash, fret ? dead.mul(.85) : dead);
    if (part !== 'housing' && part !== 'plunger') rgb = rgb.mul(glow.mul(part === 'open' || part === 'link' ? 0 : 1).add(1));
  }
  const hide = at(S.MOD), sight = noteFade ? smoothstep(hide.x.sub(1.6), hide.x.add(1.6), vD).mul(fall(hide.y.sub(1.6), hide.y.add(1.6), vD)) : float(1);
  const a = (alpha || float(1)).mul(B.fade(vD)).mul(sight).mul(float(1).sub(smoothstep(.70, 1, vS.y)));
  return makeMaterial(part, { vertex: B.place(p1), fragment: vec4(rgb, a), blend: 'solid', depthWrite: part !== 'talon' });
}
