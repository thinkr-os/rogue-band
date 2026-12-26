import * as THREE from 'three/webgpu';
import { Fn, If, Loop, varying, vec2, vec3, vec4, float, uniform, positionGeometry, positionWorld, cameraPosition, cameraWorldMatrix, texture, texture3D, screenCoordinate, interleavedGradientNoise, frameId, sin, cos, smoothstep, mix, max, min, dot, cross, length, normalize, exp, pow, sqrt, select } from 'three/tsl';
import { fxMaterial, instanced, iattr, fxMesh, sceneViewZ, fxTime, fxWind } from './common.js';
import { goboAtlas } from '../../engine/common.js';
import { noise3D } from '../noise.js';
/**
 * Volumetric light beams. Each beam is a cone hull; the fragment intersects the exact cone analytically, clips it against scene depth and
 * integrates haze density × gobo × radial profile along the ray, so beams have cores, streaks and drifting smoke, and stop on the band.
 */
const GOBOS = 8;
export function createBeams({ max: count = 48, steps = 7, depth = true, temporal = true } = {}) {
  const SEG = 14, pos = [], idx = []; // unit hull: ring at z=0, ring at z=1, caps
  for (let z = 0; z < 2; z++) for (let i = 0; i < SEG; i++) pos.push(Math.cos(i / SEG * 2 * Math.PI), Math.sin(i / SEG * 2 * Math.PI), z);
  pos.push(0, 0, 0, 0, 0, 1); const c0 = SEG * 2, c1 = c0 + 1;
  for (let i = 0; i < SEG; i++) { const j = (i + 1) % SEG; idx.push(i, j, i + SEG, j, j + SEG, i + SEG, c0, j, i, c1, i + SEG, j + SEG); }
  const base = new THREE.BufferGeometry(); base.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); base.setIndex(idx);
  const atlas = goboAtlas(), inst = instanced(base, count, { bA: 4, bB: 4, bC: 4, bD: 4 }), a = inst.arr;
  const haze = uniform(1), mat = fxMaterial('beams', { side: depth ? THREE.BackSide : THREE.FrontSide, depthTest: !depth });
  const A = iattr('bA', 'vec4'), B = iattr('bB', 'vec4'), C = iattr('bC', 'vec4'), D = iattr('bD', 'vec4'); // pos,len | dir,tan | rgb,gobo | r0,soft,goboRot,density
  const X = Fn(() => normalize(cross(B.xyz, select(B.y.abs().lessThan(.95), vec3(0, 1, 0), vec3(1, 0, 0)))))(), vX = varying(X), vY = varying(cross(B.xyz, X)), vA = varying(A), vB = varying(B), vC = varying(C), vD = varying(D);
  mat.positionNode = Fn(() => { const g = positionGeometry, h = g.z.mul(A.w), r = D.x.add(B.w.mul(h)).mul(1.03).add(.01), x = X.toVar(), y = cross(B.xyz, x); const dead = dot(C.rgb, vec3(1)).lessThan(.0015); return select(dead, vec3(0, -999, 0), A.xyz.add(B.xyz.mul(h)).add(x.mul(g.x.mul(r))).add(y.mul(g.y.mul(r)))); })();
  mat.colorNode = Fn(() => {
    const O = cameraPosition, rd = normalize(positionWorld.sub(O)).toVar(), tHull = length(positionWorld.sub(O)), Dir = vB.xyz, tan = vB.w, h0 = vD.x.div(tan).toVar(), H1 = h0.add(vA.w), ap = vA.xyz.sub(Dir.mul(h0)).toVar();
    const co = O.sub(ap).toVar(), dv = dot(rd, Dir).toVar(), cv = dot(co, Dir).toVar(), k = float(1).div(tan.mul(tan).add(1));
    const qa = dv.mul(dv).sub(k).toVar(), qb = dv.mul(cv).sub(dot(rd, co).mul(k)), qc = cv.mul(cv).sub(dot(co, co).mul(k)), sq = sqrt(max(0, qb.mul(qb).sub(qa.mul(qc)))); const qi = float(1).div(select(qa.abs().lessThan(1e-5), float(1e-5), qa));
    const r1 = qb.negate().sub(sq).mul(qi), r2 = qb.negate().add(sq).mul(qi), lo = min(r1, r2), hi = max(r1, r2);
    const dvS = select(dv.abs().lessThan(1e-4), float(1e-4), dv), s1 = h0.sub(cv).div(dvS), s2 = H1.sub(cv).div(dvS);
    const tp = select(cv.add(lo.mul(dv)).greaterThan(0), lo, hi); // positive-lobe root when the ray lies inside the cone's angle
    const cIn = select(qa.lessThan(0), lo, select(dv.greaterThan(0), tp, float(-1e5))), cOut = select(qa.lessThan(0), hi, select(dv.greaterThan(0), float(1e5), tp));
    const t0 = max(max(0.02, min(s1, s2)), cIn).toVar(), t1 = min(max(s1, s2), cOut).toVar();
    if (depth) { t1.assign(min(t1, tHull.add(.2))); const f = cameraWorldMatrix.element(2).xyz.negate(); t1.assign(min(t1, sceneViewZ().negate().div(max(.05, dot(rd, f))))); }
    const sum = float(0).toVar(), dt = t1.sub(t0).div(steps).toVar();
    If(dt.greaterThan(0), () => {
      const jit = interleavedGradientNoise(temporal ? screenCoordinate.xy.add(float(frameId.mod(64)).mul(5.588238)) : screenCoordinate.xy), cr = cos(vD.z), sr = sin(vD.z), gob = texture(atlas);
      Loop(steps, ({ i }) => {
        const p = O.add(rd.mul(t0.add(dt.mul(float(i).add(jit))))).toVar(), rel = p.sub(ap), h = max(dot(rel, Dir), .001).toVar(), R = h.mul(tan).toVar(), u = dot(rel, vX).div(R).toVar(), v = dot(rel, vY).div(R).toVar(), rr = sqrt(u.mul(u).add(v.mul(v))).toVar();
        const rad = smoothstep(1, float(1).sub(vD.y), rr).mul(exp(rr.mul(rr).mul(-3)).mul(1.4).add(.55));
        const g = gob.sample(vec2(vC.w.add(u.mul(cr).sub(v.mul(sr)).mul(.48).add(.5)).div(GOBOS), v.mul(cr).add(u.mul(sr)).mul(.48).add(.5))).level(0).r;
        const n = texture3D(noise3D(), p.mul(vec3(.16, .2, .16)).sub(fxWind.mul(fxTime)), 0).r.mul(.7).add(texture3D(noise3D(), p.mul(.55).sub(fxWind.mul(fxTime).mul(2.3)), 0).r.mul(.45));
        sum.addAssign(rad.mul(mix(.1, 1.55, g)).mul(n.mul(n).mul(1.9).add(.22)).mul(pow(vD.x.add(.03).div(R.add(.03)), 1.28)).mul(exp(h.sub(h0).mul(-.022))));
      });
    });
    const ph = max(0, dot(rd, Dir).negate()), phase = ph.pow(5).mul(1.9).add(ph.mul(ph).mul(.5)).add(.5);
    return vec4(vC.rgb.mul(sum.mul(max(dt, 0)).mul(phase).mul(vD.w).mul(haze)).min(40), 1);
  })();
  const mesh = fxMesh(inst.geometry, mat, 20);
  return {
    mesh, count, haze,
    /** Write beam i. color is linear RGB already multiplied by output; tan = half-angle tangent. */
    set(i, x, y, z, dx, dy, dz, len, tan, r, g, b, gobo, r0, soft, rot, dens) { const o = i * 4; a.bA[o] = x; a.bA[o + 1] = y; a.bA[o + 2] = z; a.bA[o + 3] = len; a.bB[o] = dx; a.bB[o + 1] = dy; a.bB[o + 2] = dz; a.bB[o + 3] = tan; a.bC[o] = r; a.bC[o + 1] = g; a.bC[o + 2] = b; a.bC[o + 3] = gobo; a.bD[o] = r0; a.bD[o + 1] = soft; a.bD[o + 2] = rot; a.bD[o + 3] = dens; },
    commit: inst.touch, dispose() { inst.geometry.dispose(); mat.dispose(); atlas.dispose(); }
  };
}
/** Static daylight/moonlight shafts through openings: soft-edged oriented boxes with the same haze field. list: [{p:[x,y,z] centre of opening, w, h, dir:[..], len, spread}] */
export function createShafts(list, { color = 0xffffff, steps = 6, temporal = true } = {}) {
  const base = new THREE.BoxGeometry(1, 1, 1); base.translate(0, 0, .5); const inst = instanced(base, list.length, { sP: 4, sD: 4, sX: 4, sY: 4 }, THREE.StaticDrawUsage), a = inst.arr, X = new THREE.Vector3(), Y = new THREE.Vector3(), D = new THREE.Vector3();
  list.forEach((s, i) => { D.set(...s.dir).normalize(); X.set(...(s.ax || [0, 0, 1])).normalize(); Y.set(...(s.ay || [0, 1, 0])).normalize(); X.addScaledVector(D, -X.dot(D)); Y.addScaledVector(D, -Y.dot(D)); const o = i * 4; a.sP.set([...s.p, s.len], o); a.sD.set([D.x, D.y, D.z, s.k ?? 1], o); a.sX.set([X.x, X.y, X.z, s.w / 2], o); a.sY.set([Y.x, Y.y, Y.z, s.h / 2], o); }); inst.touch();
  const P = iattr('sP', 'vec4'), Q = iattr('sD', 'vec4'), Xn = iattr('sX', 'vec4'), Yn = iattr('sY', 'vec4'), vP = varying(P), vQ = varying(Q), vX = varying(Xn), vY = varying(Yn);
  const col = uniform(new THREE.Color(color)), level = uniform(1), mat = fxMaterial('shafts', { side: THREE.BackSide, depthTest: false }), grow = .035;
  mat.positionNode = Fn(() => { const g = positionGeometry, z = g.z.mul(P.w), k = z.mul(grow).add(1.15); return P.xyz.add(Q.xyz.mul(z)).add(Xn.xyz.mul(g.x.mul(2).mul(Xn.w).mul(k))).add(Yn.xyz.mul(g.y.mul(2).mul(Yn.w).mul(k))); })();
  mat.colorNode = Fn(() => {
    const O = cameraPosition, rd = normalize(positionWorld.sub(O)).toVar(), rel = O.sub(vP.xyz).toVar(), f = cameraWorldMatrix.element(2).xyz.negate();
    // work in the skewed shaft frame: z along the light, x/y across the opening
    const nz = normalize(cross(vX.xyz, vY.xyz)).toVar(), s = select(dot(nz, vQ.xyz).lessThan(0), float(-1), float(1)), N = nz.mul(s), il = float(1).div(max(.05, dot(N, vQ.xyz)));
    const toZ = (v) => dot(v, N).mul(il); const oz = toZ(rel).toVar(), dz = toZ(rd).toVar(), op = rel.sub(vQ.xyz.mul(oz)).toVar(), dp = rd.sub(vQ.xyz.mul(dz)).toVar();
    const slab = (o, d, h) => { const i = float(1).div(select(d.abs().lessThan(1e-5), float(1e-5), d)), p = h.negate().sub(o).mul(i), q = h.sub(o).mul(i); return [min(p, q), max(p, q)]; };
    const kx = vX.w.mul(1.5), ky = vY.w.mul(1.5), lx = dot(vX.xyz, vX.xyz), ly = dot(vY.xyz, vY.xyz), xy = dot(vX.xyz, vY.xyz), det = float(1).div(max(1e-4, lx.mul(ly).sub(xy.mul(xy))));
    const cx = (v) => { const p = dot(v, vX.xyz), q = dot(v, vY.xyz); return p.mul(ly).sub(q.mul(xy)).mul(det); }, cy = (v) => { const p = dot(v, vX.xyz), q = dot(v, vY.xyz); return q.mul(lx).sub(p.mul(xy)).mul(det); };
    const ox = cx(op).toVar(), dx = cx(dp).toVar(), oy = cy(op).toVar(), dy = cy(dp).toVar();
    const [a0, a1] = slab(ox, dx, kx), [b0, b1] = slab(oy, dy, ky), z0 = min(oz.negate().div(dz), vP.w.sub(oz).div(dz)), z1 = max(oz.negate().div(dz), vP.w.sub(oz).div(dz));
    const t0 = max(max(a0, b0), max(z0, .02)).toVar(), t1 = min(min(a1, b1), min(z1, sceneViewZ().negate().div(max(.05, dot(rd, f))))).toVar(), dt = t1.sub(t0).div(steps).toVar(), sum = float(0).toVar();
    If(dt.greaterThan(0), () => { const jit = interleavedGradientNoise(temporal ? screenCoordinate.xy.add(float(frameId.mod(64)).mul(5.588238)) : screenCoordinate.xy);
      Loop(steps, ({ i }) => { const t = t0.add(dt.mul(float(i).add(jit))), z = oz.add(dz.mul(t)), e = z.mul(grow).add(1), so = z.mul(.05).add(.12), x = ox.add(dx.mul(t)).div(vX.w.mul(e)).abs(), y = oy.add(dy.mul(t)).div(vY.w.mul(e)).abs(), p = O.add(rd.mul(t)); const n = texture3D(noise3D(), p.mul(.17).sub(fxWind.mul(fxTime).mul(.7)), 0).r; const mull = smoothstep(.02, .1, x.mul(1.5).fract().sub(.5).abs()).mul(.5).add(.5); sum.addAssign(smoothstep(float(1).add(so), float(1).sub(so), x).mul(smoothstep(float(1).add(so), float(1).sub(so), y)).mul(mix(mull, float(1), z.mul(.16).min(1))).mul(n.mul(n).mul(1.6).add(.25)).mul(exp(z.mul(-.05))).mul(smoothstep(0, .4, z))); }); });
    const ph = max(0, dot(rd, vQ.xyz).negate()); return vec4(col.mul(sum.mul(max(dt, 0)).mul(level).mul(vQ.w).mul(ph.pow(4).mul(2.2).add(.6)).mul(.06)), 1);
  })();
  const mesh = fxMesh(inst.geometry, mat, 15); return { mesh, color: col, level, dispose() { inst.geometry.dispose(); mat.dispose(); } };
}
