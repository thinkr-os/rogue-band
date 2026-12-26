import * as THREE from 'three/webgpu';
import { abs, attribute, exp, float, floor, fract, max, min, mix, saturate, sin, smoothstep, step, texture, v as vary, vec2, vec3, vec4, makeMaterial, fall } from './tsl.js';
import { atan, fwidth, select } from 'three/tsl';
import { corner } from './fx.js';
import { ICON_CELLS } from './raid-art.js';

const INK = vec3(.006, .005, .007), BONE = vec3(.93, .87, .74), RED = vec3(1, .045, .02);
/** Atlas position of a cell: icons are 16 to a row in the upper half, shapes 8 to a row in the lower. q runs -1..1 with y up. */
const cellUV = (cell, q) => { const big = step(ICON_CELLS - .5, cell), n = mix(float(16), 8, big), c = cell.sub(big.mul(ICON_CELLS)).add(.01), row = floor(c.div(n)).add(big.mul(4)), col = floor(c.sub(floor(c.div(n)).mul(n))); return vec2(col.add(q.x.mul(.5).add(.5)), row.add(float(.5).sub(q.y.mul(.5)))).div(n); };

/**
 * Claws, signs, locks and pips. i0 = x, y, d, cell  i1 = half width (negative mirrors), half height, mode (0 stands on y and faces you, 1 lies flat), bone (how much of the top is bare bone; -1 leaves the outline out, for a dark picture on a pale card)  i2 = rgb, alpha
 * They stay readable further out than the notes do, and neither a power nor a contract hides them: what can cost Cover is always in sight.
 */
export function markMaterial(B, atlas) {
  const { S, at, inst } = B, g = corner(), i0 = inst(0), i1 = inst(1), i2 = inst(2), q = vec2(g.x, g.z.mul(2).sub(1)), off = vec2(q.x.mul(abs(i1.x)), q.y.mul(i1.y));
  const up = B.billboard(vec3(i0.x, i0.y, i0.z.negate()), off.add(vec2(0, i1.y))), flat = B.place(vec3(i0.x.add(off.x), i0.y, i0.z.negate().sub(off.y))), vertex = mix(up, flat, i1.z);
  const L = at(S.WARP).y, vU = vary(cellUV(i0.w, vec2(q.x.mul(step(0, i1.x).mul(2).sub(1)), q.y)), 'vU'), vC = vary(i2, 'vC'), vF = vary(fall(L.mul(.93), L, i0.z), 'vF'), vB = vary(i1.w, 'vB');
  const s = texture(atlas, vU), fill = smoothstep(.35, .62, s.x), line = smoothstep(.30, .55, s.y), c = mix(INK, mix(vC.xyz.mul(s.z.mul(.75).add(.45)), BONE, smoothstep(.50, .80, s.z).mul(vB.max(0))), fill);
  return makeMaterial('mark', { vertex, fragment: vec4(c, max(line.mul(step(-.5, vB)), fill).mul(vC.w).mul(vF)), blend: 'alpha', side: THREE.DoubleSide });
}

/**
 * Long things lying on a lane. i0 = x, style, d0, d1  i1 = rgb, alpha  i2 = half width, y, 0, 0
 * style: 0 chain, 1 light, 2 barbed wire, 3 planks, 4 chevrons, 5 thorns along a held note, 6 plain line, 7 outline of a note that is only shown
 */
