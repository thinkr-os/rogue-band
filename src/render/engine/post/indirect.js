import * as THREE from 'three/webgpu';
import { If, Loop, Break, texture, uniform, renderGroup, int, uint, ivec2, vec2, vec3, vec4, float, dot, cross, normalize, acos, abs, max, min, sign, sqrt, exp, screenCoordinate, countOneBits, fract, mix, PI, reflect, unpackOctahedralToNormal } from 'three/tsl';
import { Pass, target, PingPong, saneColor, luma, pair } from '../common.js';
/**
 * Half-resolution indirect light: diffuse irradiance with ambient occlusion in one target, reflected radiance in the other.
 * Near field comes from the screen (visibility bitmask, 32 sectors), everything further from the voxel cones or the probe grid, sky last.
 * Both are accumulated over time together, clipped to their neighbourhood so moving stage light never smears, then blurred with an edge stop.
 */
const oct = unpackOctahedralToNormal;
export class Indirect {
  /** src: { U, prep, gbuffer, history (texture node of last frame's display-resolution image), rig, volume, probes, sky(dir, rough) } */
  constructor(src, tier, W, H) {
    this.src = src; this.tier = tier; const w = W >> 1, h = H >> 1, u = (v) => uniform(v).setGroup(renderGroup);
    this.radius = u(1.6); this.thickness = u(.35); this.aoPower = u(1.15); this.ssgiGain = u(1); this.giGain = u(1); this.ssrOn = u(1); this.aoOn = u(1);
    const make = (n) => { const t = target('indirect' + n, w, h, { count: 2 }); return t; };
    this.raw = make('Raw'); this.hist = new PingPong(make, texture); this.tmp = make('Tmp'); this.out = make('Out');
    this.rawD = texture(this.raw.textures[0]); this.rawS = texture(this.raw.textures[1]); this.outD = texture(this.out.textures[0]); this.outS = texture(this.out.textures[1]);
    this.histD = this.hist.prev; this.histS = this.hist.extra[0].prev;
    this.trace = new Pass('indirect trace', this.#trace()); this.temporal = new Pass('indirect temporal', this.#temporal());
    this.blurA = new Pass('indirect blur a', this.#blur(this.hist.node, this.hist.extra[0].node, 1)); this.blurB = new Pass('indirect blur b', this.#blur(texture(this.tmp.textures[0]), texture(this.tmp.textures[1]), 2.5));
  }
  resize(W, H) { for (const t of [this.raw, this.hist.a, this.hist.b, this.tmp, this.out]) t.setSize(W >> 1, H >> 1); }
  render(r, mark) {
    const { U } = this.src, w = U.size.value.x >> 1, h = U.size.value.y >> 1;
    this.trace.render(r, this.raw, w, h); mark?.('gi trace');
    this.hist.swap(); this.temporal.render(r, this.hist.a, w, h); this.blurA.render(r, this.tmp, w, h); this.blurB.render(r, this.out, w, h); mark?.('gi denoise');
  }
  #sectorMask(a, b) { // bits covered by the angular interval a..b in 0..1
    const s = uint(a.mul(32).floor().clamp(0, 31)).toVar(), n = uint(b.sub(a).mul(32).add(.5).floor().clamp(0, 32)).toVar();
    return n.equal(uint(0)).select(uint(0), uint(0xffffffff).shiftRight(uint(32).sub(n)).shiftLeft(s));
  }
  #trace() {
    const { U, prep, history, volume, probes, rig } = this.src, T = this.tier;
    return pair(() => {
      const c = ivec2(screenCoordinate.xy.floor()).toVar(), z = prep.depthT.load(c).r.toVar(), E = vec3(0).toVar(), ao = float(1).toVar(), S = vec4(0).toVar();
      If(z.lessThan(U.far.mul(.98)), () => {
        const p = vec2(c).add(.5).mul(2).div(U.size).toVar(), nr = prep.normalT.load(c).toVar(), N = oct(nr.xy).toVar(), rough = nr.z.toVar(), P = U.viewPos(p, z).toVar(), Pw = U.viewInv.mul(vec4(P, 1)).xyz.toVar(), Vn = normalize(P.negate()).toVar(), Nv = U.view.mul(vec4(N, 0)).xyz.toVar();
        const n0 = U.ign().toVar(), n1 = U.ign(37.7).toVar(), n2 = U.ign(71.3).toVar(), near = vec3(0).toVar(), vis = float(0).toVar();
        // ---- near field: visibility bitmask ----
        const slices = T.ao.slices, steps = T.ao.steps, rad = this.radius.div(z).div(U.projInfo.y).mul(.5).min(.28).toVar(), aspect = U.size.y.div(U.size.x);
        P.mulAssign(.999);
        Loop({ start: int(0), end: int(slices), type: 'int', condition: '<', name: 's' }, ({ s }) => {
          const phi = float(s).add(n0).mul(Math.PI / slices).toVar(), om = vec2(phi.cos(), phi.sin()).toVar(), dir = vec3(om, 0), ortho = dir.sub(Vn.mul(dot(dir, Vn))).toVar(), axis = normalize(cross(dir, Vn)).toVar(), pn = Nv.sub(axis.mul(dot(Nv, axis))).toVar(), pl = pn.length().max(1e-4).toVar();
          const gam = sign(dot(ortho, pn)).mul(acos(dot(pn, Vn).div(pl).clamp(-1, 1))).toVar(), occ = uint(0).toVar();
          Loop({ start: int(0), end: int(steps * 2), type: 'int', condition: '<', name: 'k' }, ({ k }) => {
            const side = float(k.bitAnd(int(1))).mul(2).sub(1).toVar(), t = float(k.shiftRight(int(1))).add(n1).div(steps).toVar(), off = vec2(om.x.mul(aspect), om.y.negate()).mul(side).mul(t.mul(t).mul(rad).add(1.5 / 1000)), q = p.add(off).toVar();
            If(q.x.greaterThan(0).and(q.x.lessThan(1)).and(q.y.greaterThan(0)).and(q.y.lessThan(1)), () => {
              const sz = prep.z(q).toVar(), sp = U.viewPos(q, sz).toVar(), d = sp.sub(P).toVar(), dl = d.length().max(1e-4).toVar(), dn = d.div(dl).toVar(), back = normalize(d.sub(Vn.mul(this.thickness.mul(float(1).add(z.mul(.03))))));
              const hf = acos(dot(dn, Vn).clamp(-1, 1)).toVar(), hb = acos(dot(back, Vn).clamp(-1, 1));
              const fr = side.mul(hf).sub(gam).add(PI.mul(.5)).div(PI).clamp(), bk = side.mul(hb).sub(gam).add(PI.mul(.5)).div(PI).clamp(), a = min(fr, bk).toVar(), b = max(fr, bk).toVar();
              const bits = this.#sectorMask(a, b).bitAnd(occ.bitNot()).toVar(), fall = dl.div(this.radius).oneMinus().clamp().toVar();
              if (T.ssgi) If(bits.notEqual(uint(0)).and(sz.lessThan(1e5)), () => {
                const sn = U.view.mul(vec4(prep.n(q), 0)).xyz, w = float(countOneBits(bits)).div(32).mul(max(dot(Nv, dn), 0)).mul(hf.sin()).mul(dot(sn, dn).lessThan(-.05).select(1, .15)).mul(pl);
                near.addAssign(this.#lit(q, sz, history).mul(w));
              });
              If(fall.greaterThan(.08), () => { occ.assign(occ.bitOr(bits)); });
            });
          });
          vis.addAssign(float(countOneBits(occ)).div(32).oneMinus());
        });
        ao.assign(this.aoOn.greaterThan(.5).select(vis.div(slices).clamp().pow(this.aoPower), 1)); near.mulAssign(this.aoOn.mul(Math.PI * Math.PI / slices).mul(this.ssgiGain));
        // ---- far field ----
        const off = Pw.add(N.mul(volume ? volume.voxelSizeNode.mul(1.4) : .15)).toVar();
        if (T.gi === 'cones' && volume) { const g = volume.diffuse(off, N, T.giCones, n1, n2); E.assign(g.mul(PI)); }
        else if (probes) E.assign(probes.irradiance(Pw, N));
        E.assign(E.mul(this.giGain).add(rig.ambient(N)).mul(ao).add(near));
        // ---- reflections ----
        const mask = nr.w; // unlit surfaces need none
        If(mask.greaterThan(.1).and(this.ssrOn.greaterThan(.5)), () => { S.assign(this.#reflect({ p, z, P, Pw, N, Nv, Vn, rough, n0, n1, n2, off, E })); });
      });
      return [vec4(E.min(2e4), ao), S.min(2e4)];
    });
  }
  /** Last frame's image where screen point q was then. */
  #lit(q, z, history, lod = 2) {
    const { U } = this.src, s = U.prevScreen(U.worldPos(q, z)).toVar(), ok = s.x.greaterThan(0).and(s.x.lessThan(1)).and(s.y.greaterThan(0)).and(s.y.lessThan(1)).and(U.reset.lessThan(.5));
    return ok.select(saneColor(history.sample(s.xy).level(lod).rgb), vec3(0));
  }
  #reflect({ p, z, P, Pw, N, Nv, Vn, rough, n0, n1, n2, off, E }) {
    const { U, prep, history, volume, probes, rig } = this.src, sky = (d, r) => rig.sky(d, r), T = this.tier, out = vec4(0).toVar(), a = rough.mul(rough).toVar();
    // GGX half vector, tail trimmed so a single ray per pixel converges
    const xi = n2.mul(.75), ct = sqrt(xi.oneMinus().div(a.mul(a).sub(1).mul(xi).add(1))), st = sqrt(ct.mul(ct).oneMinus().max(0)), ph = fract(n0.add(n1)).mul(6.2832), up = abs(Nv.z).lessThan(.99).select(vec3(0, 0, 1), vec3(1, 0, 0)), tx = normalize(cross(up, Nv)).toVar(), ty = cross(Nv, tx);
    const Hh = normalize(tx.mul(ph.cos().mul(st)).add(ty.mul(ph.sin().mul(st))).add(Nv.mul(ct))), R = reflect(Vn.negate(), Hh).toVar(); R.assign(dot(R, Nv).lessThan(.02).select(reflect(Vn.negate(), Nv), R)); const Rw = U.viewInv.mul(vec4(R, 0)).xyz.toVar();
    const fall = vec3(0).toVar();
    // rough surfaces, or anything the screen cannot answer
    const far = () => {
      if (T.gi === 'cones' && volume) { // a lobe this wide sees what the diffuse cones saw already: brick, cloth and concrete need no cone of their own
        const wide = rough.smoothstep(.72, .86).toVar(), c = E.div(Math.PI).toVar(); If(wide.lessThan(1), () => { c.assign(mix(volume.specular(off, Rw, a.mul(.7).add(.06), sky(Rw, rough)), c, wide)); }); return c;
      }
      if (probes) return mix(probes.radiance(Pw.add(Rw.mul(.6)), Rw), sky(Rw, rough), probes.open(Pw));
      return sky(Rw, rough);
    };
    fall.assign(far());
    if (T.ssr) {
      const hit = float(0).toVar(), col = vec3(0).toVar(), end = float(1).toVar();
      If(rough.lessThan(.72), () => {
        // march in screen space with perspective-correct depth
        const maxD = R.z.greaterThan(0).select(P.z.negate().sub(U.near.mul(2)).div(R.z), 60).min(z.mul(1.6).add(12)).max(.05).toVar(), Q = P.add(R.mul(maxD)).toVar(), s0 = p, s1 = U.project(Q).toVar(), k0 = z.reciprocal(), k1 = Q.z.negate().reciprocal(), dS = s1.sub(s0).toVar();
        const clip = min(1, min(dS.x.greaterThan(0).select(s0.x.oneMinus(), s0.x).div(abs(dS.x).max(1e-5)), dS.y.greaterThan(0).select(s0.y.oneMinus(), s0.y).div(abs(dS.y).max(1e-5)))).toVar(), prev = float(0).toVar(), zp = z.toVar(), n = T.ssr;
        Loop({ start: int(0), end: int(n), type: 'int', condition: '<', name: 'q' }, ({ q }) => {
          const f = float(q).add(n1).add(.35).div(n).toVar(), t = f.mul(f.mul(.6).add(.4)).mul(clip).toVar(), uvq = s0.add(dS.mul(t)).toVar(), rz = mix(k0, k1, t).reciprocal().toVar(), sz = prep.z(uvq).toVar(), thick = max(rz.sub(zp).abs().mul(1.5), rz.mul(.012).add(.03)).toVar();
          If(rz.greaterThan(sz.mul(1.002).add(.004)).and(rz.sub(sz).lessThan(thick)), () => {
            const lo = prev.toVar(), hi = t.toVar();
            Loop({ start: int(0), end: int(4), type: 'int', condition: '<', name: 'b' }, () => { const m = lo.add(hi).mul(.5).toVar(), mz = mix(k0, k1, m).reciprocal(); If(mz.greaterThan(prep.z(s0.add(dS.mul(m)))), () => { hi.assign(m); }).Else(() => { lo.assign(m); }); });
            const h = s0.add(dS.mul(hi)).toVar(), hz = prep.z(h).toVar(), hn = U.view.mul(vec4(prep.n(h), 0)).xyz; const edge = min(min(h.x, h.x.oneMinus()), min(h.y, h.y.oneMinus())).mul(12).clamp();
            const travel = U.viewPos(h, hz).sub(P).length().toVar(); hit.assign(edge.mul(dot(hn, R).lessThan(.15).select(1, 0)).mul(rough.sub(.5).div(.22).clamp().oneMinus())); end.assign(travel);
            col.assign(this.#lit(h, hz, history, a.mul(travel).div(z).mul(U.outSize.y).mul(.6).max(1).log2().clamp(0, 5))); Break();
          });
          prev.assign(t); zp.assign(rz);
        });
      });
      out.assign(vec4(mix(fall, col, hit), 1));
    } else out.assign(vec4(fall, 1));
    return out;
  }
  #temporal() {
    const { U, prep } = this.src;
    return pair(() => {
      const c = ivec2(screenCoordinate.xy.floor()).toVar(), z = prep.depthT.load(c).r.toVar(), d = this.rawD.load(c).toVar(), s = this.rawS.load(c).toVar(), lim = ivec2(U.size.mul(.5)).sub(1);
      If(z.lessThan(1e5), () => {
        const p = vec2(c).add(.5).mul(2).div(U.size), w = U.worldPos(p, z).toVar(), q = U.prevScreen(w).toVar(), rough = prep.normalT.load(c).z;
        const m1 = vec4(0).toVar(), m2 = vec4(0).toVar(), k1 = vec3(0).toVar(), k2 = vec3(0).toVar();
        Loop({ start: int(-1), end: int(2), type: 'int', condition: '<', name: 'j' }, ({ j }) => { Loop({ start: int(-1), end: int(2), type: 'int', condition: '<', name: 'i' }, ({ i }) => {
          const o = c.add(ivec2(i, j).mul(2)).clamp(ivec2(0), lim), a = this.rawD.load(o).toVar(), b = this.rawS.load(o).rgb.toVar(); m1.addAssign(a); m2.addAssign(a.mul(a)); k1.addAssign(b); k2.addAssign(b.mul(b));
        }); });
        m1.divAssign(9); m2.divAssign(9); k1.divAssign(9); k2.divAssign(9); const sd = m2.sub(m1.mul(m1)).max(0).sqrt().mul(1.6).add(m1.mul(.06)).add(.002).toVar(), ss = k2.sub(k1.mul(k1)).max(0).sqrt().mul(rough.lessThan(.25).select(1.1, 1.8)).add(k1.mul(.04)).add(.002).toVar();
        const m = vec2(1).div(U.size), hp = q.xy.clamp(m, m.oneMinus()).mul(U.prevUvScale), hz = this.src.rig.prevDepthNode.load(ivec2(q.xy.mul(U.size).mul(U.prevUvScale).div(U.uvScale).mul(.5).floor())).r;
        const ok = q.x.greaterThan(0).and(q.x.lessThan(1)).and(q.y.greaterThan(0)).and(q.y.lessThan(1)).and(U.reset.lessThan(.5)).and(abs(hz.sub(q.z)).lessThan(q.z.mul(.04).add(.05))).toVar();
        If(ok, () => {
          const hd = this.histD.sample(hp).level(0).toVar(), hs = this.histS.sample(hp).level(0).toVar(); const kd = uniformRate(U, 9), ks = rough.lessThan(.12).select(uniformRate(U, 28), uniformRate(U, 12));
          d.assign(mix(hd.clamp(m1.sub(sd), m1.add(sd)), d, kd)); s.assign(vec4(mix(hs.rgb.clamp(k1.sub(ss), k1.add(ss)), s.rgb, ks), s.a));
        });
      });
      return [d, s];
    });
  }
  #blur(D, S, step) {
    const { U, prep } = this.src;
    return pair(() => {
      const c = ivec2(screenCoordinate.xy.floor()).toVar(), z = prep.depthT.load(c).r.toVar(), sd = D.load(c).toVar(), ss = S.load(c).toVar(), wd = float(1).toVar(), ws = float(1).toVar(), nr = prep.normalT.load(c).toVar(), N = oct(nr.xy).toVar(), lim = ivec2(U.size.mul(.5)).sub(1), rot = U.ign(step * 11).mul(6.2832).toVar(), l0 = luma(ss.rgb).toVar();
      If(z.lessThan(1e5), () => {
        const kr = nr.z.mul(3).clamp(.0, 1).toVar();
        Loop({ start: int(0), end: int(8), type: 'int', condition: '<', name: 'i' }, ({ i }) => {
          const a = float(i).mul(2.399963).add(rot), r = sqrt(float(i).add(.5)).mul(step), o = vec2(a.cos(), a.sin()).mul(r).toVar(), q = c.add(ivec2(o.add(.5).floor())).clamp(ivec2(0), lim).toVar(), qn = prep.normalT.load(q).toVar(), qz = prep.depthT.load(q).r;
          const w = exp(abs(qz.sub(z)).div(z.mul(.012).add(.02)).negate()).mul(max(dot(N, oct(qn.xy)), 0).pow(12)).toVar(); sd.addAssign(D.load(q).mul(w)); wd.addAssign(w);
          const b = S.load(q).toVar(), w2 = w.mul(kr).mul(qn.w.greaterThan(.1).select(1, 0)).div(abs(luma(b.rgb).sub(l0)).mul(nr.z.oneMinus().max(0).mul(2)).add(1)); ss.addAssign(b.mul(w2)); ws.addAssign(w2);
        });
      });
      return [sd.div(wd), ss.div(ws)];
    });
  }
  /** Joint bilateral upsample for the full-resolution composite. Returns { E: vec4 (irradiance, ao), S: vec4 }. */
  upsample(p, z, N) {
    const { U, prep } = this.src, s = U.size.mul(.5), f = p.mul(s).sub(.5), b = f.floor(), k = f.sub(b).toVar(), D = vec4(0).toVar(), S = vec4(0).toVar(), W = float(0).toVar(), lim = ivec2(s).sub(1);
    for (let i = 0; i < 4; i++) {
      const o = [i & 1, i >> 1], q = ivec2(b.add(vec2(...o))).clamp(ivec2(0), lim).toVar(), bl = (o[0] ? k.x : k.x.oneMinus()).mul(o[1] ? k.y : k.y.oneMinus()).add(.02), qn = prep.normalT.load(q).toVar();
      const w = bl.mul(float(1).div(abs(prep.depthT.load(q).r.sub(z)).div(z.mul(.01).add(.01)).add(.05))).mul(max(dot(N, oct(qn.xy)), .02).pow(4)).toVar(); D.addAssign(this.outD.load(q).mul(w)); S.addAssign(this.outS.load(q).mul(w)); W.addAssign(w);
    }
    return { E: D.div(W.max(1e-5)), S: S.div(W.max(1e-5)) };
  }
  dispose() { for (const t of [this.raw, this.tmp, this.out, this.hist]) t.dispose(); for (const p of [this.trace, this.temporal, this.blurA, this.blurB]) p.dispose(); }
}
/** Blend rate that keeps the same time constant (1/k seconds) at any frame rate. */
const uniformRate = (U, k) => exp(U.dt.mul(k).negate()).oneMinus().clamp(.04, 1);
