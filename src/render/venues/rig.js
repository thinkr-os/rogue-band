import * as THREE from 'three/webgpu';
import { chamferBox, cyl, extrude, lathe, merged, ring, rounded, tube, sphere } from './geo.js';
import { createLamps, createLasers } from './fx/lamps.js';
import { createBeams } from './fx/beams.js';
import { damp, clamp } from '../../core/math.js';
/**
 * The hardware of the light show: fixtures with bodies, lenses, halos, real lights and mechanical inertia. It knows nothing about music;
 * lightshow.js writes `dim/color/dir/zoom/gobo` on fixtures and this file makes the metal follow.
 *
 * Intensities are candela at exposure 1, i.e. about 1/50 of the datasheet figures (the whole venue is lit on that scale).
 */
export const GOBO = { open: 0, dots: 1, breakup: 2, blades: 3, bars: 4, star: 5, rings: 6, window: 7 };
const T = { // cd = peak candela, tan = half angle tangent [narrow, wide], halo = size m, warm = tungsten filament with thermal lag
  spot: { moving: true, cd: 640, tan: [.03, .2], beam: 1.4, r0: .07, lens: .078, halo: 1.5, narrow: 26, spikes: 1 },
  wash: { moving: true, cd: 420, tan: [.12, .55], beam: .3, r0: .11, lens: .125, halo: 1.1, narrow: 7, spikes: .35 },
  par: { cd: 190, tan: [.14, .34], beam: .6, r0: .085, lens: .092, halo: .6, narrow: 12, spikes: .3 },
  blinder: { cd: 260, tan: [.9, .9], beam: 0, r0: .08, lens: .088, halo: 1.9, narrow: 2.2, spikes: .7, warm: true, cells: 4 },
  strobe: { cd: 420, tan: [1.1, 1.1], beam: 0, r0: .1, halo: 1.6, narrow: 1.6, spikes: .6, panel: [.24, .105] },
  batten: { cd: 40, tan: [.7, .7], beam: 0, r0: .1, halo: 0, narrow: 1.4, spikes: 0, cells: 12, len: 1 },
  key: { cd: 330, tan: [.15, .42], beam: .1, r0: .09, lens: .1, halo: .7, narrow: 5, spikes: .3 },
  follow: { moving: true, cd: 1100, tan: [.035, .05], beam: .7, r0: .09, lens: .1, halo: 1.7, narrow: 16, spikes: .8 }
};
const DOWN = new THREE.Vector3(0, -1, 0), _d = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1);

const headGeo = () => merged([[lathe([[0, .17], [.07, .17], [.105, .14], [.112, .1], [.112, -.05], [.118, -.06], [.118, -.13], [.098, -.165], [.092, -.19], [.082, -.19], [.08, -.176], [0, -.176]].reverse(), 26)], ...[-1, 1].map(s => [cyl(.03, .04, 12), s * .11 + (s > 0 ? 0 : -.0), 0, 0, 0, 0, s * -Math.PI / 2]), ...Array.from({ length: 8 }, (_, i) => [chamferBox(.006, .12, .012, .002), Math.sin(i * .785 + .39) * .113, -.02, Math.cos(i * .785 + .39) * .113, 0, i * .785 + .39, 0])]);
const yokeGeo = () => merged([[chamferBox(.39, .05, .13, .014), 0, -.085, 0], ...[-1, 1].map(s => [chamferBox(.036, .27, .11, .014), s * .172, -.33, 0]), [cyl(.07, .035, 20), 0, -.05, 0]]);
const baseGeo = () => merged([[chamferBox(.4, .1, .3, .018), 0, -.04, 0], [chamferBox(.12, .035, .004, .001), 0, -.005, .151], ...[-1, 1].map(s => [chamferBox(.03, .05, .1, .008), s * .205, -.015, 0]), ...[-1, 1].map(s => [chamferBox(.05, .1, .035, .006), s * .12, .05, 0]), ...[-1, 1].map(s => [ring(.036, .025, .04, 14, .004), s * .12, .17, .02, -Math.PI / 2])]);
export const HEAD_DROP = .23;
/** One front lamp per player, hung on the far side so it models the face instead of flattening it. Left to right on the front truss. */
export const KEY_ROLE = ['lead', 'bass', 'singer', 'drums'];
const OWN = new Set(['key', 'wash', 'side']);
const KEY_REACH = 45, BEAM_LEN = { back: 17, mid: 11, floor: 11, follow: 20 }; // m²: the distance a key is balanced for | m: smoke is only thick round the rig, so beams die out instead of crossing the whole room

