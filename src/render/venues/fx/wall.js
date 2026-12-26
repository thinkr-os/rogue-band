import * as THREE from 'three/webgpu';
import { Fn, If, vec2, vec3, vec4, float, uniform, uv, texture, smoothstep, mix, max, min, length, exp, pow, sin, cos, floor, fract, abs, atan, fwidth, step, hash, mod, select } from 'three/tsl';
import { noise2D } from '../noise.js';
import { fxTime } from './common.js';
import { hornsPath, hornsEyes } from './emblem.js';
export const WALL = { off: 0, ink: 1, bars: 2, icon: 3, stripes: 4, tunnel: 5, words: 6, noise: 7, eyes: 8, flat: 9, embers: 10 };
export const WORDS = ['NO HEROES', 'VILLAIN', 'LOUDER', 'TAKE IT ALL', 'BOW DOWN', 'RUIN', 'ENCORE', 'MINE NOW'];
let art = null;
/** Stencil lettering + emblem sheet: left half 8 word rows, right half the mark. */
function artTexture() {
  if (art) return art; const W = 2048, H = 1024, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d', { willReadFrequently: true }); c.fillStyle = '#000'; c.fillRect(0, 0, W, H); c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle';
  WORDS.forEach((w, i) => { c.save(); c.translate(512, i * 128 + 68); c.font = '900 118px Impact, "Haettenschweiler", "Arial Narrow", sans-serif'; const m = c.measureText(w).width; c.scale(Math.min(1.9, 990 / m), 1); c.fillText(w, 0, 0); c.restore(); c.fillStyle = '#000'; for (let k = 0; k < 14; k++) c.fillRect(k * 76 + 30 + (i * 23) % 40, i * 128, 5, 128); c.fillRect(0, i * 128 + 60, 1024, 5); c.fillStyle = '#fff'; });
  c.save(); c.translate(1536, 540); hornsPath(c, 450); c.fill(); c.fillStyle = '#000'; hornsEyes(c, 450); c.fillRect(-7, -330, 14, 300); c.restore();
  art = new THREE.CanvasTexture(cv); art.colorSpace = THREE.NoColorSpace; art.generateMipmaps = true; art.minFilter = THREE.LinearMipmapLinearFilter; art.anisotropy = 4; art.name = 'venue.wallArt'; return art;
}
/**
 * LED wall shader, shared by every screen of a venue. One uniform set = one video feed; screens pick their crop with `region`.
 * Two layers (A over B) crossfade so the operator can mix or cut.
 */
