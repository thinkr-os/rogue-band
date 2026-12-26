import * as THREE from 'three/webgpu';
import { Fn, varying, attribute, float, vec2, smoothstep } from 'three/tsl';
import { Baker } from './bake.js';
import { SURFACES } from './surfaces/index.js';
import { SurfaceMaterial, SurfaceProgram } from './surfaceMaterial.js';
import { CATALOG, resolve } from './catalog.js';
import { AVERAGES } from './averages.js';
import { QUALITY, LODS } from './quality.js';
import { EXTRAS } from './special/extras.js';
import { SPECIAL } from './special/index.js';
import { Decals } from './decals.js';
import { linear } from './color.js';
import { drive } from './globals.js';
import { sampleSet } from './helpers.js';
import { loadArtFonts } from './art/draw.js';
import { POSTERS, poster } from './art/posters.js';
import { paintGlass, GLASS_RATIO } from './art/glass.js';

const AUX = { ao: 0, metal: 1, paint: 2 };
const hash = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const stable = o => JSON.stringify(o, (k, v) => v?.isTexture ? 'tex' + v.id : v?.isColor ? v.getHex() : v?.isNode ? 'node' + v.id : v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a < b ? -1 : 1)) : v);

const MASKS = {
  vertex: { id: 'v', node: ({ g }) => Fn((_, b) => b.geometry?.hasAttribute('blend') ? varying(attribute('blend', 'float')) : b.geometry?.hasAttribute('color') ? varying(attribute('color', 'vec3')).x : float(1))().mul(g[15].x) },
  up: { id: 'u', node: ({ g, N, W, noise }) => smoothstep(.30, .85, N.y.add(noise(W.xz.add(W.y.mul(vec2(.7, -.45))).mul(g[15].w.mul(9)), 6).mul(.42))).mul(g[15].x) },
  noise: { id: 'f', node: ({ g, W, noise }) => { const n = noise(W.xz.add(W.y).mul(g[15].w), 4).mul(.6).add(.5); return smoothstep(g[15].x.oneMinus(), g[15].x.oneMinus().add(.3), n).mul(g[15].x.min(.02).mul(50)); } },
};

