// Engine test stage: a small club with the things that break renderers. Everything is switchable from the URL so effects can be compared.
//   ?tier=ultra|high|medium|low  &webgl  &scene=club|sun|sweep  &n=40 (fixtures)  &t=3 (freeze time)  &cam=x,y,z,tx,ty,tz  &fov=  &scale=.75
//   &off=ao,gi,ssr,haze,bloom,taa,dof,shadows,overlay  &view=gi|ao|refl|normal|albedo|direct  &dof=1.8  &profile  &overlay
import * as THREE from 'three/webgpu';
import { createEngine, fixture, additive, kelvin, clearTierCache, TIERS } from '../src/render/engine/index.js';
import { ShowState } from '../src/core/show.js';
import { sky as skyColor, makeEnv } from './engine.env.js';
import { mx_noise_float, positionWorld, vec3, uv, float, uniform, sin, step, fract } from 'three/tsl';
const q = new URLSearchParams(location.search), H = window.H = { ready: false, errs: [], frames: 0, THREE };
addEventListener('error', e => H.errs.push(String(e.error?.stack || e.message))); addEventListener('unhandledrejection', e => H.errs.push(String(e.reason?.stack || e.reason)));
document.documentElement.style.cssText = document.body.style.cssText = 'margin:0;height:100%;background:#000;overflow:hidden'; const stage = document.createElement('div'); stage.style.cssText = 'position:absolute;inset:0'; document.body.append(stage);
if (q.has('fresh')) clearTierCache();
const T0 = performance.now(), num = (k, d) => q.has(k) ? +q.get(k) : d;

