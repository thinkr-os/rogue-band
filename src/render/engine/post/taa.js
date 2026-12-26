import * as THREE from 'three/webgpu';
import { If, Loop, uniform, renderGroup, int, ivec2, vec2, vec3, vec4, float, uv, max, min, abs, exp, mix, dot } from 'three/tsl';
import { Pass, pair, saneColor, target } from '../common.js';
/**
 * Temporal upscaler. Jittered internal frames are splatted onto the output grid with a Gaussian, history is fetched with Catmull-Rom,
 * clipped to the variance of the current 3x3 neighbourhood in YCoCg, and blended by how close this frame's sample landed to the pixel centre.
 * Everything runs on tone-compressed colour so one hot pixel cannot sparkle. Alpha carries the sample count for fast convergence after cuts.
 * Detail finer than a pixel (LED walls, truss, strings) is hit by one frame and missed by the next, and the clip would throw the average away each
 * time. A second target keeps the running mean of the luma error, signed and absolute: an error that changes sign is such flicker and widens
 * the clip box, an error that keeps its sign is light or geometry that moved and does not.
 */
const toY = (c) => vec3(dot(c, vec3(.25, .5, .25)), dot(c, vec3(.5, 0, -.5)), dot(c, vec3(-.25, .5, -.25))), fromY = (c) => { const t = c.x.sub(c.z); return vec3(t.add(c.y), c.x.add(c.z), t.sub(c.y)); };
export class TAAU {
  constructor(src, hist) {
    this.src = src; const { U } = src; this.gamma = uniform(1.1).setGroup(renderGroup); this.steady = uniform(.045).setGroup(renderGroup);
    this.hist = hist; this.node = hist.node;
    const press = (c, e) => c.mul(e).div(max(c.x, max(c.y, c.z)).mul(e).add(1)), open = (c, e) => c.div(max(float(1).sub(max(c.x, max(c.y, c.z))), 1 / 2048)).div(e);
    this.errors = hist.extra[0]; this.pass = new Pass('taau', pair(() => {
      const { color, gbuffer: g, exposure } = src, p = uv().toVar(), e = exposure.value.toVar(), s = p.mul(U.size).sub(U.jitter).toVar(), base = s.floor().toVar(), lim = U.size.sub(1);
      const sum = vec4(0).toVar(), m1 = vec3(0).toVar(), m2 = vec3(0).toVar(), best = float(0).toVar(), zc = float(2).toVar(), vc = ivec2(0).toVar(), lo = vec3(9).toVar(), hi = vec3(-9).toVar();
      Loop({ start: int(-1), end: int(2), type: 'int', condition: '<', name: 'j' }, ({ j }) => { Loop({ start: int(-1), end: int(2), type: 'int', condition: '<', name: 'i' }, ({ i }) => {
        const q = ivec2(base.add(vec2(float(i), float(j))).clamp(vec2(0), lim)).toVar(), d = base.add(vec2(float(i), float(j))).add(.5).sub(s).toVar(), w = exp(dot(d, d).mul(-2.6)).toVar(), c = toY(press(saneColor(color.load(q).rgb), e)).toVar();
        sum.addAssign(vec4(c.mul(w), w)); m1.addAssign(c); m2.addAssign(c.mul(c)); best.assign(max(best, w)); lo.assign(min(lo, c)); hi.assign(max(hi, c));
        const z = g.depth.load(q).r.toVar(); If(z.lessThan(zc), () => { zc.assign(z); vc.assign(q); });
      }); });
      const cur = sum.rgb.div(sum.a).toVar(), v = g.velocityT.load(vc).xy.toVar();
      If(zc.greaterThanEqual(1), () => { const q = U.prevScreen(U.worldPos(p, U.far.mul(.9))); v.assign(p.sub(q.xy).mul(vec2(2, -2))); });
      const hp = p.sub(v.mul(vec2(.5, -.5))).toVar(), speed = v.mul(U.outSize).length().toVar(), out = cur.toVar(), count = float(0).toVar(), err = vec2(0).toVar();
      If(hp.x.greaterThan(0).and(hp.x.lessThan(1)).and(hp.y.greaterThan(0)).and(hp.y.lessThan(1)).and(U.reset.lessThan(.5)), () => {
        // Catmull-Rom in five bilinear taps
        const O = U.outSize, x = hp.mul(O).toVar(), c0 = x.sub(.5).floor().add(.5).toVar(), f = x.sub(c0).toVar(), w0 = f.mul(f.mul(f.mul(-.5).add(1)).sub(.5)), w1 = f.mul(f).mul(f.mul(1.5).sub(2.5)).add(1), w2 = f.mul(f.mul(f.mul(-1.5).add(2)).add(.5)), w3 = f.mul(f).mul(f.mul(.5).sub(.5)), w12 = w1.add(w2).toVar(), t0 = c0.sub(1).div(O).toVar(), t3 = c0.add(2).div(O).toVar(), t12 = c0.add(w2.div(w12)).div(O).toVar();
        const S = (a, b) => this.hist.prev.sample(vec2(a, b)).level(0), k = [w12.x.mul(w0.y), w0.x.mul(w12.y), w12.x.mul(w12.y), w3.x.mul(w12.y), w12.x.mul(w3.y)], mid = S(t12.x, t12.y).toVar();
        const hs = S(t12.x, t0.y).rgb.mul(k[0]).add(S(t0.x, t12.y).rgb.mul(k[1])).add(mid.rgb.mul(k[2])).add(S(t3.x, t12.y).rgb.mul(k[3])).add(S(t12.x, t3.y).rgb.mul(k[4])).div(k[0].add(k[1]).add(k[2]).add(k[3]).add(k[4])).max(0).toVar();
        const h = toY(press(saneColor(hs), e)).toVar(), mu = m1.div(9).toVar(), sd = m2.div(9).sub(mu.mul(mu)).max(0).sqrt().toVar(), old = this.errors.prev.sample(hp).level(0).xy.toVar(), flicker = old.y.sub(abs(old.x)).max(0).mul(speed.mul(.5).oneMinus().clamp()).toVar(), ext = sd.mul(this.gamma).add(.0015).add(flicker.mul(6)).toVar(), dv = h.sub(mu).toVar(), u = abs(dv).div(ext), k1 = max(u.x, max(u.y, u.z)).toVar();
        const clipped = k1.greaterThan(1).select(mu.add(dv.div(k1)), h).toVar(); { const slack = flicker.mul(6).add(.002).toVar(); clipped.assign(clipped.clamp(lo.sub(slack), hi.add(slack))); } const dl = cur.x.sub(h.x).toVar(); err.assign(mix(old, vec2(dl, abs(dl)), .12).mul(speed.mul(.5).oneMinus().clamp())); /* learnt only while nothing moves: a hand that passes is dark, then gone, which looks like flicker and left its ghosts behind */
        const restless = flicker.div(old.y.add(.004)).toVar(); count.assign(mid.a.mul(k1.sub(1).mul(.25).clamp().mul(restless.oneMinus()).oneMinus()).clamp(0, 64)); // clipped history is worth less, unless it only flickers
        const floor = mix(this.steady, float(.12), speed.mul(.04).clamp()), a = max(float(1).div(count.add(1)), floor.mul(restless.mul(.65).oneMinus())).mul(best.mul(1.2).clamp(.15, 1)).toVar();
        out.assign(mix(clipped, cur, a));
      });
      const c = open(fromY(out).max(0), e).toVar();
      return [vec4(saneColor(c), count.add(best).min(64)), vec4(err, 0, 1)];
    }));
  }
  static history(W, H) { const t = target('taa', W, H, { count: 2 }); t.textures[1].format = THREE.RGFormat; return t; }
  resize(W, H) { this.hist.a.setSize(W, H); this.hist.b.setSize(W, H); }
  render(r) { this.hist.swap(); this.pass.render(r, this.hist.a); }
  dispose() { this.hist.dispose(); this.pass.dispose(); }
}
/** Halton(2,3) offsets in internal pixels; the sequence grows with the upscale ratio so every output pixel gets covered. */
const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
export const jitterAt = (frame, scale, out) => { const n = Math.max(8, Math.min(64, Math.ceil(8 / (scale * scale)))), i = frame % n + 1; out.set(halton(i, 2) - .5, halton(i, 3) - .5); return out; };
