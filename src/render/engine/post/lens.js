import * as THREE from 'three/webgpu';
import { Fn, Loop, texture, uniform, renderGroup, int, ivec2, vec2, vec3, vec4, float, uv, max, exp, mix, dot, log2, exp2, sqrt, smoothstep, screenCoordinate, interleavedGradientNoise } from 'three/tsl';
import { Pass, target, PingPong, saneColor, luma } from '../common.js';
const u = (v) => uniform(v).setGroup(renderGroup);
/** Half-resolution pixels along the edge of a depth-of-field tile: at least the largest blur radius, so nine tiles hold everything that can reach a pixel. */
const TILE = 16;
/** Half-size copy of the resolved frame with mips: source for exposure, bloom, bokeh, SSGI and SSR. */
export class SceneMips {
  constructor(srcNode, W, H) {
    const t = this.target = target('scene mips', W >> 1, H >> 1); t.texture.generateMipmaps = true; t.texture.minFilter = THREE.LinearMipmapLinearFilter; this.node = texture(t.texture);
    this.pass = new Pass('scene half', vec4(saneColor(srcNode.sample(uv()).level(0).rgb), 1));
  }
  resize(W, H) { this.target.setSize(W >> 1, H >> 1); }
  render(r) { this.pass.render(r, this.target); }
  dispose() { this.target.dispose(); this.pass.dispose(); }
}
/**
 * Eye adaptation in a 1x1 texture. Meters the log average of the frame, throws away what lies outside 1.6 sigma (black drapes, lamp cores),
 * then follows only part of the way so a dark club stays dark. Faster towards light than towards darkness, like an eye.
 */
