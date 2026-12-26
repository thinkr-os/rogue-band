import * as THREE from 'three/webgpu';
import { abs, attribute, clamp, dot, exp, float, floor, fract, max, min, mix, normalize, pow, reflect, saturate, sin, cos, smoothstep, step, texture, v as vary, vec2, vec3, vec4, makeMaterial, fall } from './tsl.js';
import { BOARD } from './layout.js';
import { ZONE } from './geometry.js';

const LANES = [-2, -1, 0, 1, 2], VENOM = vec3(.56, 1, .012);

/** Sum of coloured light thrown on the board by the five lanes: hits, burning sustains. */
export const laneLight = (B, x, d, reach = 1) => { const { S, at } = B; let sum = vec3(0); LANES.forEach((lx, k) => { const l = at(S.LANE0 + k), hot = at(S.HOT0 + k), dx = x.sub(l.w), r2 = dx.mul(dx).add(d.mul(d).mul(.42)); sum = sum.add(at(S.COL0 + k).xyz.mul(l.y.add(hot.x.mul(.55))).div(r2.mul(1.9 / reach).add(1).pow(2))); }); return sum; };

/** The fretboard itself: scrolling artwork, relief, grooves, lane beams, inlays that glow with the music. */
export function boardMaterial(B, tex) {
  const { S, at } = B, g = attribute('position', 'vec3'), len = at(S.WARP).y;
  const d = mix(float(-BOARD.behind), len, g.z.pow(1.5)), x = g.x.mul(BOARD.half), p = vec3(x, 0, d.negate());
  const vX = vary(x, 'vX'), vD = vary(d, 'vD'), vP = vary(B.warp(p), 'vP');
  const colorTex = texture(tex.color), surfTex = texture(tex.surface), time = at(S.TIME), song = at(S.SONG), star = at(S.STAR), ten = at(S.TENSION), gl = at(S.GLOWC), look = at(S.LOOK);
  const uv = vec2(vX.div(BOARD.half * 2).add(.5), vD.add(time.y).div(BOARD.length).negate());
  const c4 = colorTex.sample(uv), s4 = surfTex.sample(uv), quiet = smoothstep(-.9, -.1, vD).mul(1.5), lum0 = dot(c4.xyz, vec3(.3, .59, .11)), albedo = c4.xyz.mul(look.x).div(lum0.mul(look.x).mul(quiet).add(1)).toVar(), metal = s4.w, rough = s4.z, inlay = c4.w;
  const N = normalize(vec3(s4.x.mul(2).sub(1), .72, s4.y.mul(2).sub(1))), V = normalize(B.eye().sub(vP)), R = reflect(V.negate(), N), NV = saturate(dot(N, V));
  const env = B.studio(R, rough.mul(.8).add(.14)), F = B.fresnel(NV, .045);

  const key = saturate(N.y.mul(.72).add(N.z.mul(.30)).add(N.x.mul(-.22))); // raking light so relief reads
  const light = laneLight(B, vX, vD), ambient = float(.20).add(key.mul(.70)).add(song.y.mul(.05));
  let c = albedo.mul(ambient).mul(float(1).sub(metal.mul(.55))).add(albedo.mul(light).mul(2.4)).add(mix(vec3(F.mul(.45).mul(gl.w)), albedo.mul(1.35), metal).mul(env)).add(light.mul(F.mul(.5).add(.035)));

  // Villainy: a front sweeps up the board, the art goes to ink and its inlays and grain turn venomous
  const S1 = star.x.mul(saturate(star.y.sub(vD).mul(.9).add(.2)));
  const n1 = B.noise(vec2(vX.mul(.12), vD.add(time.y).mul(.055)).add(vec2(0, time.x.mul(-.03)))), n2 = B.noise(vec2(vX.mul(.23).add(n1.x.mul(.18)), vD.add(time.y).mul(.10).sub(time.x.mul(.09))));
  const vein = fall(.0, .085, abs(n2.x.sub(.5))).mul(smoothstep(.35, .7, n1.w)), luma = dot(c, vec3(.3, .59, .11));
  c = mix(c, vec3(.42, .62, .16).mul(luma).mul(.46).add(vec3(.004, .010, .001)), S1.mul(.86)).add(VENOM.mul(vein).mul(S1).mul(star.z.mul(.10).add(.09)));
  c = c.add(VENOM.mul(exp(pow(star.y.sub(vD).mul(.8), 2).negate())).mul(star.w));

  // inlay light: breathes with the beat, roars in a fever
  const pulse = song.y.mul(.55).add(song.z.mul(.35)).add(.10), run = pow(saturate(sin(vD.add(time.y).mul(.6).sub(time.x.mul(5))).mul(.5).add(.5)), 6);
  const glow = mix(gl.xyz, VENOM, S1).mul(inlay).mul(pulse.mul(at(S.MOD).z).add(ten.z.mul(run.add(.5)).mul(.9)).add(S1.mul(pulse.mul(.6).add(.25))));
  c = c.add(glow);

  // lanes: grooves between them, a slightly darker run under the notes, a beam from every held fret
  const lx = vX.add(.5), cell = abs(fract(lx).sub(.5)), px = float(.010).add(vD.max(0).mul(.0011)), groove = fall(px, px.mul(2.2), float(.5).sub(cell).abs());
  c = c.mul(float(1).sub(groove.mul(.72))).add(vec3(.10, .094, .085).mul(fall(px, px.mul(2), abs(float(.5).sub(cell).sub(px.mul(2.4)))).mul(.35)));
  c = c.mul(mix(.80, 1, smoothstep(.12, .46, cell)));
  LANES.forEach((_, k) => { const l = at(S.LANE0 + k), w = fall(.36, .50, abs(vX.sub(l.w))), beam = w.mul(exp(vD.max(0).mul(-.40)).mul(.24).add(exp(vD.max(0).mul(-.14)).mul(.035))).mul(l.x).mul(look.w).mul(smoothstep(-1.6, -.2, vD).mul(.75).add(.25)); c = c.add(at(S.COL0 + k).xyz.mul(beam).mul(albedo.mul(1.5).add(.55))); const dead = at(S.HOT0 + k).w; c = c.mul(float(1).sub(w.mul(step(.001, dead)).mul(.62))); });

  // the build squeezes in from the rails, the slam runs up the neck
  const edge = smoothstep(.45, 1, abs(vX).div(BOARD.half)), wave = at(S.WAVE), e = vD.sub(wave.x).div(wave.z.mul(.8));
  c = c.add(vec3(.95, .06, .012).mul(edge).mul(ten.x).mul(song.y.mul(.8).add(.35)).mul(.55)).add(mix(vec3(1, .42, .12), VENOM, S1).mul(exp(e.mul(e).negate())).mul(abs(wave.y)).mul(2.6));
  c = c.mul(mix(1, .25, at(S.MOD).w)); // failed
  c = c.mul(float(1).sub(smoothstep(.93, 1, abs(vX).div(BOARD.half)).mul(.6))).mul(smoothstep(-2.4, -.2, vD).mul(.8).add(.2));
  const m = makeMaterial('board', { vertex: B.place(p), fragment: vec4(c, B.fade(vD)), blend: 'solid' });
  m.userData.setTextures = (t) => { colorTex.value = t.color; surfTex.value = t.surface; }; return m;
}