export class Rig {
  /** haze: density the engine's air will have. Smoke hangs round the rig, not in the room, so beams get the difference. */
  constructor({ kit, tier = 'high', native = false, name = 'rig', haze = .012 }) { this.beamGain = .085 / haze; this.kit = kit; this.tier = tier; this.native = native; this.group = new THREE.Group(); this.group.name = name; this.fixtures = []; this.groups = {}; this.laserHeads = []; this.time = 0; /** Gain of the lamps that belong to the players: under an open sky they have to win against daylight. */ this.front = 1; /** Camera position: a beam the lens is sitting in gets thinner, or it would fog over the band. */ this.eye = null; }
  /**
   * type: see T. g: control group. p: mount point (truss tube or floor). mount: 'hang' | 'floor' | 'side'. aim: rest target.
   * opts: priority (which ones get real lights first), shadow, cd (scale), color, len (battens), vertical, roll.
   */
  add(type, g, p, aim, o = {}) {
    const t = T[type], f = { type, t, g, p: new THREE.Vector3(...p), aim: new THREE.Vector3(...aim), mount: o.mount || (t.moving ? 'hang' : 'fixed'), o, dim: 0, out: 0, gate: 1, color: new THREE.Color(1, 1, 1), heat: 0, zoom: o.zoom ?? .3, gobo: 0, spin: 0, rot: 0, dir: new THREE.Vector3(...aim).sub(_d.set(...p)).normalize(), pan: 0, tilt: 0, vp: 0, vt: 0, cur: new THREE.Vector3(), lensPos: new THREE.Vector3(), cells: null, dead: false, mountQ: new THREE.Quaternion(), snap: false, droop: 0, col: new THREE.Color(1, 1, 1), want: 0, failDim: 0 };
    if (f.mount === 'floor') f.mountQ.setFromAxisAngle(_x.set(0, 0, 1), Math.PI); if (o.mountQ) f.mountQ.copy(o.mountQ); f.rest = f.dir.clone(); f.cur.copy(f.dir); this.fixtures.push(f); (this.groups[g] ||= []).push(f); return f;
  }
  addLaser(g, p, aim, n = 9) { const h = { g, p: new THREE.Vector3(...p), aim: new THREE.Vector3(...aim), n, on: 0, color: new THREE.Color(1, 0, 0), fan: .6, roll: 0, tilt: 0, len: 26 }; this.laserHeads.push(h); const k = this.kit; k.at(...p, Math.atan2(aim[0] - p[0], aim[2] - p[2]), () => { k.box('steel_dark', .22, .16, .34, 0, -.08, -.17, { c: .008 }); k.box('plastic', .05, .035, .01, 0, -.015, .002, { c: .002 }); k.box('steel_bare', .26, .02, .05, 0, .09, -.15, { c: .004 }); }); return h; }

