import * as THREE from 'three/webgpu';
import { Fn, varying, vec2, vec3, vec4, float, uniform, uniformArray, positionGeometry, cameraPosition, cameraWorldMatrix, texture, texture3D, smoothstep, mix, max, min, cross, length, normalize, exp, pow, sqrt, select, sin, cos, floor, positionView, int } from 'three/tsl';
import { fxMaterial, instanced, iattr, fxMesh, sceneViewZ, fxTime, fxWind } from './common.js';
import { noise2D, noise3D } from '../noise.js';
import { rng } from '../../../core/rng.js';
const plane = (y0 = -1) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, y0, 0, 1, y0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; };
const camX = () => cameraWorldMatrix.element(0).xyz, camY = () => cameraWorldMatrix.element(1).xyz;
const soft = (d) => positionView.z.sub(sceneViewZ()).div(d).clamp(0, 1);
const GONE = vec3(0, -999, 0);
/** Black-body-ish ramp for t 0..1 (deep red, orange, yellow-white). */
export const fireRamp = (t) => vec3(1, .3, .045).mul(t.mul(2.2)).add(vec3(.6, .72, .3).mul(pow(t.max(0), 2.4).mul(2.4))).add(vec3(0, .1, .5).mul(pow(t.max(0), 6)));

/** Candle and brazier flames. list: [{p:[x,y,z], h, w, k, big}]; k = HDR level. Vertex-animated billboards, no CPU work. */
export function createFlames(list) {
  const r = rng(5), i = instanced(plane(0), Math.max(1, list.length), { fP: 4, fQ: 4 }, THREE.StaticDrawUsage);
  list.forEach((f, n) => { i.arr.fP.set([...f.p, f.h], n * 4); i.arr.fQ.set([f.w ?? f.h * .32, f.k ?? 6, r() * 60, f.big ? 1 : 0], n * 4); }); i.touch();
  const P = iattr('fP', 'vec4'), Q = iattr('fQ', 'vec4'), m = fxMaterial('flames'), level = uniform(1), gust = uniform(0), uvv = varying(positionGeometry.xy), vQ = varying(Q);
  m.positionNode = Fn(() => {
    const t = fxTime.mul(mix(3.1, 5.5, Q.w)).add(Q.z), y = positionGeometry.y, fl = sin(t.mul(2.3)).mul(.5).add(sin(t.mul(3.7).add(1.3)).mul(.3)).add(sin(t.mul(7.9)).mul(.2)), hgt = P.w.mul(fl.mul(.13).add(1)).mul(level.max(.001));
    const lean = vec3(sin(t.mul(.9)).mul(.16), 0, cos(t.mul(.73)).mul(.12)).add(fxWind.mul(vec3(1, 0, 1)).mul(gust)).mul(y.mul(y)).mul(P.w), side = normalize(vec3(camX().x, 0, camX().z));
    return P.xyz.add(side.mul(positionGeometry.x.mul(Q.x))).add(vec3(0, y.mul(hgt), 0)).add(lean);
  })();
  m.colorNode = Fn(() => {
    const x = uvv.x, y = uvv.y, t = fxTime.mul(mix(.9, 1.7, vQ.w)).add(vQ.z), n = texture(noise2D(), vec2(x.mul(.12).add(vQ.z.mul(.13)), y.mul(.16).sub(t.mul(.42)))).r.sub(.5), n2 = texture(noise2D(), vec2(x.mul(.33).add(vQ.z), y.mul(.4).sub(t.mul(.9)))).g.sub(.5);
    const wob = n.mul(mix(.12, 1.5, vQ.w)).add(n2.mul(mix(.03, .7, vQ.w))).mul(y), prof = sqrt(max(0, y.mul(1.02).add(.03))).mul(pow(max(0, float(1).sub(y)), .85)).mul(1.42), d = float(1).sub(x.add(wob).abs().div(max(prof, .02))).toVar();
    const body = smoothstep(0, .75, d).mul(smoothstep(1, .55, y.sub(n2.mul(.5).mul(vQ.w)))), base = smoothstep(0, .12, y), candle = body.mul(mix(.35, 1, smoothstep(.05, .35, y))).toVar(), wick = exp(length(vec2(x.mul(1.6), y.sub(.06).mul(3))).mul(-6)).mul(.25);
    const c = mix(vec3(1, .5, .14).mul(candle).add(vec3(1, .8, .5).mul(pow(candle, 3))).add(vec3(.1, .25, 1).mul(wick)), fireRamp(candle.mul(base.mul(.35).add(.65))), vQ.w);
    return vec4(c.mul(vQ.y).mul(smoothstep(0, .3, level)), 1);
  })();
  const mesh = fxMesh(i.geometry, m, 12); return { mesh, level, gust, dispose() { i.geometry.dispose(); m.dispose(); } };
}