/** Fret wire at every beat and bar. i0 = kind (0 half, 1 beat, 2 bar, 3 section), 0, d, 0 */
export function barMaterial(B) {
  const { S, at, inst } = B, g = attribute('position', 'vec3'), i0 = inst(0), k = i0.x, w = float(.022).add(k.mul(.024)).add(i0.z.max(0).mul(.0012));
  const z = g.z.mul(2).sub(1), p = vec3(g.x.mul(BOARD.half), .012, i0.z.negate().sub(z.mul(w))), vZ = vary(z, 'vZ'), vX = vary(g.x, 'vX'), vD = vary(i0.z, 'vD'), vK = vary(k, 'vK'), vP = vary(B.warp(p), 'vP');
  const N = normalize(vec3(0, float(1).sub(vZ.mul(vZ).mul(.8)), vZ.negate().mul(.9))), V = normalize(B.eye().sub(vP)), R = reflect(V.negate(), N), star = at(S.STAR).x;
  const tint = mix(vec3(.42, .40, .37), vec3(.86, .70, .42), step(1.5, vK)), light = laneLight(B, vX.mul(BOARD.half), vD);
  let c = tint.mul(B.studio(R, .28).mul(.72).add(.07)).add(tint.mul(light).mul(1.6)); c = mix(c, VENOM.mul(.55), star.mul(.55)).add(mix(vec3(1, .3, .06), VENOM, star).mul(step(2.5, vK)).mul(.9));
  const soft = fall(.72, 1, abs(vZ)), a = soft.mul(mix(.30, 1, saturate(vK))).mul(mix(.62, 1, step(1.5, vK))).mul(B.fade(vD)).mul(smoothstep(-2, -.3, vD));
  return makeMaterial('bar', { vertex: B.place(p), fragment: vec4(c, a), blend: 'alpha' });
}