export class Exposure {
  constructor(U, mips) {
    this.compensation = u(1); this.auto = u(.6); this.key = u(.16); this.min = u(.3); this.max = u(2.4); this.up = u(1.1); this.down = u(2.6);
    this.pp = new PingPong(n => target('exposure' + n, 1, 1, { type: THREE.FloatType, format: THREE.RedFormat, filter: THREE.NearestFilter }), texture);
    this.metered = this.pp.node.load(ivec2(0, 0)).r; this.value = this.metered.mul(this.compensation);
    this.pass = new Pass('exposure', Fn(() => {
      const N = 14, M = 8, at = (i, j) => { const p = vec2(float(i).add(.5).div(N), float(j).add(.5).div(M)).toVar(), q = p.sub(vec2(.5, .52)); return { l: log2(luma(mips.sample(p).level(4).rgb).clamp(.002, 4000)).toVar(), w: exp(dot(q, q).mul(-3.2)) }; };
      const a = float(0).toVar(), b = float(0).toVar(), c = float(0).toVar(), run = (fn) => Loop({ start: int(0), end: int(M), type: 'int', condition: '<', name: 'j' }, ({ j }) => { Loop({ start: int(0), end: int(N), type: 'int', condition: '<', name: 'i' }, ({ i }) => fn(at(i, j))); });
      run(({ l, w }) => { a.addAssign(l.mul(w)); b.addAssign(l.mul(l).mul(w)); c.addAssign(w); });
      const mu = a.div(c).toVar(), sd = sqrt(max(b.div(c).sub(mu.mul(mu)), .04)).toVar(); a.assign(0); c.assign(0);
      run(({ l, w }) => { const k = w.mul(exp(l.sub(mu.add(sd.mul(.35))).div(sd.mul(1.1)).pow2().negate())).toVar(); a.addAssign(l.mul(k)); c.addAssign(k); });
      const avg = a.div(c.max(1e-4)), goal = this.auto.mul(log2(this.key).sub(avg)).clamp(log2(this.min), log2(this.max)), prev = log2(this.pp.prev.load(ivec2(0, 0)).r.max(1e-4)).toVar(), rate = goal.lessThan(prev).select(this.down, this.up);
      return vec4(exp2(U.reset.greaterThan(.5).select(goal, mix(prev, goal, exp(U.dt.mul(rate).negate()).oneMinus()))), 0, 0, 1);
    })());
  }
  render(r) { this.pp.swap(); this.pass.render(r, this.pp.a); }
  dispose() { this.pp.dispose(); this.pass.dispose(); }
}
/** Soft-knee bloom: 13-tap downsamples (first one Karis-weighted against fireflies) and tent upsamples with a slow tail for a lens-like glow. */
export class Bloom {
  constructor(name, srcNode, exposureNode, levels, W, H, { threshold = 1, knee = .7, lod = 0, first = 1 } = {}) {
    this.first = first; this.threshold = u(threshold); this.knee = u(knee); this.spread = u(.72); this.n = levels; this.down = []; this.up = [];
    for (let i = 0; i < levels; i++) { const w = Math.max(1, W >> (i + first)), h = Math.max(1, H >> (i + first)); this.down.push(target(`${name} down${i}`, w, h)); if (i < levels - 1) this.up.push(target(`${name} up${i}`, w, h)); }
    const e = exposureNode, bright = (c) => { const x = c.mul(e).toVar(), l = max(x.r, max(x.g, x.b)).toVar(), k = this.threshold.mul(this.knee).max(1e-4).toVar(), s = l.sub(this.threshold).add(k).clamp(0, k.mul(2)); return x.mul(max(s.mul(s).div(k.mul(4)), l.sub(this.threshold)).div(max(l, 1e-4))); };
    this.passes = this.down.map((t, i) => {
      const src = i ? texture(this.down[i - 1].texture) : srcNode, size = u(new THREE.Vector2(1, 1)); this[`s${i}`] = size;
      return new Pass(`${name} down ${i}`, Fn(() => {
        const p = uv(), px = vec2(1).div(size), S = (x, y) => src.sample(p.add(px.mul(vec2(x, y)))).level(i ? 0 : lod).rgb;
        if (!i) { const c = vec3(0).toVar(), w = float(0).toVar(); for (const [x, y, k] of [[0, 0, 2], [-1, -1, 1], [1, -1, 1], [-1, 1, 1], [1, 1, 1]]) { const s = bright(S(x, y)).toVar(), q = float(k).div(luma(s).mul(.25).add(1)).toVar(); c.addAssign(s.mul(q)); w.addAssign(q); } return vec4(saneColor(c.div(w)), 1); }
        const a = S(-1, -1).add(S(1, -1)).add(S(-1, 1)).add(S(1, 1)).mul(.125), b = S(-2, -2).add(S(2, -2)).add(S(-2, 2)).add(S(2, 2)).mul(.03125), c = S(0, -2).add(S(-2, 0)).add(S(2, 0)).add(S(0, 2)).mul(.0625); return vec4(a.add(b).add(c).add(S(0, 0).mul(.125)), 1);
      })());
    });
    this.upPasses = this.up.map((t, i) => {
      const small = texture((i === levels - 2 ? this.down[i + 1] : this.up[i + 1]).texture), own = texture(this.down[i].texture), size = this[`s${i + 2}`] || (this[`s${i + 2}`] = u(new THREE.Vector2(1, 1)));
      return new Pass(`${name} up ${i}`, Fn(() => { const p = uv(), px = vec2(1).div(size), S = (x, y, k) => small.sample(p.add(px.mul(vec2(x, y)))).level(0).rgb.mul(k); const t = S(0, 0, .25).add(S(-1, 0, .125)).add(S(1, 0, .125)).add(S(0, -1, .125)).add(S(0, 1, .125)).add(S(-1, -1, .0625)).add(S(1, -1, .0625)).add(S(-1, 1, .0625)).add(S(1, 1, .0625)); return vec4(own.sample(p).level(0).rgb.mul(this.spread.oneMinus()).add(t.mul(this.spread)), 1); })());
    });
    this.node = texture(this.up[0].texture); this.resize(W, H);
  }
  resize(W, H) { const f = this.first - 1; for (let i = 0; i <= this.n; i++) { const w = Math.max(1, W >> (i + f)), h = Math.max(1, H >> (i + f)); this[`s${i}`]?.value.set(i ? w : W >> 1, i ? h : H >> 1); if (i) { this.down[i - 1].setSize(w, h); this.up[i - 1]?.setSize(w, h); } } }
  render(r) { this.passes.forEach((p, i) => p.render(r, this.down[i])); for (let i = this.up.length - 1; i >= 0; i--) this.upPasses[i].render(r, this.up[i]); }
  dispose() { for (const t of [...this.down, ...this.up]) t.dispose(); for (const p of [...this.passes, ...this.upPasses]) p.dispose(); }
}
/**
 * Thin-lens depth of field at half resolution. Blur size follows the real camera: 24 mm sensor, focal length from the field of view, f-number
 * from post.dofAperture. Highlights keep their energy so out-of-focus lamps open into discs. Nearer things may spread over the focus plane,
 * background blur may not leak onto it. A coarse map of the largest blur nearby says how far and how densely each pixel has to look, so what is in
 * focus costs nothing and a small disc is not searched with the taps of a large one.
 */