export function club(kind = 'club', N = 40) {
  const group = new THREE.Group(), lights = [], mat = (c, r, m = 0, o = {}) => new THREE.MeshStandardNodeMaterial({ color: c, roughness: r, metalness: m, ...o });
  const add = (g, m, x = 0, y = 0, z = 0, o = {}) => { const e = new THREE.Mesh(g, m); e.position.set(x, y, z); e.castShadow = o.cast ?? true; e.receiveShadow = true; if (o.ry) e.rotation.y = o.ry; if (o.rx) e.rotation.x = o.rx; group.add(e); return e; }, box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const n = mx_noise_float(positionWorld.mul(1.7)).mul(.5).add(.5), n2 = mx_noise_float(positionWorld.mul(9)).mul(.5).add(.5), floor = mat(0x17171b, .3); floor.roughnessNode = n.mul(.28).add(.09).add(n2.mul(.08)); floor.colorNode = vec3(.035, .035, .042).mul(n2.mul(.5).add(.75));
  const wood = mat(0x4a3322, .45); wood.colorNode = vec3(.17, .09, .045).mul(mx_noise_float(positionWorld.mul(vec3(1, 1, 22))).mul(.25).add(.9)).mul(step(.02, fract(positionWorld.z.mul(6))).mul(.7).add(.3));
  const brick = mat(0x7a4a38, .9); brick.colorNode = vec3(.32, .15, .1).mul(n2.mul(.6).add(.6)).mul(step(.06, fract(positionWorld.y.mul(5))).mul(.55).add(.45));
  const outdoor = kind === 'sun'; add(box(30, .2, 34), floor, 0, -.1, 8, { cast: false }); add(box(13, 1.2, 8), wood, 0, .6, -4);
  add(box(30, 10, .4), brick, 0, 5, -9.2); add(box(.4, 10, 34), mat(0x8a2020, .85), -15, 5, 8);
  if (outdoor) { for (let i = 0; i < 5; i++) add(box(.4, 10, 3), mat(0x999999, .8), 15, 5, -7 + i * 6.5); add(box(30, .3, 34), mat(0x333333, .9), 0, 10, 8); }
  else { add(box(.4, 10, 34), mat(0x1f3a8a, .85), 15, 5, 8); add(box(30, .3, 34), mat(0x222222, .9), 0, 10, 8); add(box(30, 10, .4), mat(0x333333, .9), 0, 5, 25); }
  // backline and stand-ins for a band
  const black = mat(0x0c0c0e, .55), chrome = mat(0xdddddd, .12, 1), skin = mat(0xb07a55, .5), gold = mat(0xffb84a, .25, 1);
  for (const x of [-4.6, -3.2, 3.2, 4.6]) { add(box(1.2, 1.2, .5), black, x, 1.8, -6.8); add(box(1.2, .5, .48), mat(0x222226, .4), x, 2.66, -6.8); }
  const movers = []; [[-3, -2.2, 0x883322], [0, -1.2, 0x225588], [3, -2.2, 0x338844]].forEach(([x, z, c]) => { const g = new THREE.Group(); g.position.set(x, 1.2, z); group.add(g); const cap = (r, l, m, px, py, pz, rz = 0) => { const e = new THREE.Mesh(new THREE.CapsuleGeometry(r, l, 6, 16), m); e.position.set(px, py, pz); e.rotation.z = rz; e.castShadow = e.receiveShadow = true; g.add(e); return e; }; cap(.2, .5, mat(c, .75), 0, 1.15, 0); cap(.085, .7, black, -.12, .45, 0, .06); cap(.085, .7, black, .12, .45, 0, -.06); cap(.115, .06, skin, 0, 1.68, 0); cap(.055, .5, skin, -.3, 1.15, .1, .5); cap(.055, .5, skin, .3, 1.15, .1, -.5); const b = new THREE.Mesh(box(.42, .32, .05), gold); b.position.set(.05, 1, .22); b.castShadow = true; g.add(b); const k = new THREE.Mesh(box(.8, .05, .03), black); k.position.set(-.5, 1.12, .23); k.rotation.z = -.2; k.castShadow = true; g.add(k); movers.push(g); });
  for (let i = 0; i < 5; i++) { const s = add(new THREE.SphereGeometry(.45, 48, 32), [chrome, gold, mat(0xffffff, .9), mat(0xaa2222, .18), mat(0x223366, .35, .6)][i], -5 + i * 2.5, .45, 2.4); s.name = 'ball' + i; }
  const cable = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[-3, 1.215, -1.6], [-2, 1.215, -.8], [-.8, 1.215, -1.4], [.6, 1.215, -.5], [2, 1.215, -1.3], [3.4, 1.215, -5]].map(p => new THREE.Vector3(...p))), 80, .012, 6); add(cable, black);
  // truss: thin geometry
  const bar = new THREE.CylinderGeometry(.025, .025, 1, 8), inst = new THREE.InstancedMesh(bar, mat(0x9a9aa2, .35, 1), 400), m4 = new THREE.Matrix4(), qt = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0); let k = 0;
  const strut = (a, b) => { const d = b.clone().sub(a), l = d.length(); inst.setMatrixAt(k++, m4.compose(a.clone().add(b).multiplyScalar(.5), qt.setFromUnitVectors(up, d.divideScalar(l)), new THREE.Vector3(1, l, 1))); };
  for (const z of [-6, -1, 5]) for (const [dy, dz] of [[0, 0], [.35, 0], [0, .35], [.35, .35]]) strut(new THREE.Vector3(-8, 7.6 + dy, z + dz), new THREE.Vector3(8, 7.6 + dy, z + dz));
  for (const z of [-6, -1, 5]) for (let i = 0; i < 40; i++) { const x = -8 + i * .4; strut(new THREE.Vector3(x, 7.6 + (i & 1) * .35, z), new THREE.Vector3(x + .4, 7.6 + ((i + 1) & 1) * .35, z)); strut(new THREE.Vector3(x, 7.6, z + (i & 1) * .35), new THREE.Vector3(x + .4, 7.6, z + ((i + 1) & 1) * .35)); }
  inst.count = k; inst.castShadow = inst.receiveShadow = true; group.add(inst);
  // crowd of capsules
  const heads = new THREE.InstancedMesh(new THREE.CapsuleGeometry(.2, .9, 4, 10), mat(0x33333a, .8), 260); for (let i = 0; i < 260; i++) { const a = (i * .618034) % 1, b = i / 260; heads.setMatrixAt(i, m4.makeTranslation(-9 + 18 * a, .65 + ((i * 7) % 5) * .03, 5.5 + b * 13)); } heads.castShadow = heads.receiveShadow = true; if (!q.has('nocrowd')) group.add(heads);
  // LED wall: animated emission that has to light the room
  const time = uniform(0), led = new THREE.MeshBasicNodeMaterial(), ledColor = new THREE.Color(); const px = uv().mul(vec3(64, 24, 1).xy).floor(); led.colorNode = vec3(sin(px.x.mul(.2).add(time.mul(2))).mul(.5).add(.5), sin(px.y.mul(.35).sub(time)).mul(.35).add(.35), float(.9)).mul(3).mul(step(.18, fract(uv().x.mul(64))).mul(step(.18, fract(uv().y.mul(24)))).mul(.8).add(.1)); const wall = add(new THREE.PlaneGeometry(9, 3.2), led, 0, 4.6, -8.9, { cast: false }); wall.userData.giEmissive = ledColor; if (outdoor || q.has('noled')) wall.visible = false;
  // glass and a thin transparent sheet
  const glass = add(new THREE.SphereGeometry(.35, 32, 24), new THREE.MeshPhysicalNodeMaterial({ color: 0xffffff, roughness: .05, transmission: 0, transparent: true, opacity: .25 }), 2.2, 1.6, .3); glass.castShadow = false;
  // fixtures
  const cols = [0xff2030, 0x2050ff, 0xff7a1a, 0x20ffb0, 0xb030ff, 0xffffff];
  for (let i = 0; i < N; i++) { const row = i % 3, x = -7.4 + 14.8 * ((Math.floor(i / 3) + .5) / Math.ceil(N / 3)), z = [-5.85, -.85, 5.15][row], hero = i < 6; const l = fixture({ candela: (hero ? 1500 : 700), color: cols[i % cols.length], angle: hero ? .2 : [.09, .14, .3][row], penumbra: .4, castShadow: hero || i % 4 === 0, hero: hero ? 4 : 1, gobo: i % 5 === 1 ? 2 : i % 7 === 2 ? 5 : 0, goboSpin: .4, position: [x, 7.5, z], beam: 1 }); l.userData.i = i; group.add(l, l.target); lights.push(l); const can = new THREE.Mesh(new THREE.SphereGeometry(.09, 12, 8), new THREE.MeshStandardNodeMaterial({ color: 0, emissive: l.color.clone(), emissiveIntensity: 40 })); can.position.copy(l.position); can.userData.noGI = true; group.add(can); }
  const key = fixture({ candela: 1300, kelvin: 3400, angle: .42, penumbra: .7, castShadow: true, hero: 6, position: [3, 7.6, 6.5], target: [0, 1.8, -2], beam: .25, radius: .16 }); group.add(key, key.target); lights.push(key);
  let sun = null; if (outdoor) { sun = new THREE.DirectionalLight(kelvin(4300), 9); sun.position.set(26, 15, 6); sun.target.position.set(0, 0, 4); sun.castShadow = true; group.add(sun, sun.target); for (const l of lights) l.intensity *= .12; group.add(new THREE.HemisphereLight(0x88aaff, 0x443322, .25)); }
  const v = { id: 'club', group, lights, giBounds: new THREE.Box3(new THREE.Vector3(-15.4, -.3, -9.6), new THREE.Vector3(15.4, 10.3, 25.3)), movers, wall, glass,
    update(show) { const t = show.time; time.value = t; ledColor.setRGB(.55 + .4 * Math.sin(t * .7), .45, .95).multiplyScalar(1.5); for (const l of lights) { const i = l.userData.i; if (i === undefined) continue; const s = i * 1.7; l.aim(l.position.x * .5 + Math.sin(t * .7 + s) * 5, 0, l.position.z + 3 + Math.cos(t * .53 + s * 1.3) * 5); if (kind === 'sweep') { const h = (t * .12 + i * .07) % 1; l.color.setHSL(h, .9, .5); } } movers.forEach((g, i) => { g.rotation.y = Math.sin(t * 1.3 + i) * .5; g.position.y = 1.2 + Math.abs(Math.sin(t * 3 + i)) * .05; }); },
    dispose() { group.traverse(o => { o.geometry?.dispose(); if (o.material) o.material.dispose(); if (o.isInstancedMesh) o.dispose(); if (o.isLight) o.dispose(); }); } };
  return v;
}
function fakeHighway(e) { // enough geometry to judge edges and glow
  const s = e.overlay.scene, c = e.overlay.camera; c.position.set(0, 1.55, 1.9); c.lookAt(0, .15, -2.4); s.add(new THREE.HemisphereLight(0xffffff, 0x555566, 2.2)); const board = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 9), new THREE.MeshBasicNodeMaterial({ color: 0x08080b, transparent: true, opacity: .82 })); board.rotation.x = -Math.PI / 2; board.position.z = -3; s.add(board);
  [0x19c23c, 0xe0262c, 0xf0c81e, 0x2f6fe8, 0xf08a1c].forEach((k, i) => { const x = -.6 + i * .3, st = new THREE.Mesh(new THREE.BoxGeometry(.006, .004, 9), new THREE.MeshBasicNodeMaterial({ color: 0xaaaaaa })); st.position.set(x, .004, -3); s.add(st); for (let j = 0; j < 7; j++) { const n = new THREE.Mesh(new THREE.CylinderGeometry(.1, .12, .05, 28), new THREE.MeshStandardNodeMaterial({ color: k, roughness: .35, emissive: k, emissiveIntensity: j === 2 ? 3 : .25 })); n.position.set(x, .03, .8 - ((j * 1.1 + i * .37) % 7)); s.add(n); } const f = new THREE.Mesh(new THREE.PlaneGeometry(.3, .5), additive(new THREE.MeshBasicNodeMaterial({ color: k }))); f.position.set(x, .25, 1); f.material.opacity = .35; s.add(f); });
}
function extras(e) { // ?mirror (wet stage front)  ?area (a softbox)  ?fog=.03  ?env (stub atmosphere: environmentNode + sky dome)  ?clouds
  const g = H.venue.group;
  if (q.has('mirror')) { const m = e.mirrors.add({ point: [0, .02, 0], normal: [0, 1, 0], size: .5 }), w = new THREE.MeshBasicNodeMaterial(); w.colorNode = m.sample(mx_noise_float(positionWorld.mul(3)).mul(.004).mul(vec3(1, 1, 0).xy), float(num('mirror', 0))).mul(.8); const p = new THREE.Mesh(new THREE.PlaneGeometry(11, 7), w); p.rotation.x = -Math.PI / 2; p.position.set(0, .02, 4); p.userData.noReflections = true; g.add(p); m.hide.push(p); H.mirror = m; }
  if (q.has('area')) { const l = new THREE.RectAreaLight(0xffe0b0, 40, 3, 1.2); l.position.set(-9, 2.6, 2); l.lookAt(-2, 0, 1); g.add(l); const p = new THREE.Mesh(new THREE.PlaneGeometry(3, 1.2), new THREE.MeshBasicNodeMaterial({ color: 0xffe0b0, side: THREE.DoubleSide })); p.material.color.multiplyScalar(40 / 6); p.position.copy(l.position); p.quaternion.copy(l.quaternion); p.castShadow = false; g.add(p); }
  if (q.has('fog')) { e.fog.density.value = num('fog', .03); e.fog.falloff.value = num('falloff', .25); e.fog.color.value.set(.09, .11, .16); }
  if (q.has('env')) { e.scene.environmentNode = makeEnv(); const d = new THREE.Mesh(new THREE.SphereGeometry(600, 32, 16), new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false })); d.material.colorNode = skyColor(positionWorld.normalize()); d.material.userData.isSky = true; d.material.fog = false; d.frustumCulled = false; d.renderOrder = -10; g.add(d); }
  if (q.has('clouds')) { const t = H.cloudT = uniform(0); g.traverse(o => { if (o.isDirectionalLight) o.userData.cloudShadow = (p) => mx_noise_float(vec3(p.x.mul(.18).add(t), p.z.mul(.18), 0)).mul(2).add(.6).clamp(.1, 1); }); }
  e.setVenue(H.venue);
}
for (const [k, v] of new URLSearchParams(location.search)) if (k.startsWith('T.')) TIERS[new URLSearchParams(location.search).get('tier') || 'high'][k.slice(2)] = JSON.parse(v); // ?T.spotTaps=7 overrides a tier value
(async () => {
  const e = H.engine = window.engine = await createEngine({ parent: stage, tier: q.get('tier') || undefined, webgl: q.has('webgl') }); H.renderer = e.renderer; H.boot = performance.now() - T0;
  const c = (q.get('cam') || '0,2.6,10.5,0,2.4,-3').split(',').map(Number); e.camera.fov = num('fov', 46); e.camera.position.set(c[0], c[1], c[2]); e.camera.lookAt(c[3], c[4], c[5]); if (q.has('scale')) e.fixedScale = num('scale', .75);
  for (const k of (q.get('off') || '').split(',')) if (k in e.debug) e.debug[k] = false; e.debug.view = q.get('view') || ''; if (q.has('dof')) { e.post.dofAperture = num('dof', 1.8); e.post.dofFocus = num('focus', 12); } if (q.has('exposure')) e.post.exposure = num('exposure', 1); if (q.has('auto')) e.post.autoExposure = num('auto', .6); if (q.has('mb')) (await import('../src/core/settings.js')).settings.v.motionBlur = true;
  const make = H.make = () => club(q.get('scene') || 'club', num('n', 40)); let v = make(); e.setVenue(v); H.venue = v; H.swap = async (nv) => { const old = H.venue; e.setVenue(null); old?.dispose(); H.venue = nv; if (nv) { e.setVenue(nv); await e.compile(); } };
  if (q.has('overlay')) fakeHighway(e);
  extras(e);
  const show = H.show = new ShowState(), frozen = q.has('t'); show.time = num('t', 0); v.update(show); const t1 = performance.now(); await e.compile(); H.compileMs = performance.now() - t1; H.gi = e.gi?.info; let last = performance.now(); H.dts = [];
  H.step = null; e.renderer.setAnimationLoop(now => { const raw = (now - last) / 1000; last = now; H.dts.push(raw * 1000); if (H.dts.length > 600) H.dts.shift(); const dt = H.step ?? Math.min(.1, Math.max(0, raw)); show.update({ dt: frozen && H.step === null ? 0 : dt, songTime: 0 }); show.dt = dt; if (H.paused) return; if (H.cam) H.cam(e.camera, show.time); H.venue?.update(show); e.render(show); if (++H.frames === 12) H.ready = true; });
})().catch(e => { H.errs.push('BOOT ' + (e.stack || e)); console.error(e); });