  /** Static bodies go into the set's batches, moving parts become instanced meshes, light sources and lights are allocated. */
  build() {
    const k = this.kit, F = this.fixtures; let faces = 0, halos = 0; k.chunk('rig', { cast: false });
    const movers = F.filter(f => f.t.moving);
    for (const f of F) {
      const { t } = f; f.i0 = faces; const cells = t.cells || 1; faces += cells; f.nc = cells; if (t.halo) f.h0 = halos++;
      if (!t.moving) this.#body(k, f);
    }
    for (const g in this.groups) { const a = this.groups[g]; a.forEach((f, i) => { if (g === 'key') { f.role = KEY_ROLE[i % 4]; f.o.shadow = f.role === 'lead' || f.role === 'singer'; } f.i = i; f.n = a.length; f.u = a.length > 1 ? i / (a.length - 1) * 2 - 1 : 0; f.side = Math.sign(f.p.x) || 1; }); }
    const mat = k.mats.get('plastic'), mk = (geo, name) => { const m = new THREE.InstancedMesh(geo, mat, Math.max(1, movers.length)); m.name = 'rig:' + name; m.count = movers.length; m.frustumCulled = false; m.castShadow = false; m.receiveShadow = true; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.userData.noGI = true; m.userData.gi = false; this.group.add(m); return m; };
    this.movers = movers; this.base = mk(baseGeo(), 'base'); this.yoke = mk(yokeGeo(), 'yoke'); this.head = mk(headGeo(), 'head'); this.base.instanceMatrix.setUsage(THREE.StaticDrawUsage);
    movers.forEach((f, i) => { this.base.setMatrixAt(i, _m.compose(f.p, f.mountQ, ONE)); });
    this.lamps = createLamps({ max: Math.max(1, faces), halos: Math.max(1, halos) }); this.group.add(this.lamps.faces, this.lamps.halo);
    for (const f of F) this.#restFaces(f);
    if (this.laserHeads.length) { this.lasers = createLasers({ max: this.laserHeads.reduce((a, h) => a + h.n, 0) }); this.group.add(this.lasers.mesh); }
    // real lights, most important fixtures first; without the engine's light rig only a handful are affordable
    const want = F.filter(f => f.o.light !== false && (f.o.priority || 0) >= 0).sort((a, b) => (b.o.priority || 0) - (a.o.priority || 0)).slice(0, this.native ? 48 : this.tier === 'low' ? 4 : 11); this.lights = []; let shadows = 0; const maxS = this.native ? 99 : this.tier === 'low' ? 1 : 3;
    for (const f of want) {
      const l = new THREE.SpotLight(0xffffff, 0, 0, Math.atan(f.t.tan[1]), .5, 2); l.name = `rig.${f.g}.${f.i}`; l.position.copy(f.p); l.target.position.copy(f.p).add(f.cur); l.castShadow = !!f.o.shadow && shadows++ < maxS; l.shadow.mapSize.set(1024, 1024); l.shadow.bias = -.0006; l.shadow.normalBias = .02; l.shadow.camera.near = .4; l.shadow.camera.far = 40;
      Object.assign(l.userData, { beam: f.t.beam * (f.o.beam ?? 1) * this.beamGain, radius: f.t.r0, hero: f.o.hero ?? 1, gobo: 0, goboSpin: 0, gi: f.o.gi ?? 1, fixture: true, beamLength: BEAM_LEN[f.g] }); l.userData.beam0 = l.userData.beam; f.light = l; this.lights.push(l); this.group.add(l, l.target);
    }
    if (!this.native) { this.beamFx = F.filter(f => f.t.beam > 0 && f.o.beam !== 0); this.beams = createBeams({ max: Math.max(1, this.beamFx.length), steps: { low: 3, medium: 5, high: 7, ultra: 9 }[this.tier] || 7, depth: this.tier !== 'low' }); this.group.add(this.beams.mesh); }
    this.settle(); return this;
  }
  /** Jump every moving part to where it is heading. */
  settle() { for (const f of this.movers) { this.#solve(f); f.pan = f.tp; f.tilt = f.tt; f.vp = f.vt = 0; } this.update(1 / 60); }

  #body(k, f) {
    const { p, aim, o, type } = f, yaw = Math.atan2(aim.x - p.x, aim.z - p.z), pitch = -Math.atan2(aim.y - p.y, Math.hypot(aim.x - p.x, aim.z - p.z));
    k.at(p.x, p.y, p.z, yaw, () => {
      if (type === 'par' || type === 'key') { const r = f.t.lens + .012, L = type === 'key' ? .34 : .24; const g = lathe([[0, -L], [r * .5, -L], [r * .82, -L * .86], [r, -L * .7], [r, .02], [r - .008, .022], [r - .01, -.004], [0, -.006]], 22); g.rotateX(Math.PI / 2); k.add('plastic', g, 0, 0, 0); if (k.lod > 1) for (let i = 1; i < 5; i++) { const rg = ring(r + .006, r - .002, .006, 22, .001); k.add('plastic', rg, 0, 0, -L * .2 * i, Math.PI / 2); } if (type === 'key') for (const s of [-1, 1]) { k.box('steel_dark', .16, .003, .14, 0, s * (r + .01), .07, { rx: -s * .5, c: .001 }); k.box('steel_dark', .003, .16, .14, s * (r + .03), -.08, .07, { ry: s * .5, c: .001 }); } }
      if (type === 'blinder') { k.box('steel_dark', .42, .42, .09, 0, -.21, -.1, { c: .012 }); for (const x of [-.1, .1]) for (const y of [-.1, .1]) k.add('steel_bare', ring(.1, .089, .02, 24, .002), x, y, -.004, Math.PI / 2); }
      if (type === 'strobe') { k.box('steel_dark', .54, .28, .16, 0, -.14, -.17, { c: .012 }); k.box('chrome', .5, .235, .006, 0, -.118, -.012, { c: .002 }); }
      if (type === 'batten') { const L = o.len || f.t.len; o.vertical ? k.box('plastic', .075, L, .07, 0, -L / 2, -.045, { c: .008 }) : k.box('plastic', L, .075, .07, 0, -.0375, -.045, { c: .008 }); }
    }, 1, pitch);
    if (type !== 'batten' && o.yoke !== false) k.at(p.x, p.y, p.z, yaw, () => { const w = type === 'strobe' ? .3 : type === 'blinder' ? .235 : f.t.lens + .03; k.tube('steel_dark', rounded([[-w, 0, -.1], [-w, .2, -.1], [w, .2, -.1], [w, 0, -.1]], .03, 3), .008, 6); k.box('alu', .05, .11, .03, 0, .19, -.1, { c: .006 }); });
  }
  #restFaces(f) {
    const L = this.lamps, { t, o } = f; if (t.moving) return; const d = _d.copy(f.aim).sub(f.p).normalize(); _x.set(0, 1, 0).cross(d); if (_x.lengthSq() < 1e-4) _x.set(1, 0, 0); _x.normalize(); _y.copy(d).cross(_x).normalize(); const X = _x.clone(), Y = _y.clone(), c = new THREE.Vector3();
    if (f.type === 'blinder') { let n = 0; for (const a of [-.1, .1]) for (const b of [-.1, .1]) L.setFace(f.i0 + n++, c.copy(f.p).addScaledVector(X, a).addScaledVector(Y, b).addScaledVector(d, .004), X.clone().multiplyScalar(.088), Y.clone().multiplyScalar(.088), 2, 1.4); }
    else if (f.type === 'strobe') L.setFace(f.i0, c.copy(f.p).addScaledVector(d, .002), X.clone().multiplyScalar(.24), Y.clone().multiplyScalar(.1), 1, 1.1);
    else if (f.type === 'batten') { const len = o.len || t.len, n = t.cells, h = len / n / 2; f.cells = new Float32Array(n * 3); f.cellPos = []; for (let i = 0; i < n; i++) { const a = -len / 2 + (i + .5) * len / n; L.setFace(f.i0 + i, c.copy(f.p).addScaledVector(o.vertical ? Y : X, a).addScaledVector(d, -.008), X.clone().multiplyScalar(o.vertical ? .031 : h * .9), Y.clone().multiplyScalar(o.vertical ? h * .9 : .031), 1, 1.1); f.cellPos.push(c.clone()); } }
    else L.setFace(f.i0, c.copy(f.p).addScaledVector(d, .001), X.clone().multiplyScalar(t.lens), Y.clone().multiplyScalar(t.lens), 0, t.narrow);
    f.lensPos.copy(f.p); f.cur.copy(d);
  }
  #solve(f) { _d.copy(f.dir); if (f.droop > 0) _d.lerp(DOWN, f.droop).normalize(); _d.applyQuaternion(_q.copy(f.mountQ).invert()); const tilt = Math.acos(clamp(-_d.y, -1, 1)); let pan = tilt < .02 ? f.pan : Math.atan2(_d.x, _d.z), t = tilt; const wrap = (a) => a - Math.round((a - f.pan) / 6.28319) * 6.28319; pan = wrap(pan); const alt = wrap(pan + Math.PI); if (Math.abs(alt - f.pan) + Math.abs(-tilt - f.tilt) < Math.abs(pan - f.pan) + Math.abs(tilt - f.tilt) - .05) { pan = alt; t = -tilt; } f.tp = pan; f.tt = clamp(t, -2.3, 2.3); }

