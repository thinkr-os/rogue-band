// Volumetric clouds, raymarched into a sky map instead of the screen.
//
// The map is a stereographic dome centred on the zenith, so its resolution is highest and even along the horizon. A new keyframe is
// marched a few tiles per frame; the dome shows a blend of the last two, each re-projected along the wind to where its clouds are now.
// Camera cuts, which this game makes every few beats, therefore never lose history, and the cost per frame is constant and small.
import * as THREE from 'three/webgpu';
import { Break, Fn, If, Loop, clamp, dot, exp, float, floor, fract, int, max, min, mix, normalize, screenCoordinate, sin, smoothstep, sqrt, texture, texture3D, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { Pass, target, offscreen } from '../pass.js';
import { tileTexture } from '../noise.js';
import { phaseHG } from './lut.js';

const R = 6360, PI = Math.PI;                 // km
export const MAP_EDGE = 1.02;                 // the map reaches a little below the horizon
export const SHADOW_EXTENT = 14;              // km covered by the ground shadow map
const NO_CLOUD_KM = 60;

// ---- 3D noise, baked slice by slice on the GPU at load --------------------------------------------------------------
const hash33 = /*@__PURE__*/ Fn(([p]) => { const q = fract(p.mul(vec3(.1031, .1030, .0973))).toVar(); q.addAssign(dot(q, q.yxz.add(33.33))); return fract(q.xxy.add(q.yxx).mul(q.zyx)); }, { p: 'vec3', return: 'vec3' });
const perlin3 = /*@__PURE__*/ Fn(([p, period]) => {
  const i = floor(p).toVar(), f = fract(p).toVar(), u = f.mul(f).mul(f).mul(f.mul(f.mul(6).sub(15)).add(10)).toVar();
  const g = (x, y, z) => dot(hash33(i.add(vec3(x, y, z)).mod(period)).mul(2).sub(1), f.sub(vec3(x, y, z)));
  return mix(mix(mix(g(0, 0, 0), g(1, 0, 0), u.x), mix(g(0, 1, 0), g(1, 1, 0), u.x), u.y), mix(mix(g(0, 0, 1), g(1, 0, 1), u.x), mix(g(0, 1, 1), g(1, 1, 1), u.x), u.y), u.z);
}, { p: 'vec3', period: 'float', return: 'float' });
const worley3 = /*@__PURE__*/ Fn(([p, period]) => {
  const c = floor(p).toVar(), f = fract(p).toVar(), m = float(1).toVar();
  Loop({ start: int(-1), end: int(1), condition: '<=', name: 'x' }, { start: int(-1), end: int(1), condition: '<=', name: 'y' }, { start: int(-1), end: int(1), condition: '<=', name: 'z' }, ({ x, y, z }) => {
    const o = vec3(float(x), float(y), float(z)).toVar(), d = o.add(hash33(c.add(o).add(period).mod(period).add(17.3))).sub(f); m.assign(min(m, dot(d, d)));
  });
  return sqrt(m).oneMinus();
}, { p: 'vec3', period: 'float', return: 'float' });
const wfbm = (p, f) => worley3(p.mul(f), float(f)).mul(.625).add(worley3(p.mul(f * 2), float(f * 2)).mul(.25)).add(worley3(p.mul(f * 4), float(f * 4)).mul(.125));
const remap = (v, a, b, c, d) => c.add(v.sub(a).div(max(b.sub(a), 1e-4)).mul(d.sub(c)));
const remap01 = (v, a) => clamp(v.sub(a).div(max(float(1).sub(a), 1e-4)));

const volumes = new WeakMap();   // per renderer: baked once, survives venue changes
export function cloudVolumes(renderer, { base = 128, detail = 48 } = {}) {
  let v = volumes.get(renderer); if (v && v.size >= base) return v;
  const make = (n, node, name) => {
    const rt = new THREE.RenderTarget3D(n, n, n, { type: THREE.UnsignedByteType, format: THREE.RedFormat, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    const t = rt.texture; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.name = name; t.colorSpace = THREE.NoColorSpace;
    const z = uniform(0), pass = new Pass(name, node(vec3(uv(), z)));
    offscreen(renderer, () => { for (let i = 0; i < n; i++) { z.value = (i + .5) / n; pass.render(renderer, rt, { layer: i, clear: true }); } }); pass.dispose();
    return rt;
  };
  const shape = make(base, p => Fn(() => {
    const perlin = perlin3(p.mul(4), float(4)).add(perlin3(p.mul(8), float(8)).mul(.5)).add(perlin3(p.mul(16), float(16)).mul(.25)).add(perlin3(p.mul(32), float(32)).mul(.125)).mul(.75).add(.5).toVar();
    const w = wfbm(p, 4).toVar(), pw = remap(clamp(perlin), float(0), float(1), w, float(1)), low = wfbm(p.add(.37), 8);
    return vec4(clamp(remap(pw, low.mul(.62).oneMinus().negate().add(0), float(1), float(0), float(1)).mul(1.35).sub(.32)), 0, 0, 1);
  })(), 'Clouds / shape');
  const fine = make(detail, p => vec4(clamp(wfbm(p, 3)), 0, 0, 1), 'Clouds / detail');
  volumes.set(renderer, v = { size: base, shape, fine }); return v;
}

// ---- the cloud field ------------------------------------------------------------------------------------------------
/** The knobs weather presets turn. Altitudes in km. */
export const CLOUD_PARAMS = { coverage: .35, type: .8, base: 1.1, thick: 1.4, density: 1, erode: .55, soak: 0, rag: 0, scale: 1 };

function field(volumes, u, wind) {
  const shape = texture3D(volumes.shape.texture), fine = texture3D(volumes.fine.texture), sheet = texture(tileTexture());
  /** Density at p (km, y = altitude above ground, already corrected for curvature). detail 0 skips erosion. */
  return Fn(([p, detail]) => {
    const h = p.y.sub(u.base).div(u.thick).toVar(), out = float(0).toVar();
    If(h.greaterThan(0).and(h.lessThan(1)), () => {
      const q = vec3(p.x.sub(wind.x), p.y, p.z.sub(wind.y)).div(u.scale).toVar();
      // sheared by the wind: tops lean downwind
      q.x.subAssign(h.mul(.22)); q.z.subAssign(h.mul(.08));
      const cells = sheet.sample(q.xz.div(17)).level(0).toVar(), cell2 = sheet.sample(q.xz.div(6.1).add(.31)).level(0).g;
      // storm bases hang unevenly
      h.assign(h.sub(cells.a.mul(.5).add(cell2.mul(.5)).sub(.3).mul(u.rag)).div(u.rag.mul(-.4).add(1)).max(1e-3));
      const lump = cells.b.mul(.75).add(cell2.mul(.5)).sub(.12), broad = cells.g.mul(.65).add(cells.r.mul(.35));
      const local = clamp(mix(broad, lump, smoothstep(.2, .85, u.type)).sub(.5).mul(1.9).add(u.coverage.mul(1.9).sub(.62))).toVar();
      // flat bases, tops as tall as the updraft under them: sheets for type 0, towers for type 1
      const top = mix(float(.42), local.mul(1.05).add(.12), u.type), profile = smoothstep(0, mix(float(.12), float(.05), u.type), h).mul(smoothstep(top, top.mul(mix(float(.5), float(.32), u.type)), h)).toVar();
      const s = mix(shape.sample(q.mul(vec3(1 / 2.7, 1 / 2.2, 1 / 2.7))).level(0).r, 1, smoothstep(.92, 1, u.coverage).mul(.45));   // a closed deck has no holes
      const d = remap01(s.mul(profile), local.mul(.93).oneMinus()).mul(local.mul(.5).add(.5)).toVar();
      If(d.greaterThan(.001).and(detail.greaterThan(.01)), () => {
        const w = fine.sample(q.mul(vec3(2.3, 2.5, 2.3)).add(vec3(0, wind.z, 0))).level(0).r.toVar(), w2 = fine.sample(q.mul(vec3(7.9, 8.3, 7.9)).add(vec3(.3, wind.z.mul(2.2), .7))).level(0).r;
        const lumps = clamp(w.mul(.62).add(w2.mul(.38)).sub(.28).mul(1.9)).toVar(), curl = mix(lumps, lumps.oneMinus(), smoothstep(.06, .3, h));  // torn and wispy below, cauliflower above
        d.assign(remap01(d, curl.mul(u.erode).mul(detail).mul(smoothstep(.8, .12, d).mul(.75).add(.25)).mul(.92)));
      });
      d.assign(max(d, smoothstep(.93, 1, u.coverage).mul(.3).mul(smoothstep(.05, .2, h)).mul(smoothstep(.6, .4, h))));
      out.assign(smoothstep(0, .62, d).mul(u.density).mul(h.mul(.6).add(.55)));
    });
    return out;
  }, { p: 'vec3', detail: 'float', return: 'float' });
}
const SIGMA = 42;   // extinction per km at density 1

export class Clouds {
  /** size: map edge in texels. steps: samples along a horizontal ray. */
  constructor(renderer, { size = 2048, steps = 112, lightSteps = 6, tile = 256, shadowSize = 256, volume = 128 } = {}) {
    this.renderer = renderer; this.size = size; this.tile = tile; this.volumes = cloudVolumes(renderer, { base: volume });
    const make = i => ({ rt: target(size, size, { name: 'Clouds / key ' + i }), shadow: target(shadowSize, shadowSize, { type: THREE.HalfFloatType, format: THREE.RedFormat, name: 'Clouds / shadow ' + i }), wind: new THREE.Vector2(), color: new THREE.Vector3(), light: new THREE.Vector3(0, 1, 0) });
    [this.a, this.b, this.c] = [0, 1, 2].map(make);
    // uniforms of the keyframe being marched, frozen while its tiles render
    this.k = Object.fromEntries(Object.entries(CLOUD_PARAMS).map(([n, v]) => [n, uniform(v)]));
    this.kWind = uniform(new THREE.Vector3()); this.kLight = uniform(new THREE.Vector3(0, 1, 0)); this.kSeed = uniform(0);
    this.params = { ...CLOUD_PARAMS }; this.wind = new THREE.Vector2(); this.churn = 0;
    // what the dome reads
    this.mapA = texture(this.a.rt.texture); this.mapB = texture(this.b.rt.texture); this.shA = texture(this.a.shadow.texture); this.shB = texture(this.b.shadow.texture);
    this.u = { mix: uniform(0), driftA: uniform(new THREE.Vector2()), driftB: uniform(new THREE.Vector2()), litA: uniform(new THREE.Vector3()), litB: uniform(new THREE.Vector3()), height: uniform(1.6), shadow: uniform(1) };
    this.density = field(this.volumes, this.k, this.kWind);
    this.march = new Pass('cloud march', this.#march(steps, lightSteps)); this.shade = new Pass('cloud shadow', this.#shadow());
    this.tiles = []; const n = size / tile;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const near = v => { const lo = (v * tile / size) * 2 - 1, hi = ((v + 1) * tile / size) * 2 - 1; return lo > 0 ? lo : hi < 0 ? -hi : 0; }; if (Math.hypot(near(x), near(y)) * MAP_EDGE < 1.0) this.tiles.push([x * tile, y * tile, tile, tile]); }
    this.next = 0; this.credit = 0; this.primed = false;
  }

  #march(STEPS, LIGHT) {
    const { k, kLight, kWind, kSeed, density } = this, sheet = texture(tileTexture());
    return Fn(() => {
      const q = uv().mul(2).sub(1).mul(MAP_EDGE).toVar(), r2 = dot(q, q).toVar(), dir = vec3(q.x.mul(2), r2.oneMinus(), q.y.mul(2)).div(r2.add(1)).toVar();
      const res = vec4(0, 0, 1, NO_CLOUD_KM).toVar();
      If(r2.lessThan(1.035), () => {
        const mu = max(dir.y, .0015).toVar(), shell = hgt => { const b = mu.mul(R); return b.negate().add(sqrt(b.mul(b).add(hgt.mul(2 * R)).add(hgt.mul(hgt)))); };
        const t0 = shell(k.base).toVar(), t1 = min(shell(k.base.add(k.thick)), t0.add(26)).toVar();
        const fine = t1.sub(t0).div(mix(float(STEPS), float(STEPS * .55), smoothstep(.05, .7, mu))).toVar(), coarse = fine.mul(2.4).toVar();
        const pix = screenCoordinate.xy, noise = fract(sin(dot(floor(pix), vec2(12.9898, 78.233)).add(kSeed)).mul(43758.5453));
        const t = t0.add(fine.mul(noise)).toVar(), inside = float(0).toVar(), miss = float(0).toVar();
        const T = float(1).toVar(), S = float(0).toVar(), A = float(0).toVar(), D = float(0).toVar(), W = float(0).toVar();
        const cosT = dot(dir, kLight).toVar(), lod = smoothstep(26, 9, t0).toVar();
        const ph = [phaseHG(cosT, float(.72)).mul(.62).add(phaseHG(cosT, float(-.18)).mul(.38)).toVar(), phaseHG(cosT, float(.38)).mul(.65).add(phaseHG(cosT, float(-.1)).mul(.35)).toVar(), phaseHG(cosT, float(.12)).toVar()];
        const at = tt => vec3(dir.x.mul(tt), dir.y.mul(tt).add(dir.x.mul(dir.x).add(dir.z.mul(dir.z)).mul(tt).mul(tt).div(2 * R)), dir.z.mul(tt));
        Loop(STEPS, () => {
          If(t.greaterThan(t1).or(T.lessThan(.012)), () => { Break(); });
          const p = at(t).toVar(), d = density(p, lod).toVar();
          If(d.greaterThan(.002), () => {
            If(inside.lessThan(.5), () => { inside.assign(1); miss.assign(0); t.subAssign(coarse.sub(fine)); }).Else(() => {
              miss.assign(0); const tau = float(0).toVar(), prev = float(0).toVar(), h = p.y.sub(k.base).div(k.thick).toVar();
              for (let i = 0; i < LIGHT; i++) { const s = .03 * Math.pow(1.95, i), mid = s * .7; tau.addAssign(density(p.add(kLight.mul(mid)), i < 3 ? lod : float(0)).mul(i ? s - .03 * Math.pow(1.95, i - 1) : s)); }
              tau.mulAssign(SIGMA); prev.assign(d.mul(SIGMA));
              // three octaves of multiple scattering: each travels further and forgets its direction
              const lit = exp(tau.negate()).mul(ph[0]).add(exp(tau.mul(-.38)).mul(ph[1]).mul(.62)).add(exp(tau.mul(-.13)).mul(ph[2]).mul(.42));
              const powder = mix(exp(prev.mul(-.16)).oneMinus().mul(.75).add(.25), 1, smoothstep(-.2, .75, cosT));
              const over = density(p.add(vec3(0, k.thick.mul(.17), 0)), lod).add(density(p.add(vec3(0, k.thick.mul(.42), 0)), float(0)).mul(1.6)).mul(k.thick);
              // how much cloud is piled on top here: what gives a storm its bruised, lumpy underside
              const at2 = p.xz.sub(kWind.xy).toVar(), pile = smoothstep(.3, .72, sheet.sample(at2.div(11.3)).level(0).b.mul(.5).add(sheet.sample(at2.div(4.7).add(d.mul(.05))).level(0).g.mul(.34)).add(sheet.sample(at2.div(1.9)).level(0).a.mul(.2)));
              const soak = exp(k.soak.mul(h.oneMinus().mul(.45).add(pile.mul(2.3))).mul(-1)), sky = exp(over.mul(-1.15)).mul(.62).add(h.mul(.2)).add(.18).mul(exp(d.mul(-1.4)).mul(.35).add(.65)).mul(soak);
              const step = exp(prev.mul(fine).negate()).toVar(), gain = T.mul(step.oneMinus()).toVar();
              S.addAssign(lit.mul(powder).mul(soak).mul(gain)); A.addAssign(sky.mul(gain)); D.addAssign(t.mul(gain)); W.addAssign(gain); T.mulAssign(step);
              t.addAssign(fine);
            });
          }).Else(() => { miss.addAssign(1); If(miss.greaterThan(5), () => inside.assign(0)); t.addAssign(inside.greaterThan(.5).select(fine, coarse)); });
        });
        T.assign(clamp(T.sub(.012).div(.988)));
        res.assign(vec4(S, A, T, W.greaterThan(1e-3).select(D.div(max(W, 1e-3)), t0.add(k.thick.mul(.4)))));
      });
      return res;
    })();
  }

  #shadow() {
    const { k, kLight, density } = this, N = 14;
    return Fn(() => {
      const g = uv().sub(.5).mul(SHADOW_EXTENT).toVar(), l = vec3(kLight.x, max(kLight.y, .09), kLight.z).toVar(), tau = float(0).toVar(), ds = k.thick.div(l.y).div(N).toVar();
      Loop(N, ({ i }) => { const s = k.base.div(l.y).add(ds.mul(float(i).add(.5))); tau.addAssign(density(vec3(g.x, 0, g.y).add(l.mul(s)), float(.4)).mul(min(ds, .5))); });
      return vec4(exp(tau.mul(-SIGMA * .55)).mul(.93).add(exp(tau.mul(-SIGMA * .06)).mul(.07)), 0, 0, 1);
    })();
  }

  #freeze(state) {
    const { c } = this; for (const n in this.params) this.k[n].value = this.params[n];
    c.wind.copy(this.wind); c.light.copy(state.dir); c.color.copy(state.color);
    this.kWind.value.set(c.wind.x, c.wind.y, this.churn); this.kLight.value.copy(c.light); this.kSeed.value = (this.kSeed.value + 1.618) % 61;
    this.shade.render(this.renderer, c.shadow); this.next = 0;
  }
  #rotate() {
    [this.a, this.b, this.c] = [this.b, this.c, this.a];
    this.mapA.value = this.a.rt.texture; this.mapB.value = this.b.rt.texture; this.shA.value = this.a.shadow.texture; this.shB.value = this.b.shadow.texture;
  }
  /**
   * light: {dir: Vector3, color: Vector3 (irradiance at cloud height)}. wind: km travelled. budget: tiles this frame.
   * The light colour of a keyframe stays live unless its light changed hands between sun and moon.
   */
  update(light, wind, dt, seconds = .55) {
    this.wind.copy(wind); this.churn += dt * .0035;
    if (!this.primed) this.prime(light);
    this.credit = Math.min(6, this.credit + this.tiles.length * dt / seconds);
    while (this.credit >= 1) {
      this.credit -= 1; if (this.next >= this.tiles.length) { this.#rotate(); this.#freeze(light); }
      this.march.render(this.renderer, this.c.rt, { rect: this.tiles[this.next++] });
    }
    const u = this.u; u.mix.value = Math.min(1, (this.next + this.credit) / this.tiles.length);
    u.driftA.value.subVectors(this.wind, this.a.wind); u.driftB.value.subVectors(this.wind, this.b.wind); u.height.value = this.params.base + this.params.thick * .4;
    for (const [key, out] of [[this.a, u.litA.value], [this.b, u.litB.value]]) { if (key.light.dot(light.dir) > .9) key.color.copy(light.color); out.copy(key.color); }
  }
  /** March everything now: at load and on hard cuts. */
  prime(light) {
    for (let i = 0; i < 2; i++) { this.#freeze(light); this.march.render(this.renderer, this.c.rt, { clear: true }); this.#rotate(); }
    this.#freeze(light); this.primed = true; this.credit = 0;
  }

  // ---- reading ----
  #key(map, dir, drift) {
    const mu = max(dir.y, 0), b = mu.mul(R), t = b.negate().add(sqrt(b.mul(b).add(this.u.height.mul(2 * R))));
    const p = normalize(vec3(dir.x.mul(t).sub(drift.x), dir.y.mul(t), dir.z.mul(t).sub(drift.y)));
    return map.sample(p.xz.div(p.y.add(1)).div(MAP_EDGE).mul(.5).add(.5)).level(0);
  }
  /** {lit: vec3 sunlight scattered (coloured), sky: ambient scatter, T: transmittance, km: distance} along dir. */
  sample(dir) {
    const { mix: m, driftA, driftB, litA, litB } = this.u, f = m.mul(m).mul(m.mul(-2).add(3)).toVar(), a = this.#key(this.mapA, dir, driftA).toVar(), b = this.#key(this.mapB, dir, driftB).toVar();
    return { lit: mix(litA.mul(a.x), litB.mul(b.x), f), sky: mix(a.y, b.y, f), T: mix(a.z, b.z, f), km: mix(a.w, b.w, f) };
  }
  /** Direct light left at a world position (metres). */
  shadowAt(p) {
    const g = p.xz.mul(.001), s = (map, drift) => map.sample(g.sub(drift).div(SHADOW_EXTENT).add(.5)).level(0).r;
    return mix(1, mix(s(this.shA, this.u.driftA), s(this.shB, this.u.driftB), this.u.mix), this.u.shadow);
  }
  dispose() { for (const k of [this.a, this.b, this.c]) { k.rt.dispose(); k.shadow.dispose(); } this.march.dispose(); this.shade.dispose(); }
}
