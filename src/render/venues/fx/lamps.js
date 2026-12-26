import * as THREE from 'three/webgpu';
import { Fn, varying, vec2, vec3, vec4, float, uniform, positionGeometry, positionWorld, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, cameraWorldMatrix, smoothstep, mix, max, min, dot, cross, length, normalize, exp, pow, select, atan, sin, abs, step, texture3D } from 'three/tsl';
import { fxMaterial, instanced, iattr, fxMesh, sceneViewZ, fxTime } from './common.js';
import { noise3D } from '../noise.js';
const quad = () => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; };
/**
 * Everything on the rig that is a light source you can look into: lenses, blinder bowls, strobe tubes, LED battens and pixels, plus the
 * lens-flare halo each one throws when it points at the camera. One draw for the faces, one for the halos.
 */
export function createLamps({ max: count = 256, halos = 96 } = {}) {
  const f = instanced(quad(), count, { lP: 4, lX: 4, lY: 4, lC: 4 }), a = f.arr; // pos,shape(0 round lens,1 flat cell,2 bowl) | x half axis,narrowness | y half axis,idle level | rgb,-
  const mat = new THREE.MeshBasicNodeMaterial(); mat.name = 'venue.fx.lamps'; mat.side = THREE.FrontSide; mat.fog = false;
  const P = iattr('lP', 'vec4'), X = iattr('lX', 'vec4'), Y = iattr('lY', 'vec4'), C = iattr('lC', 'vec4'), vP = varying(P), vX = varying(X), vY = varying(Y), vC = varying(C), q = varying(positionGeometry.xy);
  mat.positionNode = P.xyz.add(X.xyz.mul(positionGeometry.x)).add(Y.xyz.mul(positionGeometry.y));
  mat.colorNode = Fn(() => {
    const n = normalize(cross(vX.xyz, vY.xyz)), toCam = normalize(cameraPosition.sub(positionWorld)), face = max(0, dot(n, toCam)), r = length(q), ang = atan(q.y, q.x), shape = vP.w;
    const hot = pow(face, vX.w).toVar(), rings = sin(r.mul(38)).mul(.5).add(.5).mul(.35).add(.75);
    const lens = smoothstep(1, .92, r).mul(exp(r.mul(r).mul(-1.6)).mul(hot.mul(26)).add(hot.mul(2.5)).add(.12).mul(rings));
    const cell = smoothstep(1, .8, max(abs(q.x), abs(q.y))).mul(hot.mul(3.2).add(.5)).mul(exp(q.y.mul(q.y).mul(-.8)));
    // a lamp you can look into burns out to white in the middle and keeps its colour towards the rim
    const peak = max(vC.r, max(vC.g, vC.b)), burnt = mix(vC.rgb, vec3(peak), exp(r.mul(r).mul(-7)).mul(hot).mul(.75));
    const facets = sin(ang.mul(24)).mul(sin(r.mul(26))).mul(.22).add(.85), bowl = smoothstep(1, .95, r).mul(exp(r.mul(-7)).mul(30).add(1.1).mul(hot.mul(.9).add(.1))).mul(facets);
    const idle = vec3(.012, .013, .016).mul(rings).mul(vY.w); const glass = idle.add(pow(max(0, dot(n, normalize(toCam.add(vec3(.2, .8, .3))))), 60).mul(.05));
    return vec4(select(shape.lessThan(.5), burnt, vC.rgb).mul(select(shape.lessThan(.5), lens, select(shape.lessThan(1.5), cell, bowl))).add(glass).min(60), 1);
  })();
  const discard = Fn(() => select(vP.w.lessThan(.5).or(vP.w.greaterThan(1.5)), length(q).lessThan(1), float(1).greaterThan(0)))(); mat.maskNode = discard;
  const faces = new THREE.Mesh(f.geometry, mat); faces.name = 'fx.lamps'; faces.frustumCulled = false; faces.castShadow = false; faces.matrixAutoUpdate = false; faces.userData.fx = true;

  const h = instanced(quad(), halos, { hP: 4, hC: 4, hD: 4 }), b = h.arr, hm = fxMaterial('halos', { depthTest: false }), scale = uniform(1); // pos,size | rgb,narrowness | dir,spikes
  const HP = iattr('hP', 'vec4'), HC = iattr('hC', 'vec4'), HD = iattr('hD', 'vec4');
  const aim = Fn(() => { const t = normalize(cameraPosition.sub(HP.xyz)); return pow(max(0, dot(t, HD.xyz)), HC.w); })();
  hm.positionNode = Fn(() => { const k = aim.mul(max(HC.r, max(HC.g, HC.b))), s = HP.w.mul(k.min(6).mul(.25).add(.5)).mul(scale), dead = k.lessThan(.004); const p = HP.xyz.add(normalize(cameraPosition.sub(HP.xyz)).mul(.12)); return select(dead, vec3(0, -999, 0), p.add(cameraWorldMatrix.element(0).xyz.mul(positionGeometry.x.mul(s))).add(cameraWorldMatrix.element(1).xyz.mul(positionGeometry.y.mul(s)))); })();
  const clip = cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(HP.xyz, 1)), vUV = varying(clip.xy.div(clip.w).mul(vec2(.5, -.5)).add(.5)), vZ = varying(cameraViewMatrix.mul(vec4(HP.xyz, 1)).z), vK = varying(aim), vHC = varying(HC), vS = varying(HD.w);
  hm.colorNode = Fn(() => {
    const r = length(q), an = atan(q.y, q.x), core = exp(r.mul(r).mul(-26)).mul(1.1), glow = pow(max(0, float(1).sub(r)), 3).mul(.16), spikes = pow(abs(sin(an.mul(3).add(.5))), 60).mul(pow(max(0, float(1).sub(r)), 2.5)).mul(vS).mul(.5), streak = exp(abs(q.y).mul(-90)).mul(pow(max(0, float(1).sub(abs(q.x))), 2)).mul(.3).mul(vS);
    let vis = float(0); for (const [x, y] of [[0, 0], [.004, .003], [-.004, .003], [.003, -.005], [-.003, -.005]]) vis = vis.add(step(sceneViewZ(vUV.add(vec2(x, y))), vZ.add(.35)));
    const peak = max(vHC.r, max(vHC.g, vHC.b)); return vec4(mix(vHC.rgb, vec3(peak), exp(r.mul(r).mul(-70)).mul(.6)).mul(core.add(glow).add(spikes).add(streak)).mul(vK).mul(vis.mul(.2)).min(30), 1);
  })();
  const halo = fxMesh(h.geometry, hm, 30);
  return {
    faces, halo, count, halos, haloScale: scale,
    setFace(i, p, xa, ya, shape, narrow, idle = 1) { const o = i * 4; a.lP.set([p.x, p.y, p.z, shape], o); a.lX.set([xa.x, xa.y, xa.z, narrow], o); a.lY.set([ya.x, ya.y, ya.z, idle], o); },
    color(i, r, g, bl) { const o = i * 4; a.lC[o] = r; a.lC[o + 1] = g; a.lC[o + 2] = bl; },
    setHalo(i, x, y, z, size, dx, dy, dz, r, g, bl, narrow, spikes) { const o = i * 4; b.hP[o] = x; b.hP[o + 1] = y; b.hP[o + 2] = z; b.hP[o + 3] = size; b.hC[o] = r; b.hC[o + 1] = g; b.hC[o + 2] = bl; b.hC[o + 3] = narrow; b.hD[o] = dx; b.hD[o + 1] = dy; b.hD[o + 2] = dz; b.hD[o + 3] = spikes; },
    commit() { f.touch(); h.touch(); }, dispose() { f.geometry.dispose(); h.geometry.dispose(); mat.dispose(); hm.dispose(); }
  };
}
const hazeAt = (p) => { const n = texture3D(noise3D(), p.mul(.7).sub(vec3(.2, .05, .1).mul(fxTime)), 0).r; return n.mul(n).mul(2.4).add(.3); };
/** Laser fans: each beam is a camera-facing ribbon with a hot core that shimmers through the haze. */
export function createLasers({ max: count = 48 } = {}) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  const i = instanced(g, count, { zP: 4, zD: 4, zC: 4 }), a = i.arr, m = fxMaterial('lasers', { depthTest: true }), P = iattr('zP', 'vec4'), D = iattr('zD', 'vec4'), C = iattr('zC', 'vec4'), v = varying(positionGeometry.y), l = varying(positionGeometry.x), vC = varying(C);
  m.positionNode = Fn(() => { const p = P.xyz.add(D.xyz.mul(positionGeometry.x.mul(P.w))), s = normalize(cross(D.xyz, cameraPosition.sub(p))), w = max(.006, length(cameraPosition.sub(p)).mul(.0011)); return select(dot(C.rgb, vec3(1)).lessThan(.001), vec3(0, -999, 0), p.add(s.mul(positionGeometry.y.mul(w).mul(D.w)))); })();
  m.colorNode = Fn(() => { const sh = hazeAt(positionWorld); return vec4(vC.rgb.mul(exp(v.mul(v).mul(-7))).mul(sh).mul(exp(l.mul(-1.1))), 1); })();
  const mesh = fxMesh(i.geometry, m, 22);
  return { mesh, count, set(k, x, y, z, dx, dy, dz, len, r, gr, b, w = 1) { const o = k * 4; a.zP[o] = x; a.zP[o + 1] = y; a.zP[o + 2] = z; a.zP[o + 3] = len; a.zD[o] = dx; a.zD[o + 1] = dy; a.zD[o + 2] = dz; a.zD[o + 3] = w; a.zC[o] = r; a.zC[o + 1] = gr; a.zC[o + 2] = b; }, commit: i.touch, dispose() { i.geometry.dispose(); m.dispose(); } };
}
