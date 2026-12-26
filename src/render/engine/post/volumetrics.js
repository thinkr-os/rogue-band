import * as THREE from 'three/webgpu';
import { Fn, If, Loop, instanceIndex, positionGeometry, varying, uniform, renderGroup, texture, texture3D, ivec2, int, vec2, vec3, vec4, float, dot, cross, normalize, max, min, mix, abs, exp, sqrt, atan, tan, select, smoothstep, screenCoordinate, cameraProjectionMatrix, cameraViewMatrix } from 'three/tsl';
import { Pass, target, noise3D, addOnly } from '../common.js';
import { ROW, MAX_LIGHTS } from '../lightdata.js';
/**
 * Light in air, at reduced resolution. A fullscreen pass gathers sun/moon shafts through the cascades plus ambient glow; every spot beam is a
 * cone hull whose pixels integrate exactly the cone's own interval with samples spaced by equal angle around the lamp, so many narrow beams
 * stay cheap and noise-free. Beams read the rig's light texture: no per-beam CPU work and no pipelines tied to the number of lights.
 */
export class Volumetrics {
  constructor(src, tier, W, H) {
    this.src = src; this.tier = tier; this.div = tier.volumetric; const u = (v) => uniform(v).setGroup(renderGroup), w = Math.floor(W / this.div), h = Math.floor(H / this.div);
    this.density = u(.012); this.beamGain = u(1); this.wind = u(new THREE.Vector3(.12, .03, .06)); this.structure = u(.55); this.aniso = u(.55); this.sunGain = u(1); this.time = src.U.time; this.floor = u(-1); this.top = u(60);
    this.noise = noise3D(); this.noiseT = texture3D(this.noise, null, 0);
    this.raw = target('haze raw', w, h); this.out = target('haze', w, h); this.rawT = texture(this.raw.texture); this.outT = texture(this.out.texture);
    this.base = new Pass('haze base', this.#base()); this.blur = new Pass('haze blur', this.#blur());
    const SEG = 12, pos = [], idx = []; for (let z = 0; z < 2; z++) for (let i = 0; i < SEG; i++) pos.push(Math.cos(i / SEG * 2 * Math.PI), Math.sin(i / SEG * 2 * Math.PI), z); pos.push(0, 0, 0, 0, 0, 1);
    for (let i = 0; i < SEG; i++) { const j = (i + 1) % SEG; idx.push(i, i + SEG, j, j, i + SEG, j + SEG, SEG * 2, i, j, SEG * 2 + 1, j + SEG, i + SEG); }
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.instanceCount = MAX_LIGHTS; this.geometry = g;
    const m = this.material = new THREE.NodeMaterial(); m.name = 'beams'; m.side = THREE.BackSide; m.depthTest = m.depthWrite = false; addOnly(m); m.fog = m.lights = false;
    this.#beams(m); this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.scene = new THREE.Scene(); this.scene.add(this.mesh); this.scene.matrixWorldAutoUpdate = false;
  }
  resize(W, H) { const w = Math.floor(W / this.div), h = Math.floor(H / this.div); this.raw.setSize(w, h); this.out.setSize(w, h); }
  render(r, camera, count) {
    const { U } = this.src, w = Math.round(U.size.value.x / this.div), h = Math.round(U.size.value.y / this.div); this.base.render(r, this.raw, w, h);
    if (count > 0) { this.geometry.instanceCount = count; const ac = r.autoClear; r.autoClear = false; r.setRenderTarget(this.raw); this.raw.viewport.set(0, 0, w, h); r.render(this.scene, camera); r.autoClear = ac; }
    this.blur.render(r, this.out, w, h);
  }
  // ---- TSL ----
  /** Haze structure 0.4..1.8 drifting with the wind. */
  haze(p) { const q = p.add(this.wind.mul(this.time)), a = this.noiseT.sample(q.mul(.085)).level(0).r, b = this.noiseT.sample(q.mul(.31).add(this.wind.mul(this.time).mul(.7))).level(0).r; return mix(float(1), a.mul(1.3).add(b.mul(.7)), this.structure).mul(smoothstep(this.top, this.top.mul(.55), p.y)); }
  phase(c, g = this.aniso) { const g2 = g.mul(g); return g2.oneMinus().div(g2.add(1).sub(g.mul(c).mul(2)).pow(1.5)).mul(.0795775); }
  #frag() { const { U, prep } = this.src, p = screenCoordinate.xy.div(U.size.div(this.div).round()), z = prep.z(p).toVar(), v = U.viewPos(p, float(1)), len = v.length().toVar(); return { p, z, rd: U.viewInv.mul(vec4(v.div(len), 0)).xyz.toVar(), dist: z.mul(len).toVar() }; }
  #base() {
    const { U, rig, probes } = this.src, n = this.tier.fogSteps; if (!n) return vec4(0, 0, 0, 1);
    return Fn(() => {
      const { rd, dist } = this.#frag(), far = min(dist, 55).toVar(), jit = U.ign(23.1).toVar(), O = vec3(U.camPos), sum = vec3(0).toVar(), T = float(1).toVar(), on = this.density.greaterThan(1e-5);
      If(on, () => {
        const sunny = this.rigSun().greaterThan(1e-4).toVar(), ph = this.phase(dot(rd, rig.sunDir), float(.72)).toVar();
        Loop({ start: int(0), end: int(n), type: 'int', condition: '<', name: 'i' }, ({ i }) => {
          const a = float(i).div(n), b = float(i).add(1).div(n), t0 = a.mul(a).mul(far), t1 = b.mul(b).mul(far), dt = t1.sub(t0).toVar(), p = O.add(rd.mul(t0.add(dt.mul(jit)))).toVar(), sig = this.density.mul(this.haze(p)).toVar(), L = vec3(0).toVar();
          If(sunny, () => { const v = rig.sunShadow.greaterThan(.5).select(rig.suns.tap(p), 1); L.addAssign(rig.sunColor.mul(v.mul(ph).mul(this.sunGain)).mul(rig.cloudShadow ? rig.cloudShadow(p) : 1)); });
          L.addAssign(probes ? probes.mean(p) : rig.ambient(vec3(0, 1, 0)).div(Math.PI));
          const tr = exp(sig.mul(dt).negate()); sum.addAssign(L.mul(tr.oneMinus()).mul(T)); T.mulAssign(tr);
        });
      });
      return vec4(sum, T);
    })();
  }
  rigSun() { const c = this.src.rig.sunColor; return c.r.add(c.g).add(c.b); }
  #beams(m) {
    const { U, rig } = this.src, D = rig.data, n = this.tier.beamSteps, i = int(instanceIndex);
    const pos = varying(D.row(ROW.POS, i)), col = varying(D.row(ROW.COLOR, i)), dir = varying(D.row(ROW.DIR, i)), cone = varying(D.row(ROW.CONE, i)), right = varying(D.row(ROW.RIGHT, i)), beam = varying(D.row(ROW.BEAM, i));
    m.vertexNode = Fn(() => {
      const P = D.row(ROW.POS, i).toVar(), A = D.row(ROW.DIR, i).xyz.toVar(), B = D.row(ROW.BEAM, i).toVar(), R = D.row(ROW.RIGHT, i).xyz.toVar(), Y = cross(A, R), len = min(B.w, P.w), g = positionGeometry, h = g.z.mul(len), rr = h.mul(B.z).mul(1.05).add(.05), w = P.xyz.add(A.mul(h.sub(g.z.oneMinus().mul(.05)))).add(R.mul(g.x.mul(rr))).add(Y.mul(g.y.mul(rr))), dead = B.x.lessThan(.001).or(D.row(ROW.CONE, i).y.lessThan(.5));
      return select(dead, vec4(0, 0, -2, 1), cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(w, 1)));
    })();
    m.fragmentNode = Fn(() => {
      const { rd, dist } = this.#frag(), O = vec3(U.camPos), ax = normalize(dir.xyz).toVar(), cs = dir.w, co = O.sub(pos.xyz).toVar(), c2 = cs.mul(cs);
      // exact interval of the ray inside the forward cone
      const dv = dot(rd, ax).toVar(), cv = dot(co, ax).toVar(), qa = dv.mul(dv).sub(c2).toVar(), qb = dv.mul(cv).sub(dot(rd, co).mul(c2)).toVar(), qc = cv.mul(cv).sub(dot(co, co).mul(c2)), disc = qb.mul(qb).sub(qa.mul(qc)).toVar(), sum = vec3(0).toVar(), len = min(beam.w, pos.w);
      If(disc.greaterThan(0), () => {
        const sq = sqrt(disc), sa = select(abs(qa).lessThan(1e-6), float(1e-6), qa), r0 = qb.negate().sub(sq).div(sa), r1 = qb.negate().add(sq).div(sa), lo = min(r0, r1).toVar(), hi = max(r0, r1).toVar(), f0 = cv.add(lo.mul(dv)).greaterThan(0), f1 = cv.add(hi.mul(dv)).greaterThan(0);
        const t0 = float(0).toVar(), t1 = float(-1).toVar();
        If(qa.lessThan(0), () => { If(f0.or(f1), () => { t0.assign(lo); t1.assign(hi); }); }).Else(() => { If(f0.and(f1), () => { If(dv.greaterThan(0), () => { t0.assign(hi); t1.assign(1e4); }).Else(() => { t0.assign(-1e4); t1.assign(lo); }); }).ElseIf(f1, () => { t0.assign(hi); t1.assign(1e4); }).ElseIf(f0, () => { t0.assign(-1e4); t1.assign(lo); }); });
        const cap = len.sub(cv).div(select(abs(dv).lessThan(1e-5), float(1e-5), dv)); If(dv.greaterThan(0), () => { t1.assign(min(t1, cap)); }).Else(() => { t0.assign(max(t0, cap)); });
        t0.assign(max(t0, .01)); t1.assign(min(t1, dist));
        If(t1.greaterThan(t0), () => {
          // equi-angular sampling around the lamp
          const tc = dot(co, rd).negate().toVar(), Dm = sqrt(max(dot(co, co).sub(tc.mul(tc)), 1e-4)).toVar(), a0 = atan(t0.sub(tc), Dm).toVar(), a1 = atan(t1.sub(tc), Dm).toVar(), jit = U.ign(11.3).toVar(), slot = int(cone.z.add(.5)).toVar();
          Loop({ start: int(0), end: int(n), type: 'int', condition: '<', name: 'i' }, ({ i: _i, ...v }) => {
            const k = _i ?? v.i, th = a0.add(a1.sub(a0).mul(float(k).add(jit).div(n))), t = tc.add(Dm.mul(tan(th))).toVar(), p = O.add(rd.mul(t)).toVar(), l = p.sub(pos.xyz).toVar(), d = l.length().max(1e-3).toVar(), ray = l.div(d).toVar(), s = smoothstep(0, 1, dot(ray, ax).sub(cs).mul(cone.x)).toVar();
            const w = s.mul(this.phase(dot(rd, ray).negate())).mul(this.haze(p)).mul(exp(this.density.mul(d.add(t)).mul(-.6))).mul(smoothstep(len, len.mul(.55), d)).toVar();
            If(cone.w.greaterThan(.5), () => { const up = cross(ax, right.xyz), kk = dot(ray, ax).max(.01).mul(beam.z), q = vec2(dot(ray, right.xyz), dot(ray, up)).div(kk).mul(beam.y).mul(.5).add(.5).clamp(.01, .99); w.mulAssign(D.goboNode.sample(vec2(q.x.add(cone.w).div(8), q.y)).level(0).r.mul(1.35)); });
            If(cone.z.greaterThanEqual(0).and(w.greaterThan(1e-5)), () => { w.mulAssign(rig.spots.tap(p, slot)); });
            // the lens has a size: soften 1/d² inside it
            sum.addAssign(col.rgb.mul(w.mul(d.mul(d)).div(d.mul(d).add(col.w.mul(col.w).mul(6)))));
          });
          sum.mulAssign(a1.sub(a0).div(Dm).div(n).mul(this.density).mul(beam.x).mul(this.beamGain));
        });
      });
      return vec4(sum.min(4000), 0);
    })();
  }
  #blur() {
    const { U, prep } = this.src;
    return Fn(() => {
      const s = U.size.div(this.div).round().toVar(), c = ivec2(screenCoordinate.xy.floor()).toVar(), z = prep.z(vec2(c).add(.5).div(s)).toVar(), sum = vec4(0).toVar(), W = float(0).toVar(), lim = ivec2(s).sub(1);
      Loop({ start: int(-1), end: int(2), type: 'int', condition: '<', name: 'j' }, ({ j }) => { Loop({ start: int(-1), end: int(2), type: 'int', condition: '<', name: 'i' }, ({ i }) => {
        const q = c.add(ivec2(i, j)).clamp(ivec2(0), lim).toVar(), qz = prep.z(vec2(q).add(.5).div(s)), w = float(1).div(abs(qz.sub(z)).div(z.mul(.03).add(.1)).add(1)).mul(float(2).sub(abs(float(i)))).mul(float(2).sub(abs(float(j)))).toVar(); sum.addAssign(this.rawT.load(q).mul(w)); W.addAssign(w);
      }); });
      return sum.div(W);
    })();
  }
  /** Depth-aware upsample at screen uv p with linear depth z: rgb in-scatter, a transmittance. */
  upsample(p, z) {
    const { U, prep } = this.src, s = U.size.div(this.div).round(), f = p.mul(s).sub(.5), b = f.floor(), k = f.sub(b).toVar(), D = vec4(0).toVar(), W = float(0).toVar(), lim = ivec2(s).sub(1);
    for (let i = 0; i < 4; i++) { const o = [i & 1, i >> 1], q = ivec2(b.add(vec2(...o))).clamp(ivec2(0), lim).toVar(), w = (o[0] ? k.x : k.x.oneMinus()).mul(o[1] ? k.y : k.y.oneMinus()).add(.001).div(abs(prep.z(vec2(q).add(.5).div(s)).sub(z)).div(z.mul(.04).add(.05)).add(.06)).toVar(); D.addAssign(this.outT.load(q).mul(w)); W.addAssign(w); }
    return D.div(W);
  }
  dispose() { this.raw.dispose(); this.out.dispose(); this.noise.dispose(); this.base.dispose(); this.blur.dispose(); this.geometry.dispose(); this.material.dispose(); }
}
