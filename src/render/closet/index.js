/**
 * The wardrobe's own picture: one figure, dressed as asked, playing gently and turning slowly in the hole a menu leaves for it. It is drawn by the overlay
 * pass (render/engine/overlay.js: `guest`) in place of the highway, so it costs no targets of its own and looks the same on every tier; the stage behind it rests meanwhile.
 *   createCloset({ engine, look: () => profile.look(), rect: () => ui.viewport }) → { show(item) → bool, frame(show, dt), end(), on, dispose() }
 * A new figure is made ready in small steps, one per frame, while the old one goes on turning, and takes its place when every pipeline and buffer is there.
 */
import * as THREE from 'three/webgpu';
import { characterData, characterReady, Figure } from '../characters/figure.js';
import { figureMaterial, stageEnv, loadDetail } from '../characters/material.js';
import { buildGuitar } from '../characters/guitar/build.js';
import { GUITARS } from '../characters/guitar/designs.js';
import { Performer } from '../characters/anim/performer.js';
import { STYLES } from '../characters/anim/styles.js';
import { JI } from '../characters/build/rig.js';
import { SHAPES, choices, fullWear, shapeKey } from '../characters/wardrobe/index.js';
import { Fetch } from './fetch.js';
import { frameOf, knows, lens, neighbours, shotFor, usual } from './shots.js';
import { createGround } from './ground.js';
import { Suits, hollow } from './suits.js';
import { forget } from '../characters/band.js';
import { warm } from './warm.js';
export { warm };

const TAU = Math.PI * 2, ease = (a, b, k) => a + (b - a) * k, near = (a, b) => a + ((b - a + Math.PI) % TAU + TAU) % TAU - Math.PI;
/** The highest point of a figure as it was sculpted, hat included. */
const tops = new WeakMap(), topOf = (d) => { let t = tops.get(d); if (t === undefined) { t = 0; const p = d.pos; for (let i = 1; i < p.length; i += 3) if (p[i] > t) t = p[i]; tops.set(d, t); } return t; };