export function stripMaterial(B) {
  const { S, at, inst } = B, g = corner(), i0 = inst(0), i1 = inst(1), i2 = inst(2), d = mix(i0.z, i0.w, g.z), L = at(S.WARP).y, w = i2.x, time = at(S.TIME);
  const vX = vary(g.x.mul(w), 'vX'), vW = vary(w, 'vW'), vD = vary(d, 'vD'), vS = vary(i0.y, 'vS'), vC = vary(i1, 'vC'), vA = vary(d.sub(i0.z), 'vA'), vE = vary(i0.w.sub(d), 'vE'), is = (k) => step(abs(vS.sub(k)), .5), aa = float(.012).add(vD.max(0).mul(.0016)), ink = (e) => smoothstep(aa.negate(), aa, e), ax = abs(vX);
  // chain: a link lying flat, a link on edge, and the lane under it gone dark
  const p = fract(vA.div(.92)), a0 = abs(p.sub(.32)).mul(.92), b0 = abs(fract(p.add(.18)).sub(0).sub(.5).abs().sub(.5)).mul(.92), oval = vec2(vX.div(.24), a0.div(.36)).length(), ring = ink(oval.sub(.52).mul(.2)).mul(ink(float(1).sub(oval).mul(.2))), edge = ink(float(.062).sub(ax)).mul(ink(float(.21).sub(b0))), link = max(ring, edge), shine = mix(vec3(.20, .19, .185), vec3(1, .96, .88), smoothstep(-.20, .16, vX.add(p.sub(.5).mul(.12))));
  const chain = vec4(mix(vec3(.004, .003, .004), shine, link), max(link, fall(vW.mul(.86), vW, ax).mul(.72)));
  // light: a warm pool with brighter edges, breathing with the beat
  const soft = fall(vW.mul(.7), vW, ax), rim = exp(abs(ax.sub(vW.mul(.84))).mul(-26)), light = vec4(vC.xyz.mul(rim.mul(.8).add(.75)), soft.mul(.30).add(rim.mul(.7)).mul(at(S.SONG).y.mul(.22).add(.85)));
  // wire: one strand that wanders, a cross of barbs every bit
  const wx = vX.sub(sin(vA.mul(2.6)).mul(.05)), bp = fract(vA.div(1.1)).sub(.5).mul(1.1), barb = ink(float(.030).sub(abs(abs(wx).sub(abs(bp).mul(1.15))))).mul(ink(float(.26).sub(abs(wx)))), strand = ink(float(.034).sub(abs(wx))), wire = max(strand, barb), under = max(ink(float(.075).sub(abs(wx))), ink(float(.075).sub(abs(abs(wx).sub(abs(bp).mul(1.15))))).mul(ink(float(.30).sub(abs(wx)))));
  const wires = vec4(mix(INK, vC.xyz, wire), max(wire, under.mul(.8)));
  // planks ride with the neck: 3 units apart fits its 21-unit artwork loop
  const roll = fract(vD.add(time.y).div(3)).sub(.5).mul(3), board = ink(float(.40).sub(abs(roll.add(vX.mul(.55))))), nail = fall(.035, .06, vec2(ax.sub(vW.mul(.74)), roll.add(vX.mul(.55))).length()), grain = B.noise(vec2(vX.mul(.12), roll.mul(1.4).add(vX.mul(.8)))).z;
  const planks = vec4(mix(vC.xyz.mul(grain.mul(.55).add(.55)), INK, nail), max(board, .62).mul(fall(vW.mul(.93), vW, ax)));
  // chevrons running towards the player, 1.5 units apart
  const ch = fract(vD.add(time.y).add(ax.mul(.9)).div(1.5)).sub(.5).mul(1.5), chev = vec4(vC.xyz, ink(float(.09).sub(abs(ch))).mul(fall(vW.mul(.7), vW, ax)));
  // thorns, both sides of a held note
  const tp = abs(fract(vA.div(.62)).sub(.5)).mul(2), thorn = ink(ax.sub(.20)).mul(ink(tp.mul(.30).add(.19).sub(ax))), tu = ink(ax.sub(.15)).mul(ink(tp.mul(.36).add(.24).sub(ax))), thorns = vec4(mix(INK, vC.xyz, thorn), max(thorn, tu.mul(.85)));
  const line = vec4(vC.xyz, ink(vW.sub(ax))), hollow = vec4(vC.xyz, max(max(ink(ax.sub(vW.mul(.74))).mul(ink(vW.sub(ax))), ink(float(.05).sub(vE))), ink(float(.05).sub(vA))).mul(step(.32, fract(vA.div(.5)))));
  const out = chain.mul(is(0)).add(light.mul(is(1))).add(wires.mul(is(2))).add(planks.mul(is(3))).add(chev.mul(is(4))).add(thorns.mul(is(5))).add(line.mul(is(6))).add(hollow.mul(is(7)));
  const near = smoothstep(-2.1, -1.5, vD), far = fall(L.mul(.86), L, vD);
  return makeMaterial('strip', { vertex: B.place(vec3(i0.x.add(g.x.mul(w)), i2.y, d.negate())), fragment: vec4(out.xyz, saturate(out.w).mul(vC.w).mul(near).mul(far)), blend: 'alpha', side: THREE.DoubleSide });
}