/**
 * Burst emitters evaluated in closed form on the GPU. Each emitter owns a slice of particles; firing just writes a start time and strength.
 * spark = ballistic streaks, fountain = cold-spark gerb, co2 = cryo plume, flame = propane column, smoke = lingering puff.
 */
const TUNE = {
  spark: { n: 220, life: 1.5, speed: 9, spread: .5, g: 9.8, drag: .7, size: .012, dur: .25, add: true, streak: true }, fountain: { n: 300, life: 1.1, speed: 8.5, spread: .13, g: 7, drag: .9, size: .011, dur: 3, add: true, streak: true },
  co2: { n: 46, life: 1.5, speed: 17, spread: .07, g: -.6, drag: 3.2, size: .8, dur: .9 }, flame: { n: 40, life: .62, speed: 13, spread: .05, g: -4, drag: 2.2, size: .8, dur: .55, add: true }, smoke: { n: 14, life: 6, speed: 2.2, spread: .5, g: -.35, drag: 1.4, size: 1.5, dur: 1 }
};
export function createBursts(kind, emitters, { color, scale = 1, hdr = 1 } = {}) {
  const T = TUNE[kind], N = Math.max(8, Math.round(T.n * scale)), E = Math.max(1, emitters.length), r = rng(31 + kind.length), streak = !!T.streak;
  const st = Array.from({ length: E }, () => new THREE.Vector4(-1e3, 0, T.dur, 1)), fire = uniformArray(st, 'vec4'); // start, strength, duration, height scale
  const i = instanced(plane(streak ? 0 : -1), N * E, { eP: 4, eV: 4, eR: 4 }, THREE.StaticDrawUsage), d = new THREE.Vector3(), up = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
  emitters.forEach((e, k) => {
    up.set(...(e.dir || [0, 1, 0])).normalize(); a.set(1, 0, 0); if (Math.abs(up.x) > .9) a.set(0, 0, 1); b.crossVectors(up, a).normalize(); a.crossVectors(b, up);
    for (let n = 0; n < N; n++) { const o = (k * N + n) * 4, t = r() * 6.283, s = Math.sqrt(r()) * T.spread * (e.spread ?? 1); d.copy(up).addScaledVector(a, Math.cos(t) * s).addScaledVector(b, Math.sin(t) * s).normalize(); i.arr.eP.set([...e.p, k], o); i.arr.eV.set([d.x, d.y, d.z, T.speed * (e.speed ?? 1) * r.range(.55, 1.1)], o); i.arr.eR.set([r(), r(), r(), n / N], o); }
  }); i.touch();
  const m = fxMaterial(kind, { blending: T.add ? THREE.AdditiveBlending : THREE.NormalBlending }), P = iattr('eP', 'vec4'), V = iattr('eV', 'vec4'), R = iattr('eR', 'vec4'), tint = uniform(new THREE.Color(color ?? (streak ? 0xffa040 : 0xffffff))), light = uniform(new THREE.Color(1, 1, 1)), q = varying(positionGeometry.xy), vR = varying(R);
  const S = fire.element(int(P.w)), age = fxTime.sub(S.x.add(R.w.mul(S.z))), k = age.div(float(T.life).mul(R.x.mul(.6).add(.55)));
  const posAt = (t) => { const e = float(1).sub(exp(t.mul(-T.drag))).div(T.drag); return P.xyz.add(V.xyz.mul(V.w.mul(S.w)).mul(e)).add(vec3(0, t.mul(t).mul(-.5 * T.g), 0)).add(fxWind.mul(t.mul(streak ? .2 : 1))); };
  const kv = varying(k), sv = varying(S.y), alive = k.greaterThan(0).and(k.lessThan(1)).and(S.y.greaterThan(.001));
  m.positionNode = Fn(() => {
    const p = posAt(age.max(0)).toVar(); let o;
    if (streak) { const ax = p.sub(posAt(age.sub(.035).max(0))).toVar(), dir = normalize(ax.add(vec3(0, 1e-4, 0))), side = normalize(cross(dir, cameraPosition.sub(p))), w = max(T.size, length(cameraPosition.sub(p)).mul(.0011)); p.y.assign(max(p.y, .015)); o = p.sub(ax.mul(float(1).sub(positionGeometry.y)).mul(1.4)).add(side.mul(positionGeometry.x.mul(w))); }
    else { const s = float(T.size).mul(R.y.mul(.6).add(.7)).mul(kind === 'flame' ? sin(k.clamp(0, 1).mul(2.6).add(.35)) : sqrt(k.max(0)).mul(1.6).add(.16)).mul(S.w), an = R.z.mul(6.283).add(age.mul(R.x.sub(.5).mul(1.6))), c = cos(an), sn = sin(an), x = positionGeometry.x.mul(c).sub(positionGeometry.y.mul(sn)), y = positionGeometry.x.mul(sn).add(positionGeometry.y.mul(c)); o = p.add(camX().mul(x.mul(s))).add(camY().mul(y.mul(s))); }
    return select(alive, o, GONE);
  })();
  if (streak) m.colorNode = Fn(() => vec4(mix(vec3(1.3, 1.05, .75), tint, smoothstep(0, .5, kv)).mul(exp(q.x.mul(q.x).mul(-4))).mul(pow(max(0, float(1).sub(kv)), 1.2)).mul(14 * hdr).mul(sv), 1))();
  else {
    const n = texture3D(noise3D(), vec3(q.mul(.33).add(vR.xy.mul(7)), fxTime.mul(.25).add(vR.z.mul(5))), 0).r, n2 = texture3D(noise3D(), vec3(q.mul(.9).add(vR.yz.mul(9)), fxTime.mul(.5)), 0).r, disc = smoothstep(1, .15, length(q).add(n.sub(.5).mul(1.1)));
    if (kind === 'flame') m.colorNode = Fn(() => { const t = disc.mul(float(1).sub(kv.mul(.75))).mul(n2.mul(.9).add(.45)).toVar(); return vec4(fireRamp(t.mul(.8)).mul(1.25 * hdr).mul(sv).mul(soft(.4)).mul(smoothstep(0, .06, kv)).mul(smoothstep(.02, .25, t)), 1); })();
    else { const lit = n2.sub(.5).mul(.7).add(.75).add(q.y.mul(.18)); m.colorNode = tint.mul(light).mul(lit); m.opacityNode = disc.mul(n2.add(.35)).mul(pow(max(0, float(1).sub(kv)), kind === 'co2' ? 1.5 : 1.2)).mul(smoothstep(0, .05, kv)).mul(kind === 'co2' ? .62 : .3).mul(sv).mul(soft(.6)).clamp(0, 1); }
  }
  const mesh = fxMesh(i.geometry, m, T.add ? 24 : 18); mesh.visible = false; let until = 0; // engine.compile() warms hidden meshes too
  return {
    mesh, tint, light, emitters,
    /** which: -1 all, index or array. strength 0..1+, dur seconds the emitter stays open, height scales speed and size. */
    fire(which = -1, strength = 1, dur = T.dur, height = 1) { until = Math.max(until, fxTime.value + dur + T.life * 1.15); mesh.visible = true; for (let e = 0; e < E; e++) if (which === -1 || which === e || (Array.isArray(which) && which.includes(e))) st[e].set(fxTime.value, strength, dur, height); },
    /** Call once per update: takes the emitter out of the frame when its last particle has died. */
    rest() { if (mesh.visible && fxTime.value > until) mesh.visible = false; },
    dispose() { i.geometry.dispose(); m.dispose(); }
  };
}