/** Five strings. i0 = lane x, lane, 0, 0. Vibration, whammy and a snapped string whipping about. */
export function stringMaterial(B) {
  const { S, at, pick, inst } = B, g = attribute('position', 'vec3'), i0 = inst(0), lane = i0.y, L = pick(S.LANE0, lane), H = pick(S.HOT0, lane), t = at(S.TIME).x, broke = step(.001, H.w), age = H.w;
  const d0 = g.z.pow(1.4), reach = at(S.WARP).y, cut = mix(float(-BOARD.behind), min(age.mul(16).add(1.2), 13), broke), d = mix(cut, reach, d0), near = d.sub(cut);
  const vib = L.z.mul(sin(d.mul(1.35).add(1))).mul(sin(t.mul(97).add(lane.mul(2)))).mul(.05), whip = broke.mul(exp(near.mul(-.55))).mul(exp(age.mul(-.9)).mul(1.5).add(.10));
  const wx = whip.mul(sin(near.mul(2.6).sub(age.mul(21)).add(lane))), wy = whip.mul(abs(cos(near.mul(1.9).sub(age.mul(17)))).add(.35));
  const w = float(.017).add(lane.sub(4).abs().mul(.0022)).add(d.max(0).mul(.0009)).add(L.z.mul(.016)), p = vec3(L.w.add(vib).add(wx).add(g.x.mul(w)), float(.028).add(wy), d.negate());
  const vX = vary(g.x, 'vX'), vD = vary(d, 'vD'), vP = vary(B.warp(p), 'vP'), vV = vary(L.z, 'vV'), vC = vary(pick(S.COL0, lane).xyz, 'vC'), vB = vary(broke, 'vB'), vPress = vary(L.x, 'vPress');
  const N = normalize(vec3(vX.mul(.9), float(1).sub(vX.mul(vX).mul(.7)), sin(vD.add(at(S.TIME).y).mul(120)).mul(fall(0, 7, vD)).mul(.35))), V = normalize(B.eye().sub(vP)), R = reflect(V.negate(), N), star = at(S.STAR).x;
  let c = vec3(.62, .58, .52).mul(B.studio(R, .3).add(.12)); c = mix(c, vC.mul(1.1), vPress.mul(fall(0, 9, vD)).mul(.8)).add(vC.mul(vV).mul(.9)); c = mix(c, VENOM.mul(.95), star.mul(.75)).add(vec3(1, .35, .1).mul(vB).mul(exp(vD.mul(-.2))).mul(.3));
  const a = fall(.55, 1, abs(vX)).mul(float(1).sub(vV.mul(.35))).mul(B.fade(vD)).mul(.92);
  return makeMaterial('string', { vertex: B.place(p), fragment: vec4(c, a), blend: 'alpha', side: THREE.DoubleSide });
}