export class DepthOfField {
  constructor(src, W, H, taps = 44) {
    const { U, prep, mips } = src; this.U = U; this.focus = u(8); this.scale = u(0); this.maxR = u(.016); this.pre = target('dof pre', W >> 1, H >> 1); this.out = target('dof', W >> 1, H >> 1); this.tmp = target('dof tmp', W >> 1, H >> 1); this.node = texture(this.out.texture); const preT = texture(this.pre.texture), tmpT = texture(this.tmp.texture); this.tiles = target('dof tiles', Math.ceil((W >> 1) / TILE), Math.ceil((H >> 1) / TILE), { format: THREE.RedFormat, filter: THREE.NearestFilter }); const tileT = texture(this.tiles.texture);
    // signed radius in units of screen height: negative = in front of the focus plane
    this.coc = (z) => z.sub(this.focus).div(z.max(.05)).mul(this.scale).clamp(this.maxR.negate(), this.maxR);
    this.prePass = new Pass('dof prefilter', Fn(() => { const p = uv(); return vec4(mips.sample(p).level(0).rgb, this.coc(prep.z(p).min(500))); })());
    this.tilePass = new Pass('dof tiles', Fn(() => {
      const o = ivec2(screenCoordinate.xy.floor()).mul(TILE).toVar(), lim = ivec2(U.outSize.mul(.5).floor()).sub(1), m = float(0).toVar();
      Loop({ start: int(0), end: int(TILE / 2), type: 'int', condition: '<', name: 'j' }, ({ j }) => { Loop({ start: int(0), end: int(TILE / 2), type: 'int', condition: '<', name: 'i' }, ({ i }) => { m.assign(max(m, preT.load(o.add(ivec2(i, j).mul(2)).clamp(ivec2(0), lim)).a.abs())); }); });
      return vec4(m, 0, 0, 1);
    })());
    this.gather = new Pass('dof gather', Fn(() => {
      const p = uv().toVar(), c = preT.sample(p).level(0).toVar(), asp = U.outSize.y.div(U.outSize.x), rot = interleavedGradientNoise(screenCoordinate.xy.floor()).mul(6.2832).toVar(), sum = c.rgb.toVar(), wsum = float(1).toVar(), nearA = float(0).toVar(), nearC = vec3(0).toVar(), R = float(0).toVar(), px = float(2).div(U.outSize.y).toVar();
      const tc = ivec2(screenCoordinate.xy.floor()).div(TILE).toVar(), tl = ivec2(U.outSize.mul(.5).div(TILE).ceil()).sub(1); Loop({ start: int(-1), end: int(2), type: 'int', condition: '<', name: 'j' }, ({ j }) => { Loop({ start: int(-1), end: int(2), type: 'int', condition: '<', name: 'i' }, ({ i }) => { R.assign(max(R, tileT.load(tc.add(ivec2(i, j)).clamp(ivec2(0), tl)).r)); }); });
      const sharp = R.lessThan(px.mul(.6)).toVar(), k = R.div(this.maxR).clamp(), n = sharp.select(0, int(k.mul(k).mul(.5).add(k.mul(.5)).mul(taps).max(10))).toVar(), N = float(n.max(1)).toVar(); R.assign(R.mul(1.1).min(this.maxR));
      Loop({ start: int(0), end: n, type: 'int', condition: '<', name: 'i' }, ({ i }) => {
        const r = sqrt(float(i).add(.5).div(N)).toVar(), a = float(i).mul(2.399963).add(rot), d = r.mul(R).toVar(), s = preT.sample(p.add(vec2(a.cos().mul(asp), a.sin()).mul(d))).level(0).toVar();
        const far = s.a.max(0).min(max(c.a, 0).mul(1.6).add(px)), w = smoothstep(d.sub(px), d.add(px), far).toVar(); sum.addAssign(s.rgb.mul(w)); wsum.addAssign(w);
        const q = smoothstep(d.sub(px), d.add(px), s.a.negate()).toVar(); nearC.addAssign(s.rgb.mul(q)); nearA.addAssign(q);
      });
      const na = nearA.div(N).mul(2.4).clamp().toVar(), farA = smoothstep(px.mul(.6), px.mul(1.8), max(c.a, 0)), nc = nearC.div(nearA.max(1e-3)), col = mix(sum.div(wsum), nc, na);
      return vec4(col, max(farA, max(na, smoothstep(px.mul(.6), px.mul(1.8), c.a.negate()))));
    })());
    // 3x3 tent hides the spiral
    this.smooth = new Pass('dof smooth', Fn(() => { const p = uv(), px = vec2(2).div(U.outSize), S = (x, y, k) => tmpT.sample(p.add(px.mul(vec2(x, y)))).level(0).mul(k); return S(0, 0, .25).add(S(.8, .8, .1875)).add(S(-.8, .8, .1875)).add(S(.8, -.8, .1875)).add(S(-.8, -.8, .1875)); })());
  }
  /** fov in degrees, focus in metres, N = f-number. */
  set(fov, focus, N, strength = 1) { const f = .012 / Math.tan(fov * Math.PI / 360); this.focus.value = Math.max(.3, focus); this.scale.value = N > 0 ? strength * f * f / (N * Math.max(focus - f, .1)) / .024 / 2 : 0; return this.scale.value * 1440 > .6; }
  resize(W, H) { for (const t of [this.pre, this.out, this.tmp]) t.setSize(W >> 1, H >> 1); this.tiles.setSize(Math.ceil((W >> 1) / TILE), Math.ceil((H >> 1) / TILE)); }
  render(r) { this.prePass.render(r, this.pre); this.tilePass.render(r, this.tiles); this.gather.render(r, this.tmp); this.smooth.render(r, this.out); }
  dispose() { for (const t of [this.pre, this.out, this.tmp, this.tiles]) t.dispose(); for (const p of [this.prePass, this.tilePass, this.gather, this.smooth]) p.dispose(); }
}