/** Confetti: cannon shot, then a long flutter down. It settles on `floor`. */
export function createConfetti({ count = 2600, cannons, floor: ground = 0, colors = [0xefe6d2, 0xff3019, 0xf4f0e6, 0xd9a441] }) {
  const glow = uniform(.1);
  const r = rng(99), i = instanced(plane(), count, { cP: 4, cV: 4, cR: 4 }, THREE.StaticDrawUsage), st = uniform(new THREE.Vector2(-1e3, 0)), pc = uniformArray(colors.map(c => new THREE.Color(c)), 'color'), d = new THREE.Vector3();
  for (let n = 0; n < count; n++) { const c = cannons[n % cannons.length], o = n * 4, s = c.spread ?? .35; d.set(...c.dir).normalize(); d.x += r.range(-s, s); d.y += r.range(-s * .6, s * .6); d.z += r.range(-s, s); d.normalize(); i.arr.cP.set([...c.p, r() * 1.1], o); i.arr.cV.set([d.x, d.y, d.z, (c.speed ?? 17) * r.range(.35, 1.1)], o); i.arr.cR.set([r() * 6.283, r.range(.7, 1.5), Math.floor(r() * colors.length), r()], o); } i.touch();
  const P = iattr('cP', 'vec4'), V = iattr('cV', 'vec4'), R = iattr('cR', 'vec4'), m = new THREE.MeshStandardNodeMaterial({ roughness: .5, metalness: 0, side: THREE.DoubleSide }); m.name = 'venue.fx.confetti';
  const age = fxTime.sub(st.x).sub(P.w.mul(.25)), a0 = age.max(0), drag = 2.6, e = float(1).sub(exp(a0.mul(-drag))).div(drag), fall = R.y.mul(.95), top = P.y.add(V.y.mul(V.w).mul(e)), y = max(top.sub(fall.mul(a0.mul(.92))), float(ground).add(.006).add(R.w.mul(.01))), down = y.lessThan(float(ground).add(.02));
  const sway = min(a0, top.sub(ground).div(fall).max(0)), ph = R.x.add(sway.mul(R.w.mul(3).add(2.2))), cx = P.x.add(V.x.mul(V.w).mul(e)).add(sin(ph).mul(.28)).add(fxWind.x.mul(sway)), cz = P.z.add(V.z.mul(V.w).mul(e)).add(cos(ph.mul(.8)).mul(.28)).add(fxWind.z.mul(sway));
  const a = select(down, R.x, ph.mul(1.7)), b = select(down, float(1.5708), ph.mul(2.3).add(R.x)), X = vec3(cos(a), 0, sin(a)), Y = vec3(sin(a).negate().mul(cos(b)), sin(b), cos(a).mul(cos(b))), flat = select(down, vec3(sin(a).negate(), 0, cos(a)), Y);
  m.positionNode = select(age.greaterThan(0).and(st.y.greaterThan(0)), vec3(cx, y, cz).add(X.mul(positionGeometry.x.mul(.021))).add(flat.mul(positionGeometry.y.mul(.034))), GONE); const paper = varying(pc.element(int(R.z))); m.colorNode = paper; m.emissiveNode = paper.mul(glow); m.emissive = new THREE.Color(0, 0, 0);
  const mesh = new THREE.Mesh(i.geometry, m); mesh.name = 'fx.confetti'; mesh.visible = false; mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = false; mesh.matrixAutoUpdate = false; mesh.userData.fx = true;
  return { mesh, glow, fire() { st.value.set(fxTime.value, 1); mesh.visible = true; }, clear() { st.value.set(-1e3, 0); mesh.visible = false; }, dispose() { i.geometry.dispose(); m.dispose(); } };
}