/** Both rails: gunmetal extrusion with a light channel that fills with the streak and burns at full multiplier. */
export function railMaterial(B) {
  const { S, at } = B, g = attribute('position', 'vec3'), vP = vary(B.warp(g), 'vP'), vN = vary(attribute('normal', 'vec3'), 'vN'), vA = vary(B.aux, 'vA'), vD = vary(g.z.negate(), 'vD'), vX = vary(g.x, 'vX');
  const N0 = normalize(vN), scr = B.noise(vec2(vX.mul(3).add(vP.y.mul(2)), vD.mul(.09))), N = normalize(N0.add(vec3(scr.z.sub(.5).mul(.10), 0, scr.x.sub(.5).mul(.12)))), V = normalize(B.eye().sub(vP)), R = reflect(V.negate(), N);
  const star = at(S.STAR), rail = at(S.RAIL), mult = at(S.MULT), song = at(S.SONG), time = at(S.TIME), ten = at(S.TENSION), S1 = star.x.mul(saturate(star.y.sub(vD).mul(.9).add(.2)));
  const wear = smoothstep(.55, .8, scr.x), tint = mix(vec3(.23, .22, .215), vec3(.50, .40, .24), wear.mul(.35)), light = laneLight(B, vX, vD, 1.6);
  let c = tint.mul(B.studio(R, float(.26).add(wear.mul(.3)))).mul(1.15).add(tint.mul(light).mul(1.2)).add(tint.mul(.03));
  c = c.add(at(S.RAIL).xyz.mul(rail.w).mul(.10).mul(saturate(N0.y)));
  // channel: ten ticks to the next multiplier, energy racing towards the player
  const u = vD.div(BOARD.length * .8), ticks = smoothstep(.04, .10, float(.5).sub(abs(fract(u.mul(10)).sub(.5)))), filled = step(u, mult.y), full = step(.999, mult.y);
  const race = pow(fract(vD.mul(.16).add(time.x.mul(mult.x.mul(1.6).add(.5)))), 5), fire = B.noise(vec2(vA.y.mul(1.3), vD.mul(.11).add(time.x.mul(.55)))).x;
  const on = rail.w.mul(float(.55).add(race.mul(1.3)).add(song.y.mul(.45)).add(full.mul(smoothstep(.45, .8, fire)).mul(1.4))).add(mult.z.mul(2)), energy = mix(rail.xyz, VENOM, S1);
  let ch = energy.mul(mix(float(.05), on, max(filled, S1)).mul(mix(1, ticks, float(1).sub(max(full, S1).mul(.8))))); ch = ch.add(vec3(1, .05, .01).mul(ten.x).mul(pow(sin(time.z.mul(6.283)).mul(.5).add(.5), 2)).mul(1.2)).add(vec3(1.2, .10, .05).mul(mult.w));
  c = mix(c, ch, vA.x); const outer = smoothstep(.16, -.5, vP.y.sub(0).min(.159)); c = c.mul(outer.mul(-.75).add(1)).mul(mix(1, .3, at(S.MOD).w));
  return makeMaterial('rail', { vertex: B.place(g), fragment: vec4(c, B.fade(vD).mul(smoothstep(-.55, -.15, vary(g.y, 'vY')))), blend: 'solid' });
}

/** Contact shadow plus the gem's coloured light on the board. i0 = x, 0, d, lane  i1 = half width, half depth, light, dark */
export function poolMaterial(B) {
  const { S, at, pick, inst } = B, g = attribute('position', 'vec3'), i0 = inst(0), i1 = inst(1), z = g.z.mul(2).sub(1), p = vec3(i0.x.add(g.x.mul(i1.x)), .016, i0.z.negate().add(z.mul(i1.y)));
  const vU = vary(vec2(g.x, z), 'vU'), v1 = vary(i1, 'v1'), vD = vary(i0.z, 'vD'), open = step(i0.w, -.5), vC = vary(mix(pick(S.COL0, max(i0.w, 0)).xyz, at(S.OPEN).xyz, open), 'vC');
  const hx = v1.x.sub(.62).max(0).div(v1.x), q = vec2(abs(vU.x).sub(hx).max(0).div(hx.oneMinus()), vU.y), r = q.length(), glow = pow(saturate(r.oneMinus()), 2.2), dark = fall(.28, .78, r), hide = at(S.MOD);
  const sight = smoothstep(hide.x.sub(1.6), hide.x.add(1.6), vD).mul(fall(hide.y.sub(1.6), hide.y.add(1.6), vD)), k = B.fade(vD).mul(sight);
  return makeMaterial('pool', { vertex: B.place(p), fragment: vec4(vC.mul(glow).mul(v1.z).mul(k), dark.mul(v1.w).mul(k)), blend: 'premul' });
}