  update(dt) {
    dt = Math.min(dt, .05); this.time += dt; const L = this.lamps; let mi = 0;
    for (const f of this.fixtures) {
      const { t } = f, want = f.dead ? 0 : f.dim * f.gate; if (t.warm) { f.heat = damp(f.heat, want, want > f.heat ? 20 : 5.5, dt); f.out = f.heat ** 1.7; } else f.out = want;
      let { r, g, b } = f.color; if (t.warm) { const c = f.heat; g *= .42 + .5 * c; b *= .1 + .56 * c * c; }
      const tan = t.tan[0] + (t.tan[1] - t.tan[0]) * clamp(f.zoom), o = f.out; f.rot += f.spin * dt;
      if (t.moving) {
        if (dt > 0) { this.#solve(f); const w = f.snap ? 22 : 11, vm = f.snap ? 14 : 6.5; f.vp = clamp(f.vp + (w * w * (f.tp - f.pan) - 2 * w * f.vp) * dt, -vm, vm); f.vt = clamp(f.vt + (w * w * (f.tt - f.tilt) - 2 * w * f.vt) * dt, -vm, vm); f.pan += f.vp * dt; f.tilt += f.vt * dt; }
        _q.copy(f.mountQ).multiply(_q2.setFromAxisAngle(_y.set(0, 1, 0), f.pan)); this.yoke.setMatrixAt(mi, _m.compose(f.p, _q, ONE)); _p.set(0, -HEAD_DROP, 0).applyQuaternion(f.mountQ).add(f.p); _q.multiply(_q2.setFromAxisAngle(_x.set(1, 0, 0), -f.tilt)); this.head.setMatrixAt(mi++, _m.compose(_p, _q, ONE));
        f.cur.copy(DOWN).applyQuaternion(_q); f.lensPos.copy(_p).addScaledVector(f.cur, .186); _x.set(1, 0, 0).applyQuaternion(_q).multiplyScalar(t.lens); _y.copy(f.cur).cross(_x).normalize().multiplyScalar(t.lens); L.setFace(f.i0, f.lensPos, _x, _y, 0, t.narrow);
      }
      if (f.cells) { let ar = 0, ag = 0, ab = 0; for (let i = 0; i < f.nc; i++) { const cr = f.cells[i * 3] * f.gate, cg = f.cells[i * 3 + 1] * f.gate, cb = f.cells[i * 3 + 2] * f.gate; L.color(f.i0 + i, cr * 2.6, cg * 2.6, cb * 2.6); ar += cr; ag += cg; ab += cb; } r = ar / f.nc; g = ag / f.nc; b = ab / f.nc; }
      else for (let i = 0; i < f.nc; i++) L.color(f.i0 + i, r * o, g * o, b * o);
      const q = f.lensPos, d = f.cur; let reach = 1; if (f.track) { _d.copy(f.track).sub(q); reach = _d.lengthSq() / KEY_REACH; d.lerp(_d.normalize(), 1 - Math.exp(-dt * 6)).normalize(); } if (t.halo) L.setHalo(f.h0, q.x, q.y, q.z, t.halo, d.x, d.y, d.z, r * o * 2.4, g * o * 2.4, b * o * 2.4, t.narrow, t.spikes);
      const l = f.light; if (l) {
        const cd = t.cd * (f.o.cd ?? 1) * (OWN.has(f.g) ? this.front : 1) * (f.cells ? 1 : o) * (t.moving && f.type !== 'follow' ? Math.pow(t.tan[0] * 3 / Math.max(tan, t.tan[0]), 1.1) * .4 + .12 : 1); const m = Math.max(r, g, b, 1e-4); l.color.setRGB(r / m, g / m, b / m, THREE.LinearSRGBColorSpace); l.intensity = cd * m * reach; l.angle = Math.atan(tan); l.penumbra = f.gobo ? .2 : .55; l.position.copy(q); l.target.position.copy(q).addScaledVector(d, 5); l.userData.beam = l.userData.beam0 / (t.moving ? 1 + 5 * clamp(f.zoom) : 1) * this.#veil(q, d, tan) * (1.25 - .65 * (.2126 * r + .7152 * g + .0722 * b) / m); // white light shows four times as much smoke as red: even that out or every beam looks grey
         l.userData.gobo = f.gobo; l.userData.goboAngle = f.rot;
      }
    }
    if (this.beams) { this.beamFx.forEach((f, i) => { const { t } = f, tan = t.tan[0] + (t.tan[1] - t.tan[0]) * clamp(f.zoom), o = f.out * t.beam * (f.o.beam ?? 1) * .62, q = f.lensPos, d = f.cur; let len = 32; if (d.y < -.05) len = Math.min(len, (q.y + 2) / -d.y); this.beams.set(i, q.x, q.y, q.z, d.x, d.y, d.z, len, tan, f.color.r * o, f.color.g * o, f.color.b * o, f.gobo, t.r0, f.gobo ? .25 : .5, f.rot, 1); }); this.beams.commit(); }
    if (this.lasers && (this.lasers.mesh.visible = this.laserHeads.some(h => h.on > .001))) { let n = 0; for (const h of this.laserHeads) { _d.copy(h.aim).sub(h.p).normalize(); _x.set(0, 1, 0).cross(_d).normalize(); _y.copy(_d).cross(_x); const cr = Math.cos(h.roll), sr = Math.sin(h.roll); for (let i = 0; i < h.n; i++) { const u = h.n > 1 ? i / (h.n - 1) * 2 - 1 : 0, a = u * h.fan, sa = Math.tan(a); _p.copy(_d).addScaledVector(_x, sa * cr).addScaledVector(_y, sa * sr + h.tilt).normalize(); const w = h.on * (h.mask ? h.mask(i, u) : 1); this.lasers.set(n++, h.p.x, h.p.y, h.p.z, _p.x, _p.y, _p.z, h.len, h.color.r * w, h.color.g * w, h.color.b * w); } } this.lasers.commit(); }
    L.commit(); this.yoke.instanceMatrix.needsUpdate = this.head.instanceMatrix.needsUpdate = true;
  }
  #veil(q, d, tan) { const e = this.eye; if (!e) return 1; const x = e.x - q.x, y = e.y - q.y, z = e.z - q.z, a = x * d.x + y * d.y + z * d.z; if (a <= 0) return 1; const r = Math.sqrt(Math.max(0, x * x + y * y + z * z - a * a)), R = a * tan + .4; return .16 + .84 * clamp((r / R - .7) / 2.2); }
  dispose() { this.lamps.dispose(); this.beams?.dispose(); this.lasers?.dispose(); for (const m of [this.base, this.yoke, this.head]) { m.geometry.dispose(); m.dispose(); } for (const l of this.lights) l.dispose(); }
}