/** Slow floating dust / embers / ash inside a box that follows the camera, wrapped so it never runs out. */
export function createMotes({ count = 900, box = [14, 7, 14], size = .006, color = 0xffe0b0, rise = .02, glow = 1 } = {}) {
  const r = rng(12), i = instanced(plane(), count, { mP: 4 }, THREE.StaticDrawUsage); for (let n = 0; n < count; n++) i.arr.mP.set([r(), r(), r(), r()], n * 4); i.touch();
  const P = iattr('mP', 'vec4'), m = fxMaterial('motes'), level = uniform(1), tint = uniform(new THREE.Color(color)), B = vec3(...box), q = varying(positionGeometry.xy), t = fxTime, vK = varying(P.w);
  const wp = Fn(() => { const w = P.xyz.mul(B).add(fxWind.mul(t.mul(.6))).add(vec3(sin(t.mul(.31).add(P.w.mul(40))).mul(.3), t.mul(rise).mul(P.w.add(.5)), cos(t.mul(.27).add(P.w.mul(70))).mul(.3))), rel = w.sub(cameraPosition).div(B); return rel.sub(floor(rel)).sub(.5).mul(B).add(cameraPosition); })();
  const dist = varying(length(wp.sub(cameraPosition)));
  m.positionNode = Fn(() => { const p = wp.toVar(), s = max(float(size).mul(P.w.mul(.8).add(.5)), length(p.sub(cameraPosition)).mul(.0009)); return p.add(camX().mul(positionGeometry.x.mul(s))).add(camY().mul(positionGeometry.y.mul(s))); })();
  m.colorNode = Fn(() => vec4(tint.mul(exp(length(q).mul(-3.2))).mul(level).mul(sin(t.mul(vK.mul(2).add(.6)).add(vK.mul(90))).mul(.5).add(.5).mul(vK).add(.1)).mul(smoothstep(.25, 1.2, dist)).mul(smoothstep(7, 3, dist)).mul(glow), 1))();
  const mesh = fxMesh(i.geometry, m, 14); return { mesh, level, tint, dispose() { i.geometry.dispose(); m.dispose(); } };
}