export class MaterialLibrary {
  constructor({ renderer, tier = 'high', seed = 1 }) {
    this.renderer = renderer; this.tier = QUALITY[tier] ? tier : 'high'; this.q = QUALITY[this.tier]; this.seed = seed; this.webgl = !renderer.backend?.isWebGPUBackend;
    this.baker = new Baker(renderer, { anisotropy: this.q.aniso }); this.program = new SurfaceProgram({ webgl: this.webgl, shadowLights: this.q.reliefLights });
    this.sets = new Map(); this.cache = new Map(); this.shared = new Map(); this.tasks = []; this.owned = new Set(); this.disposed = false; this.warned = new Set(); this.scheduled = null;
  }
  get decals() { return this._decals ??= new Decals(this); }
  // ---- texture sets ----
  /** Baked set by surface id: { albedoHeight, normalRough, metres:[w,h], depth }. The textures exist at once and fill on ready(). */
  set(id, { size, seed = this.seed } = {}) {
    const def = SURFACES[id]; if (!def) throw new Error(`Unknown surface "${id}". Known: ${Object.keys(SURFACES).join(', ')}`);
    const n = size || (id === 'grunge' || id === 'micro_grain' ? this.q.small : def.res === 0 ? this.q.fine : this.q.res[(def.res || 1) - 1]), key = `${id}@${n}#${seed}`; let s = this.sets.get(key);
    if (!s) { this.sets.set(key, s = this.baker.request(def, n, seed)); this.#schedule(); } return s;
  }
  /** A baked set as TSL: sample('leather', uvInMetres) → { albedo, height, normal, roughness, aux }. */
  sample(id, p, opts) { return sampleSet(this.set(id, opts), p); }
  /** Any function of the shader toolkit (noise.js, surface.vsl.js) as a TSL callable: fn('fb')(p, period, seed, octaves), fn('vor'), fn('crk'), fn('ripples')... */
  fn(name) { return this.program.lib.fn(name, this.webgl); }
  /** Switch quality. Everything handed out so far belongs to the old tier and is dropped, so rebuild the venue after it. */
  setTier(tier) {
    if (tier === this.tier || !QUALITY[tier]) return this; this._decals?.dispose(); this._decals = null; for (const m of this.owned) m.dispose(); for (const s of this.sets.values()) this.baker.release(s); for (const v of this.shared.values()) v?.dispose?.(); this.owned.clear(); this.cache.clear(); this.sets.clear(); this.shared.clear();
    this.tier = tier; this.q = QUALITY[tier]; this.baker.anisotropy = Math.min(this.q.aniso, this.renderer.getMaxAnisotropy?.() ?? 16); this.program = new SurfaceProgram({ webgl: this.webgl, shadowLights: this.q.reliefLights }); return this;
  }
  /** Work that must finish before ready() resolves (canvas art, extra bakes). */
  task(fn) { this.tasks.push(fn); this.#schedule(); }
  /** One shared resource per key, built on first use. */
  once(key, make) { let v = this.shared.get(key); if (v === undefined) this.shared.set(key, v = make()); return v; }
  #schedule() { this.scheduled ??= setTimeout(() => { this.scheduled = null; if (!this.disposed) this.ready(); }); }
  async ready() {
    while (this.tasks.length || this.baker.queue.length || this.baker.running) { const t = this.tasks.splice(0); for (const f of t) await f(); await this.baker.flush(); }
    return this;
  }
  // ---- materials ----
  get(name, opts = {}) {
    if (name && typeof name === 'object') { const { name: n, ...rest } = name; name = n; opts = rest; }
    const r = resolve(name); let o = r.opts ? { ...r.opts, ...opts } : opts, id = r.name;
    if (!CATALOG[id] && !SPECIAL[id]) { if (!this.warned.has(id)) { this.warned.add(id); console.warn(`materials: no "${id}", using concrete`); } id = 'concrete'; }
    if (o.color !== undefined && o.tint === undefined) { const { color, ...rest } = o; o = { ...rest, tint: color }; }
    const key = id + stable(o); let m = o.unique ? null : this.cache.get(key); if (m) return m;
    m = SPECIAL[id] ? SPECIAL[id](this, o) : this.surface({ ...CATALOG[id], id }, o); m.name = o.label || id; if (o.side !== undefined) m.side = o.side;
    this.owned.add(m); if (!o.unique) this.cache.set(key, m); return m;
  }
  variantFor(p, o) {
    const q = this.q, lod = LODS[o.lod] || LODS.near, proj = { triplanar: 'tri', tri: 'tri', world: 'world' }[o.projection] || 'uv', flat = lod.flat || (this.tier === 'low' && p.tile !== 'rows' && p.tile !== 'cell');
    const pomOn = o.pom !== false && p.pom > 0 && q.pom > 0 && lod.pom > 0, cheap = q.cheapLobes || lod.flat, lobe = cheap && p.lobe === 'aniso' ? 'std' : p.lobe, sss = lobe === 'sss';
    return this.program.variant({
      proj, tile: flat && (p.tile === 'hex' || p.tile === 'drift') ? 'none' : p.tile, pom: pomOn ? Math.round(q.pom * Math.min(1.5, lod.pom)) : 0, weather: !lod.flat && (p.exposure > 0 || p.wet > 0), wear: q.wear && lod.wear && !sss,
      micro: q.micro && lod.micro && p.micro > 0, traffic: p.traffic > 0 && q.wear && lod.wear, lobe, pdo: pomOn && (o.pdo ?? lod.pdo) === true, clip: pomOn && !!o.silhouette, extra: p.extra ? EXTRAS[p.extra] : null,
    });
  }
  /**
   * One surface settled on top of another: moss on stone, mud on cobbles, snow on rock, dust on a deck.
   *   mask 'vertex' (attribute `blend`, or vertex colour red) | 'up' (faces that look at the sky) | 'noise' | a TSL float node
   *   amount 0..1, contrast (how strongly relief decides), sharpness, noise (metres)
   */
  blend(under, over, { mask = 'vertex', amount = 1, contrast = 1, sharpness = 5, noise = 3, a = {}, b = {}, projection, side, ...rest } = {}) {
    const key = 'blend' + stable([under, over, mask, amount, contrast, sharpness, noise, a, b, projection, side, rest]); let m = this.cache.get(key); if (m) return m;
    const row = n => { const r = resolve(n), id = CATALOG[r.name] ? r.name : 'concrete'; return [{ ...CATALOG[id], id, extra: null, lobe: 'std' }, { ...r.opts }]; }, [pa, oa] = row(under), [pb, ob] = row(over), A = { ...oa, projection, ...rest, ...a }, B = { ...ob, projection, ...rest, ...b, pom: false };
    const va = this.variantFor({ ...pa, ...A }, A), vb = this.variantFor({ ...pb, ...B }, B), M = MASKS[mask] || { id: 'n' + mask.id, node: () => mask }, v = this.program.variant({ ...va.opts, over: vb.opts, mask: M });
    m = this.surface(pa, A, v); m.layer = this.surface(pb, B, vb); m.gv15.set(amount, contrast, sharpness, 1 / noise); m.name = `${under}+${over}`; if (side !== undefined) m.side = side; this.owned.add(m); this.cache.set(key, m); return m;
  }
  /** Build a surface material from a catalogue row and options. */
  surface(p0, o = {}, variant = null) {
    const p = { ...p0 }; for (const k in o) if (o[k] !== undefined && k in p0) p[k] = o[k];
    if (o.wet !== undefined) p.wet = o.wet; if (o.sheltered) p.exposure = 0;
    const set = this.set(p.set, { size: o.size, seed: o.textureSeed }), grunge = this.set('grunge', { seed: 1 }), v = variant || this.variantFor(p, o), m = new SurfaceMaterial(v);
    m.texA = set.albedoHeight; m.texB = set.normalRough; m.texG = grunge.albedoHeight; m.texM = v.opts.micro ? this.set('micro_grain', { seed: 1 }).normalRough : grunge.normalRough; m.texE = o.art || null;
    this.fill(m, p, o, set); if (o.emissive !== undefined) { m.emissive = new THREE.Color(...linear(o.emissive)); m.emissiveIntensity = o.emissiveIntensity ?? 1; }
    return m;
  }
  fill(m, p, o, set) {
    const avg = AVERAGES[p.set] || { rgb: [.4, .4, .4], rough: .6, metal: 0, var: .02 }, sc = (o.scale ?? 1) * (p.scale && o.scale === undefined ? p.scale : 1), t = linear(p.tint), w = set.metres[0] * sc, h = set.metres[1] * sc, a = o.rotation || 0, sd = o.seed || 0, sss = p.lobe === 'sss';
    const mean = p.mean ?? 1, rgh = o.roughness, wc = linear(p.wearColor), dc = linear(p.dirtColor), us = o.uvSize || [1, 1], pomK = (LODS[o.lod] || LODS.near).pom;
    m.gv0.set(t[0], t[1], t[2], 1 / Math.max(.02, avg.rgb[0] * .2126 + avg.rgb[1] * .7152 + avg.rgb[2] * .0722));
    m.gv1.set(1 / w, 1 / h, p.pom * set.depth * sc, p.normal);
    // an explicit roughness re-centres the baked map and keeps its variation
    m.gv2.set(rgh !== undefined ? rgh / Math.max(.05, avg.rough) : p.rough, rgh !== undefined ? 0 : p.roughAdd, o.metalness ?? (p.aux === 'metal' ? 1 : p.metal), AUX[p.aux] ?? 0);
    m.gv3.set(p.wear, p.dirt, p.macro, p.vary);
    if (sss) { m.gv4.set(...linear(p.through), 0); m.gv5.set(p.power ?? 2, p.ambient ?? .2, p.dust, p.smudge); } else { m.gv4.set(wc[0], wc[1], wc[2], p.wearMetal); m.gv5.set(p.wearRough, p.wearHigh, p.dust, p.smudge); }
    m.gv6.set(Math.cos(a), Math.sin(a), p.tile === 'rows' ? p.rows : p.tile === 'cell' ? p.sym : p.rot, p.tile === 'rows' ? p.units : p.tile === 'cell' ? p.cols : p.hexScale);
    m.gv7.set(p.wet || 0, p.exposure, p.porosity, p.puddle);
    // whole tiles only, so courses and joints stay where the geometry expects them
    const ox = p.tile === 'none' ? hash(sd) * w * 4 : Math.floor(hash(sd) * 64) * w, oy = p.tile === 'none' ? hash(sd + 9) * h * 4 : Math.floor(hash(sd + 9) * 64) * h;
    m.gv8.set(sd ? ox : 0, sd ? oy : 0, p.micro, this.q.pomFar * Math.max(.6, Math.min(1.5, pomK || 1)));
    m.gv9.set(dc[0], dc[1], dc[2], p.cell);
    m.gv10.set(avg.var * p.bump, p.coat ?? 0, p.coatRough ?? 1, p.sheenRough ?? .5);
    m.gv11.set(us[0], us[1], p.traffic, 0);
    const sh = linear(sss ? p.radius : p.sheen, [0, 0, 0]); m.gv12.set(sh[0], sh[1], sh[2], p.lobe === 'aniso' ? p.aniso : p.base ?? .5);
    if (o.silhouette) m.gv14.set(...o.silhouette);
    if (p.extra) EXTRAS[p.extra].fill?.(m, p, o, this);
    // what CPU voxelisation and any fallback path see
    m.color.setRGB(...[0, 1, 2].map(i => Math.min(1, avg.rgb[i] * t[i] * mean)), THREE.LinearSRGBColorSpace); m.roughness = rgh ?? Math.min(1, avg.rough * p.rough + p.roughAdd); m.metalness = o.metalness ?? (p.aux === 'ao' ? p.metal : p.aux === 'metal' ? avg.metal : p.metal * (1 - avg.metal));
    m.userData.surface = p.id || p.set;
    if (p.lobe === 'coat') { m.clearcoat = p.coat; m.clearcoatRoughness = .1; } if (p.lobe === 'cloth') m.sheen = 1; if (p.lobe === 'aniso') m.anisotropy = p.aniso;
    if (sss) m.isMeshSSSNodeMaterial = true; // the light rig then evaluates shadows on the far side too
    return m;
  }
  /** Once a frame: moves water, flicker and LED content with the show. Optional, a free-running clock covers for it. */
  update(show) { drive(show); }
  // ---- shared bits ----
  get white() { return this.once('white', () => { const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; }); }
  /** Artwork by name: 'poster_hollow'.. as a stand-alone texture, 'glass_rose' | 'glass_reaper' | 'glass_raven' | 'glass_quarry' leaded windows. Also useful as gobos. */
  art(name) {
    return this.once('art:' + name, () => {
      const glass = name.startsWith('glass_'), s = this.q.art / (glass ? 2 : 4), ratio = glass ? GLASS_RATIO[name.slice(6)] ?? 1 : 1.5, c = document.createElement('canvas'); c.width = s; c.height = s * ratio; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = this.q.aniso; t.name = name; t.bytes = s * s * ratio * 4 * 4 / 3; if (glass) t.wrapS = t.wrapT = THREE.RepeatWrapping;
      this.task(async () => { await loadArtFonts(); const g = c.getContext('2d'); if (glass) paintGlass(g, name.slice(6), c.width, c.height); else { const n = name.replace('poster_', ''); if (!POSTERS.includes(n)) throw new Error('materials: no artwork ' + name); poster(g, n, 0, 0, c.width, c.height, { age: .3, seed: 3 }); } t.needsUpdate = true; await new Promise(f => setTimeout(f)); }); return t;
    });
  }
  // ---- bookkeeping ----
  stats() {
    const byRes = {}; let bytes = 0; for (const s of this.sets.values()) { bytes += s.bytes; byRes[s.size] = (byRes[s.size] || 0) + 1; } for (const v of this.shared.values()) bytes += v?.bytes || 0;
    return { tier: this.tier, materials: this.owned.size, variants: this.program.variants.size, sets: this.sets.size, setsBySize: byRes, megabytes: +(bytes / 1048576).toFixed(1), generateMs: Math.round(this.baker.stats.ms), compileMs: Math.round(this.baker.stats.compileMs) };
  }
  /** Drop materials and texture sets nothing uses any more, e.g. between venues. `keep`: an Object3D (its whole tree) or an iterable of materials. */
  trim(keep = []) {
    const live = new Set(); if (keep.isObject3D) keep.traverse(o => { for (const m of [o.material].flat()) if (m) live.add(m); }); else for (const m of keep) live.add(m);
    const used = new Set(); for (const o of live) for (const m of [o, o.layer]) if (m) for (const k of ['texA', 'texB', 'texG', 'texM', 'texE']) if (m[k]) used.add(m[k]);
    for (const [k, m] of this.cache) if (!live.has(m)) { this.cache.delete(k); this.owned.delete(m); m.dispose(); }
    for (const [k, s] of this.sets) if (!used.has(s.albedoHeight) && !used.has(s.normalRough) && s.id !== 'grunge' && s.id !== 'micro_grain') { this.baker.release(s); this.sets.delete(k); }
  }
  dispose() {
    this.disposed = true; clearTimeout(this.scheduled); this._decals?.dispose(); for (const m of this.owned) m.dispose(); for (const s of this.sets.values()) this.baker.release(s); for (const v of this.shared.values()) v?.dispose?.();
    this.owned.clear(); this.cache.clear(); this.sets.clear(); this.shared.clear(); this.baker.dispose();
  }
}
