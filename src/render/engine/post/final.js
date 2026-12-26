import * as THREE from 'three/webgpu';
import { Fn, If, texture, uniform, renderGroup, vec2, vec3, vec4, float, uv, max, min, abs, exp, mix, dot, acesFilmicToneMapping, sRGBTransferOETF, screenCoordinate, fract, sin } from 'three/tsl';
import { Pass, luma, saneColor } from '../common.js';
const u = (v) => uniform(v).setGroup(renderGroup);
/** Grease and dust on the front element, visible only where bloom lights it. */
function dirtTexture() {
  const S = 256, d = new Uint8Array(S * S); let s = 11; const r = () => (s = (s * 16807) % 2147483647) / 2147483647, f = new Float32Array(S * S);
  for (let i = 0; i < 150; i++) { const x = r() * S, y = r() * S, R = 3 + r() * r() * 26, k = .12 + r() * .35, ring = r() > .55; for (let j = Math.floor(-R); j <= R; j++) for (let q = Math.floor(-R); q <= R; q++) { const l = Math.hypot(q, j) / R; if (l > 1) continue; const v = ring ? Math.exp(-(((l - .8) / .13) ** 2)) : (1 - l * l) ** 1.5; f[((y + j + S) % S | 0) * S + ((x + q + S) % S | 0)] += v * k; } }
  for (let i = 0; i < 26; i++) { let x = r() * S, y = r() * S, a = r() * 6.28; for (let j = 0; j < 60; j++) { x += Math.cos(a); y += Math.sin(a); a += (r() - .5) * .3; f[((y + S) % S | 0) * S + ((x + S) % S | 0)] += .22; } }
  for (let i = 0; i < d.length; i++) d[i] = 255 * Math.min(1, f[i]); const t = new THREE.DataTexture(d, S, S, THREE.RedFormat, THREE.UnsignedByteType); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.name = 'lens dirt'; t.needsUpdate = true; return t;
}
/** Everything between linear light and the display, then the highway on top. */
export class Final {
  /** src: { U, color (texture node), exposure, bloom, dof|null, overlay, taa: bool } */
  constructor(src) {
    this.src = src; this.bloomGain = u(.12); this.saturation = u(1); this.tint = u(new THREE.Color(1, 1, 1)); this.vignette = u(.18); this.aberration = u(.15); this.grain = u(.12); this.flash = u(new THREE.Color(0, 0, 0)); this.dirt = u(.5); this.sharpness = u(.45); this.dofOn = u(0); this.overlayBloom = u(.35); this.overlayOn = u(1); this.fade = u(1);
    this.dirtTex = dirtTexture(); const dirtT = texture(this.dirtTex);
    this.pass = new Pass('final', Fn(() => {
      const { U, color, exposure, bloom, dof, overlay, taa } = src, p = uv().toVar(), e = exposure.toVar(), px = vec2(1).div(taa ? U.outSize : U.size).toVar(), scale = taa ? vec2(1) : U.uvScale;
      const S = (q) => { const m = px.mul(.5); return saneColor(color.sample(q.clamp(m, m.oneMinus()).mul(scale)).level(0).rgb).mul(e); };
      const cv = p.sub(.5).mul(vec2(U.outSize.x.div(U.outSize.y).min(2.4), 1)).toVar(), r2 = dot(cv, cv).toVar(), press = (c) => c.div(max(c.r, max(c.g, c.b)).add(1)), open = (c) => c.div(max(float(1).sub(max(c.r, max(c.g, c.b))), 1 / 4096));
      const c = vec3(0).toVar();
      if (taa) { // contrast-adaptive sharpening on compressed colour, green channel centred, red and blue pulled apart towards the corners
        const ca = p.sub(.5).mul(r2.mul(this.aberration).mul(.006)).toVar(), m = press(S(p)).toVar(); If(this.aberration.greaterThan(.001), () => { m.r.assign(press(S(p.add(ca))).r); m.b.assign(press(S(p.sub(ca))).b); });
        const n = press(S(p.add(vec2(0, px.y.negate())))).toVar(), s = press(S(p.add(vec2(0, px.y)))).toVar(), w = press(S(p.add(vec2(px.x.negate(), 0)))).toVar(), E = press(S(p.add(vec2(px.x, 0)))).toVar(), lo = min(m, min(min(n, s), min(w, E))).toVar(), hi = max(m, max(max(n, s), max(w, E))).toVar();
        const l = luma(hi), amp = min(luma(lo), l.oneMinus()).div(l.max(1e-3)).clamp().sqrt().mul(this.sharpness).mul(-.19).toVar(); c.assign(open(m.add(n.add(s).add(w).add(E).mul(amp)).div(amp.mul(4).add(1)).clamp(lo.mul(.9), hi.mul(1.05)).clamp(0, .9998)));
      } else { // FXAA: blur along the edge that luma finds
        const L = (q) => luma(press(S(q))), nw = L(p.add(px.mul(vec2(-.5, -.5)))).toVar(), ne = L(p.add(px.mul(vec2(.5, -.5)))).toVar(), sw = L(p.add(px.mul(vec2(-.5, .5)))).toVar(), se = L(p.add(px.mul(vec2(.5, .5)))).toVar(), m = S(p).toVar(), lm = luma(press(m)).toVar(), lo = min(lm, min(min(nw, ne), min(sw, se))).toVar(), hi = max(lm, max(max(nw, ne), max(sw, se))).toVar();
        const dir = vec2(nw.add(ne).sub(sw.add(se)).negate(), nw.add(sw).sub(ne.add(se))).toVar(), k = float(1).div(min(abs(dir.x), abs(dir.y)).add(nw.add(ne).add(sw).add(se).mul(.03125).max(1 / 128))); dir.assign(dir.mul(k).clamp(-8, 8).mul(px));
        const A = press(S(p.add(dir.mul(1 / 3 - .5)))).add(press(S(p.add(dir.mul(2 / 3 - .5))))).mul(.5).toVar(), B = A.mul(.5).add(press(S(p.add(dir.mul(-.5)))).add(press(S(p.add(dir.mul(.5))))).mul(.25)).toVar(), lb = luma(B); c.assign(hi.sub(lo).lessThan(max(hi.mul(.1), .02)).select(m, open(lb.lessThan(lo).or(lb.greaterThan(hi)).select(A, B))));
      }
      if (dof) If(this.dofOn.greaterThan(.5), () => { const d = dof.node.sample(p).level(0).toVar(); c.assign(mix(c, d.rgb.mul(e), d.a)); });
      const b = bloom.node.sample(p).level(0).rgb.toVar(); c.addAssign(b.mul(this.bloomGain).mul(dirtT.sample(p.mul(vec2(U.outSize.x.div(U.outSize.y).mul(1.4), 1.4))).level(0).r.mul(this.dirt).mul(2.5).add(1)));
      c.mulAssign(float(1).div(r2.mul(this.vignette).mul(1.7).add(1)).pow2()); // cos^4-like falloff
      c.assign(mix(vec3(luma(c)), c, this.saturation).max(0).mul(this.tint).add(this.flash).mul(this.fade));
      const out = acesFilmicToneMapping(c, float(1)).toVar();
      // film grain lives in the mid-tones
      const g = fract(sin(dot(screenCoordinate.xy.add(U.frame.mul(vec2(17.13, 9.71))), vec2(12.9898, 78.233))).mul(43758.5453)).sub(.5).toVar(), lum = luma(out).toVar(); out.mulAssign(g.mul(this.grain).mul(exp(lum.mul(-3.5))).mul(.5).add(1));
      if (overlay) If(this.overlayOn.greaterThan(.5), () => { const o = overlay.node.sample(p).level(0).toVar(), h = o.rgb.max(0).add(overlay.bloom.node.sample(p).level(0).rgb.mul(this.overlayBloom)); out.assign(out.mul(o.a.clamp().oneMinus()).add(acesFilmicToneMapping(h, float(1)))); });
      return vec4(sRGBTransferOETF(out.clamp()).add(g.div(255)), 1);
    })());
  }
  render(r) { this.pass.render(r, null); }
  dispose() { this.pass.dispose(); this.dirtTex.dispose(); }
}