export function createWall() {
  const U = { a: uniform(1, 'int'), b: uniform(0, 'int'), mix: uniform(0), c1: uniform(new THREE.Color(1, .05, .02)), c2: uniform(new THREE.Color(1, .9, .75)), c3: uniform(new THREE.Color(.1, .1, .4)), beat: uniform(0), phase: uniform(0), bass: uniform(0), high: uniform(0), energy: uniform(.5), level: uniform(1), word: uniform(1), glitch: uniform(0), t: uniform(0) };
  const nz = (p) => texture(noise2D(), p, 0), ar = (p) => texture(artTexture(), p, 0).r;
  const content = Fn(([mode, p0, asp]) => {
    const o = vec3(0).toVar(), t = U.t, kick = exp(U.phase.mul(-5)), row = floor(p0.y.mul(24)), gl = step(.86, hash(row.add(floor(fxTime.mul(17))))).mul(U.glitch).mul(hash(row.add(3)).sub(.5)).mul(.35), p = vec2(p0.x.add(gl), p0.y).toVar(), q = vec2(p.x.sub(.5).mul(asp), p.y.sub(.5)).toVar();
    If(mode.equal(1), () => { const w = nz(q.mul(.22).add(vec2(t.mul(.013), t.mul(-.02)))).rg.sub(.5), n = nz(q.mul(.34).add(w.mul(.55)).add(vec2(0, t.mul(-.024)))).r, r = smoothstep(.42, .66, n.add(U.bass.mul(.09))), edge = smoothstep(.1, .0, abs(n.sub(.5))); o.assign(mix(U.c1.mul(r).mul(.75), U.c2, edge.mul(r).mul(kick.mul(.7).add(.12)))); })
      .ElseIf(mode.equal(2), () => { const n = asp.mul(9).floor(), ix = floor(p.x.mul(n)), c = abs(ix.div(n).sub(.5)).mul(2), v = nz(vec2(ix.mul(.0713), t.mul(.21))).g, h = v.mul(v).mul(1.5).mul(mix(U.bass, U.high, c).mul(1.1).add(.12)), y = abs(p.y.sub(.5)).mul(2), f = fract(p.x.mul(n)), on = step(y, h).mul(step(.1, f)).mul(step(f, .9)).mul(step(.18, fract(p.y.mul(28)))); o.assign(mix(U.c1, U.c2, smoothstep(.3, 1, y)).mul(on)); })
      .ElseIf(mode.equal(3), () => { const s = float(1.02).sub(kick.mul(.09)).sub(U.bass.mul(.05)), e = vec2(q.x.mul(s).mul(.5).add(.75), float(.5).add(q.y.mul(s))), m = ar(vec2(e.x.clamp(.505, .995), float(1).sub(float(1).sub(e.y).clamp(.01, .99)))).mul(step(abs(q.x.mul(s)), .49)).mul(step(abs(q.y.mul(s)), .495)); const cell = q.mul(46), dot2 = length(fract(cell).sub(.5)), shade = nz(q.mul(.5).add(vec2(t.mul(.03), 0))).r.mul(.7).add(q.y.mul(.5)).add(.25); const ht = smoothstep(shade.mul(.72), shade.mul(.72).sub(.12), dot2); o.assign(U.c1.mul(m).mul(ht.mul(.85).add(.25)).mul(kick.mul(.8).add(.55)).add(U.c1.mul(float(1).sub(m)).mul(nz(q.mul(.3).sub(vec2(0, t.mul(.05)))).b.mul(.09)))); })
      .ElseIf(mode.equal(4), () => { const d = q.x.add(q.y.mul(.8)).mul(2.6).sub(U.beat.mul(.5)), s = smoothstep(.0, .03, abs(fract(d).sub(.5)).sub(.25)); o.assign(mix(U.c1.mul(.9), vec3(.0), s).add(U.c2.mul(kick).mul(s.oneMinus()).mul(.35))); })
      .ElseIf(mode.equal(5), () => { const a = q.abs(), r = max(a.x.mul(.55), a.y.add(q.x.mul(q.x).mul(.12))), z = float(.32).div(r.add(.04)), k = fract(z.sub(U.beat.mul(.5))), l = smoothstep(.0, .06, k).mul(smoothstep(.24, .14, k)), side = step(.5, fract(atan(q.y, q.x).mul(1.273))); o.assign(mix(U.c1, U.c2, side.mul(.35)).mul(l).mul(smoothstep(.0, .25, r)).mul(1.15)); })
      .ElseIf(mode.equal(6), () => { const w = U.word, zoom = float(1.04).sub(kick.mul(.07)), y = q.y.mul(asp).mul(zoom).div(asp).mul(float(8).div(asp).max(3.6)).mul(.5), x = q.x.div(asp).mul(zoom), rowOff = floor(y.add(.5)), ty = fract(y.add(.5)), wd = mod(w.add(rowOff.mul(1).add(8)), 8), m = ar(vec2(x.add(.5).add(rowOff.mul(sin(t.mul(.4))).mul(.03)).clamp(.004, .996).mul(.5), float(1).sub(wd.add(float(1).sub(ty).clamp(.04, .96)).div(8)))), main = step(abs(rowOff), .5); o.assign(mix(U.c1.mul(.22), U.c2.mul(kick.mul(.5).add(.75)), main).mul(m)); })
      .ElseIf(mode.equal(7), () => { const n = hash(floor(p.x.mul(asp).mul(150)).add(floor(p.y.mul(150)).mul(431)).add(floor(fxTime.mul(24)).mul(17))), roll = smoothstep(.0, .2, abs(fract(p.y.add(fxTime.mul(.23))).sub(.5))); o.assign(vec3(n.mul(n).mul(.5)).mul(roll.mul(.6).add(.4)).mul(vec3(.8, .9, 1))); })
      .ElseIf(mode.equal(8), () => { const x = abs(q.x).sub(asp.mul(.21)), sq = nz(vec2(t.mul(.17), .3)).r, blink = smoothstep(.0, .1, abs(fract(t.mul(.11)).sub(.5))), lid = float(.2).sub(x.mul(x).mul(1.25)).sub(x.mul(.18)).mul(blink), open = smoothstep(.0, .03, lid.sub(abs(q.y.add(.02)))), pup = length(vec2(x.sub(sq.sub(.5).mul(.18)).mul(3.4), q.y.add(.02))), iris = smoothstep(.17, .15, pup.mul(.55)), slit = smoothstep(.055, .075, length(vec2(x.sub(sq.sub(.5).mul(.18)).mul(4.6), q.y.add(.02).mul(.62)))), fib = nz(vec2(atan(q.y, x).mul(.8), pup.mul(.3))).a.mul(.7).add(.5); const scan = sin(q.y.mul(260)).mul(.12).add(.88); o.assign(U.c1.mul(open).mul(iris.mul(fib).mul(slit).mul(1.5).add(.1)).mul(kick.mul(.45).add(.75)).mul(scan).add(U.c1.mul(.05).mul(nz(q.mul(.4).add(vec2(0, t.mul(.05)))).r))); })
      .ElseIf(mode.equal(9), () => { o.assign(U.c2); })
      .ElseIf(mode.equal(10), () => { const g = vec2(q.x.mul(9), q.y.mul(9).sub(t.mul(.9))), id = floor(g), rnd = hash(id.x.add(id.y.mul(57))), f = fract(g).sub(.5), off = vec2(rnd.sub(.5), hash(id.x.mul(3).add(id.y.mul(11))).sub(.5)).mul(.7), s = exp(length(f.sub(off)).mul(-22)).mul(step(.45, rnd)); o.assign(U.c1.mul(s).mul(3).add(U.c1.mul(smoothstep(.55, -.6, q.y)).mul(nz(vec2(q.x.mul(.3), q.y.mul(.2).sub(t.mul(.04)))).r).mul(.4))); });
    return o;
  }).setLayout({ name: 'wallContent', type: 'vec3', inputs: [{ name: 'mode', type: 'int' }, { name: 'p0', type: 'vec2' }, { name: 'asp', type: 'float' }] });
  const mats = [];
  /**
   * w,h metres of this screen (its uv must be in metres too); region [x,y,w,h] crop of the feed; pitch LED spacing; dead = share of dark panels; solo: -1 | 1 for a free-standing strip on that side.
   */
  function material({ w, h, region = [0, 0, 1, 1], pitch = .0104, panel = .5, dead = 0, gain = 2.2, aspect = null, solo = 0 }) {
    const m = new THREE.MeshStandardNodeMaterial({ color: 0x060607, roughness: .62, metalness: 0 }); m.name = 'venue.ledwall'; m.userData.exactUV = true; m.emissive = new THREE.Color(.5, .1, .06); const p = uv().div(vec2(w, h)), asp = float(aspect ?? (w * region[2]) / (h * region[3])), f = vec2(p.x.mul(region[2]).add(region[0]), p.y.mul(region[3]).add(region[1]));
    // a lone strip cannot carry a crop of the mark: it gets its own stacked copies, and one eye
    const show = (mode) => { if (!solo) return content(mode, f, asp); const tile = mode.equal(3).or(mode.equal(6)), eye = mode.equal(8), g = select(tile, vec2(p.x, fract(p.y.mul(h / w))), select(eye, vec2(p.x.sub(.5).mul(w / h * 2.4).add(.44 * solo).div(2.1).add(.5), p.y.sub(.5).mul(2.4).add(.5)), f)); return content(mode, g, select(tile, float(1), select(eye, float(2.1), asp))); };
    m.emissiveNode = Fn(() => {
      const c = mix(show(U.a), show(U.b), U.mix).toVar(), m2 = p.mul(vec2(w, h)), id = floor(m2.div(panel)), rn = hash(id.x.add(id.y.mul(31)).add(7)), edge = fract(m2.div(panel)), seam = min(min(edge.x, edge.x.oneMinus()), min(edge.y, edge.y.oneMinus())).mul(panel);
      const led = fract(m2.div(pitch)).sub(.5), fade = smoothstep(.5, .18, fwidth(m2.x.div(pitch))), dotm = smoothstep(.42, .26, length(led)).mul(3.1), v = mix(float(1), dotm, fade);
      return c.mul(v).mul(rn.mul(.07).add(.96)).mul(smoothstep(.0, .004, seam).mul(.35).add(.65)).mul(step(dead, hash(id.x.mul(7).add(id.y.mul(13)).add(91)))).mul(U.level).mul(gain);
    })();
    mats.push(m); return m;
  }
  return { U, material, dispose() { for (const m of mats) m.dispose(); } };
}