export function createCloset(opts) { return new Closet(opts); }
class Closet {
  /** The picture is being drawn. */
  on = false;
  constructor({ engine, look = () => ({}), rect = () => null }) {
    this.engine = engine; this.look = look; this.rect = rect; this.now = null; this.job = null; this.old = []; this.item = null; this.yaw = -.35; this.clock = 0; this.quiet = 0; this.view = null; this.dir = 1; this.stats = { shown: 0, dropped: 0, sculpted: 0, worst: 0, steps: {} };
    this.fetch = new Fetch({ has: k => !!this.#ready(k), load: j => { this.stats.sculpted++; return characterData(j.who, this.tier, j.wear); }, ready: j => this.#dress(j), bad: (j, e) => { console.warn('wardrobe', j.key, e?.message || e); }, calm: () => this.on && !this.job && this.quiet > .35 && !document.hidden });
    this.keys = new Map(); this.#set(); this.offs = [engine.on('restored', () => this.#again()), engine.on('tier', () => this.#again())];
  }
  get tier() { return this.engine.tier; }
  #ready(k) { const j = this.keys.get(k); return j ? characterReady(j.who, this.tier, j.wear) : null; }

  // ---------- the room
  #set() {
    const s = this.scene = new THREE.Scene(), c = this.camera = new THREE.PerspectiveCamera(30, 16 / 9, .1, 60); s.name = 'closet'; this.table = new THREE.Group(); s.add(this.table); this.ground = createGround(); s.add(...this.ground.meshes); c.position.set(0, 1.2, 6);
    const lamp = (hex, cd, x, y, z, ang, ty = 1.1) => { const l = new THREE.SpotLight(hex, cd, 0, ang, .7, 2); l.position.set(x, y, z); l.target.position.set(0, ty, 0); s.add(l, l.target); return l; };
    this.key = lamp('#ffe7cb', 210, 2.6, 3.9, 4.3, .36); this.key.castShadow = true; this.key.shadow.mapSize.set(1024, 1024); this.key.shadow.bias = -.0006; this.key.shadow.normalBias = .012; this.key.shadow.camera.near = 1.5; this.key.shadow.camera.far = 11; this.key.shadow.radius = 3;
    lamp('#ffd9b8', 62, -3.8, 1.7, 3.6, .42); lamp('#cfe0ff', 230, -2.7, 4.0, -3.4, .40, 1.2); lamp('#ff8a5c', 230, 3.1, 3.1, -3.3, .40, 1.2); s.add(new THREE.HemisphereLight('#b9b4b8', '#4a3a30', .75)); this.#kit();
  }
  #kit() { const { engine: e, tier } = this; this.env = stageEnv(e.renderer); this.strap = figureMaterial({ env: this.env, tier }); this.suits = new Suits(e.renderer); this.suits.worn = (s) => s === this.now?.suit || s === this.job?.part?.suit; this.guitars = []; }
  /** A new device or another tier: everything made of materials is made again. */
  #again() { if (this.dead) return; const item = this.item, on = this.on; this.#clear(); this.#unkit(); this.scene && this.ground.dispose(); this.#set(); this.keys.clear(); if (on && item) { this.on = false; this.show(item); } }
  #unkit() { for (const g of this.guitars) g.g.userData.dispose(); this.guitars = []; this.strap.dispose(); this.suits.dispose(); }

  // ---------- wishes
  /** @returns false when this is nothing for the wardrobe, or there is no engine to draw it. The room stays open and empty then, so that the printed picture hangs in the same place. */
  show(item) {
    const e = this.engine; if (!item || e.lost || e.disposed) return false; this.#open(); const w = this.#wish(item); this.item = item; if (!w) { this.fetch.stop(); this.#drop(); this.want = null; this.#undress(); return false; }
    const was = this.want; this.want = w; this.shot = shotFor(w); if (was && w.kind === 'wear' && was.who === w.who && was.slot === w.slot) this.#lead(was, w); this.quiet = 0; if (this.job && this.job.want.id !== w.id) this.#drop(); if (this.now?.want.id === w.id) { this.fetch.stop(); this.#drop(); } else if (this.job?.want.id !== w.id) { this.keys.set(w.key, w); this.fetch.want(w); } this.#ahead(w); return true;
  }
  #wish(item) {
    const L = this.look() || {}, own = knows(L.villain) ? L.villain : 'vane'; let who, wear, guitar = GUITARS[L.guitar] ? L.guitar : 'villain'; if (item.kind === 'wear') { who = item.who; wear = item.wear; } else if (item.kind === 'villain') { who = item.key; wear = L.wear?.[who]; } else if (item.kind === 'guitar') { who = own; wear = L.wear?.[who]; if (!GUITARS[item.key]) return null; guitar = item.key; } else return null; if (!knows(who)) return null;
    wear = fullWear(who, wear); const key = `${who}|${this.tier}|${shapeKey(who, wear)}`; return { kind: item.kind, slot: item.slot || null, who, wear, guitar, key, id: `${key}|${wear.dye}|${wear.pattern}|${guitar}` };
  }
  /** Which way is the player going through the list? */
  #lead(a, b) { const s = b.slot; if (!SHAPES.includes(s)) return; const k = Object.keys(choices(b.who, s)), i = k.indexOf(a.wear[s]), j = k.indexOf(b.wear[s]); if (i !== j && i >= 0 && j >= 0) this.dir = j - i === 1 || j - i < -1 ? 1 : -1; }
  #ahead(w) {
    if (w.kind !== 'wear' || !SHAPES.includes(w.slot)) return; const L = neighbours(Object.keys(choices(w.who, w.slot)), w.wear[w.slot], this.dir).map(k => { const wear = { ...w.wear, [w.slot]: k }, key = `${w.who}|${this.tier}|${shapeKey(w.who, wear)}`, j = { ...w, wear, key }; this.keys.set(key, j); return j; }); this.fetch.ahead(L); if (this.keys.size > 200) this.keys = new Map([...this.keys].slice(-60));
  }

  // ---------- dressing: one step per frame
  #dress(w) { this.#drop(); if (this.on) this.job = { want: w, steps: this.#make(w), part: null, wait: null }; }
  #drop() { const j = this.job; if (!j) return; this.job = null; j.dead = true; this.stats.dropped++; j.steps.return?.(); if (j.part) this.old.push(j.part); }
  /** Every yield ends this frame's share. */
  *#make(w) {
    const { env, tier } = this, data = characterReady(w.who, tier, w.wear), job = this.job; if (!data) { this.fetch.want(w); return; }
    let slot = this.guitars.find(g => g.id === w.guitar && g !== this.now?.guitar); if (!slot) { slot = { id: w.guitar, g: buildGuitar(w.guitar, { env, tier }) }; this.guitars.push(slot); yield 'guitar'; }
    this.suits.begin(); const fig = new Figure(data, { env, tier, wear: w.wear }), part = job.part = { want: w, fig, data, guitar: slot, group: fig.group }; part.group.visible = false; this.suits.put(part); yield 'figure';
    const p = part.p = new Performer(fig, 'lead', { ...STYLES[w.who], showman: 0 }, { guitar: slot.g, strapMaterial: this.strap, seed: 2.4 }); if (this.now) p.time = this.now.p.time; this.table.add(part.group); yield 'performer';
    for (let i = 0; i < 4; i++) { this.#settle(part, 8); yield 'settle'; }
    let done = null, next = null; warm(this.engine, part.group, { scene: this.scene, camera: this.camera, where: 'guest', turn: () => new Promise(f => { next = f; }), go: () => !job.dead }).then(ok => { done = ok ? 1 : -1; }, e => { console.error(e); done = -1; });
    while (!done) { next?.(); next = null; yield 'compile'; } if (done < 0) return;
    this.#swap(part);
  }
  #settle(part, n) { const s = this.last; if (s) for (let i = 0; i < n; i++) { part.p.update(s, 1 / 60); part.fig.update(1 / 60, s, 0); } }
  #swap(part) { const was = this.now; this.now = part; this.job = null; part.group.visible = true; if (was) { was.group.visible = false; this.old.push(was); if (was.want.who !== part.want.who) this.head = null; } this.stats.shown++; this.quiet = 0; }
  #undress() { if (this.now) { this.now.group.visible = false; this.old.push(this.now); this.now = null; } }
  /** Whoever was replaced goes a frame later, when no command of theirs is on its way any more. */
  #sweep() {
    const part = this.old.shift(); if (!part) return; const { p, fig, guitar } = part; if (guitar.g.parent === fig.group) guitar.g.removeFromParent(); const stay = this.suits.take(part); if (stay) fig.mesh.removeFromParent(); forget(part.group); fig.group.removeFromParent(); fig.dispose(); if (stay) hollow(fig.mesh); p?.strap?.mesh.skeleton.dispose();
    const busy = new Set([this.now?.guitar, this.job?.part?.guitar, ...this.old.map(x => x.guitar)]), spare = this.guitars.filter(g => !busy.has(g)); while (spare.length > 1) { const g = spare.shift(); this.guitars.splice(this.guitars.indexOf(g), 1); forget(g.g); g.g.userData.dispose(); }
  }
  #clear() { this.fetch.stop(); this.#drop(); this.#undress(); while (this.old.length) this.#sweep(); }

  // ---------- the picture
  #open() { if (this.on) return; this.on = true; this.engine.overlay.guest = { scene: this.scene, camera: this.camera }; this.view = null; loadDetail(); }
  /** Once per refresh, before the engine's present(). */
  frame(show, dt) {
    if (!this.on) return; if (this.engine.overlay.guest?.scene !== this.scene) this.engine.overlay.guest = { scene: this.scene, camera: this.camera }; this.clock += dt; this.last = show;
    const t0 = performance.now(), job = this.job; if (job) { const x = job.steps.next(); if (x.done) { if (this.job === job) { this.job = null; if (job.part && job.part !== this.now) this.old.push(job.part); } } const ms = performance.now() - t0, k = x.value || 'swap', S = this.stats.steps; S[k] = Math.max(S[k] || 0, ms); } else if (this.old.length) this.#sweep(); else { this.quiet += dt; this.fetch.tick(); }
    const N = this.now; if (N && dt > 0) { N.p.update(show, dt); N.fig.update(dt, show, 0); this.suits.feed(N); } this.#aim(dt);
    const wait = this.fetch.waiting || !!this.job && !this.now, u = this.ground.u.coming; this.late = wait ? (this.late || 0) + dt : 0; u.value = ease(u.value, this.late > .18 ? 1 : 0, 1 - Math.exp(-dt * 9)); this.ground.sign.visible = u.value > .01;
    this.stats.worst = Math.max(this.stats.worst, performance.now() - t0);
  }
  #aim(dt) {
    const e = this.engine, cw = e.parent.clientWidth || innerWidth, ch = e.parent.clientHeight || innerHeight, r = this.rect() || usual(cw, ch), c = this.camera, N = this.now, S = this.shot; if (!S || !(r.w > 8 && r.h > 8)) return;
    const t = this.clock, yaw = S.spin ? this.yaw + dt * TAU / S.spin : S.yaw + S.sway * Math.sin(t * TAU / S.every); this.yaw = S.spin ? yaw : ease(this.yaw, near(this.yaw, yaw), 1 - Math.exp(-dt * 3.2)); this.table.rotation.y = this.yaw; if (!N) return;
    const J = N.fig.body.J, at = { knee: J.shinL[1] + .06, chest: J.head[1] - .24, top: topOf(N.data) }, f = frameOf(S, at), L = lens(f, S.dist, r, cw, ch), k = this.view ? 1 - Math.exp(-dt * 5) : 1, V = this.view ||= { ...L, dist: S.dist, r: { ...r }, x: 0, z: 0 }; for (const q of ['y', 'fov', 'ox', 'oy', 'ppm']) V[q] = ease(V[q], L[q], k); V.dist = ease(V.dist, S.dist, k);
    let hx = 0, hz = 0; if (S.from === 'chest') { const h = N.fig.body.p[JI.head], s = Math.sin(this.yaw), o = Math.cos(this.yaw); hx = h[0] * o + h[2] * s; hz = h[2] * o - h[0] * s; } const g = 1 - Math.exp(-dt * 2.5); V.x = ease(V.x, hx, g); V.z = ease(V.z, hz, g);
    c.position.set(V.x, V.y + V.dist * .035, V.z + V.dist); c.lookAt(V.x, V.y, V.z); c.fov = V.fov; c.aspect = cw / ch; c.setViewOffset(cw, ch, V.ox, V.oy, cw, ch); c.updateMatrixWorld();
    const d = e.W / cw, u = this.ground.u; u.at.value.set((cw / 2 - V.ox) * d, (ch / 2 - V.oy) * d); u.size.value = r.h / 2 * d; u.feet.value.set(u.at.value.x, (r.y + r.h * .985) * d); N.fig.lod(V.ppm * d);
  }
  /** The menu's own stage comes back. What was sculpted stays in the cache. */
  end() { if (!this.on) return; this.on = false; this.want = this.item = null; this.engine.overlay.guest = null; this.#clear(); }
  dispose() { this.dead = true; this.end(); for (const f of this.offs) f?.(); this.#unkit(); this.ground.dispose(); }
}