/** Sustains. i0 = x, d end, d start, lane   i1 = held, dead, whammy, half width   i2 = phrase, roll, seed, 0 */
export function tailMaterial(B) {
  const { S, at, pick, inst } = B, g = attribute('position', 'vec3'), i0 = inst(0), i1 = inst(1), i2 = inst(2), time = at(S.TIME);
  const s = g.z.pow(1.35), d = mix(i0.z, i0.y, s), held = i1.x, roll = i2.y, bend = held.mul(i1.z).mul(smoothstep(0, 1.2, d)).mul(exp(d.max(0).mul(-.10)));
  const wob = bend.mul(sin(d.mul(2.2).sub(time.x.mul(26)))).mul(.26), wide = i1.w.mul(float(1).add(held.mul(.22)).add(bend.mul(.5).mul(sin(d.mul(3.1).sub(time.x.mul(31))))));
  const lift = held.mul(.03).add(bend.mul(abs(sin(d.mul(1.7).sub(time.x.mul(19))))).mul(.12)), p = vec3(i0.x.add(wob).add(g.x.mul(wide)), g.y.mul(mix(.075, .05, roll)).add(.022).add(lift), d.negate());
  const open = step(i0.w, -.5), vC = vary(mix(pick(S.COL0, max(i0.w, 0)).xyz, at(S.OPEN).xyz, open), 'vC'), vX = vary(g.x, 'vX'), vD = vary(d, 'vD'), v1 = vary(i1, 'v1'), v2 = vary(i2, 'v2'), vN = vary(attribute('normal', 'vec3'), 'vN'), vP = vary(B.warp(p), 'vP'), vE = vary(vec2(i0.y, i0.z), 'vE');
  const N = normalize(vN), V = normalize(B.eye().sub(vP)), R = reflect(V.negate(), N), ax = abs(vX), scroll = vD.add(time.y), dead = v1.y, hot = v1.x, star = at(S.STAR).x;
  const flow = B.noise(vec2(vX.mul(.16).add(v2.z), vD.mul(.10).add(time.x.mul(mix(.10, .75, hot))))).x, core = fall(.10, .62, ax), rim = smoothstep(.62, .82, ax);
  let c = vC.mul(N.y.mul(.5).add(.42)).mul(mix(.62, 1.05, rim)).add(vC.mul(vC.add(.15)).mul(core).mul(.55)).add(B.studio(R, .16).mul(.10));
  const burn = exp(vD.max(0).mul(-.42)), live = vC.mul(core.mul(1.5).add(.75)).mul(flow.mul(1.1).add(.55)).add(vec3(1, .95, .85).mul(core).mul(smoothstep(.45, .85, flow.add(burn.mul(.35)))).mul(burn.mul(1.4).add(.35)));
  c = mix(c, live, hot); c = c.add(VENOM.mul(v2.x).mul(smoothstep(.70, .95, ax)).mul(1.3));
  // rolls: a rasp of teeth with the lane colour burning between them
  const tooth = fract(scroll.mul(1.9)), bar = step(.42, tooth.add(ax.mul(.30)).fract()), side = step(ax, tooth.sub(.5).abs().mul(.55).add(.70)); const rasp = mix(vec3(.016).add(B.studio(R, .3).mul(.06)), vC.mul(hot.mul(1.4).add(.95)).add(vec3(1, .9, .8).mul(hot).mul(core).mul(.6)), bar);
  c = mix(c, rasp, v2.y); c = mix(c, vec3(.060, .057, .055).mul(N.y.mul(.5).add(.5)).add(vC.mul(.03)), dead);
  const hide = at(S.MOD), sight = smoothstep(hide.x.sub(1.6), hide.x.add(1.6), vD).mul(fall(hide.y.sub(1.6), hide.y.add(1.6), vD)), tip = saturate(vE.x.sub(vD).mul(5).add(.35));
  return makeMaterial('tail', { vertex: B.place(p), fragment: vec4(c, fall(.86, 1, ax).mul(mix(1, side, v2.y)).mul(B.fade(vD)).mul(sight).mul(tip).mul(mix(.94, .7, dead))), blend: 'alpha' });
}