/**
 * A foe waiting at the far end: its picture, a ring of health, a ring of shield, and in the corner what it does next and how soon.
 * i0 = x, y, d, size  i1 = health, shield (0..1), icon, intent icon (-1 none)  i2 = rgb, hurt  i3 = how close the attack is 0..1, aimed at, alpha, status (1 burning, 2 frozen, 3 rotting)
 */
export function foeMaterial(B, atlas) {
  const { S, at, inst } = B, g = corner(), i0 = inst(0), i1 = inst(1), i2 = inst(2), i3 = inst(3), q = vec2(g.x, g.z.mul(2).sub(1)).mul(1.5), vertex = B.billboard(vec3(i0.x, i0.y, i0.z.negate()), q.mul(i0.w)), beat = at(S.SONG).y;
  const vQ = vary(q, 'vQ'), v1 = vary(i1, 'v1'), v2 = vary(i2, 'v2'), v3 = vary(i3, 'v3'), r = vQ.length(), aa = fwidth(r).mul(.8).max(.004), disc = (x, rr = r) => saturate(float(x).sub(rr).div(aa).add(.5)), turn = fract(atan(vQ.x, vQ.y).div(6.2832).add(1)), band = (a, b) => disc(b).sub(disc(a));
  const pic = (cell, p) => smoothstep(.35, .62, texture(atlas, cellUV(cell.max(0), min(max(p, -1), 1))).x);
  const face = disc(.74), glow = vQ.y.mul(.30).add(.62), stat = select(v3.w.greaterThan(2.5), vec3(.42, .50, .10), select(v3.w.greaterThan(1.5), vec3(.35, .75, 1), vec3(1, .32, .06)));
  let c = mix(INK, v2.xyz.mul(.34).mul(glow).add(.012), face), a = disc(1); c = mix(c, BONE.mul(.95), pic(v1.z, vQ.div(.64)).mul(disc(.70)));
  c = mix(c, mix(vec3(.045, .040, .040), mix(RED, BONE, step(.3, v1.x)), step(turn, v1.x)), band(.80, .93)); c = mix(c, c.add(stat.mul(.5)), step(.5, v3.w).mul(band(.66, .77)));
  const sh = band(1.0, 1.12).mul(step(.004, v1.y)).mul(step(turn, v1.y)); c = mix(c, vec3(.45, .62, .80), sh); a = max(a, sh); c = mix(c, vec3(1.1, 1.02, .9), v2.w.mul(face).mul(mix(.10, .5, smoothstep(.5, 1.1, r))));
  const aim = band(1.18, 1.25).mul(v3.y).mul(step(.06, abs(fract(turn.mul(4)).sub(.5)))); c = mix(c, BONE, aim); a = max(a, aim.mul(.9));
  const b0 = vQ.sub(vec2(.86, -.80)), br = b0.length(), has = step(-.5, v1.w), badge = disc(.60, br).mul(has), bt = fract(atan(b0.x, b0.y).div(6.2832).add(1)), soon = v3.x, warn = mix(vec3(.62, .55, .45), RED.mul(1.05), smoothstep(.45, .95, soon));
  c = mix(c, INK, badge); c = mix(c, mix(vec3(.10, .09, .085), warn.mul(beat.mul(soon).mul(.35).add(.9)), step(bt, soon)), disc(.58, br).sub(disc(.47, br)).mul(has)); c = mix(c, mix(BONE, vec3(1, .42, .32), smoothstep(.6, .95, soon)), pic(v1.w, b0.div(.42)).mul(disc(.45, br)).mul(has)); a = max(a, badge);
  return makeMaterial('foe', { vertex, fragment: vec4(c, a.mul(v3.z)), blend: 'alpha', depthTest: false, side: THREE.DoubleSide });
}
