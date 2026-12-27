// The sea from a cliff. A wind-sea spectrum of a few hundred waves is summed into tiling displacement and slope maps each frame (three scales),
// a camera-centred disc reaches the true curved horizon, and slope variance lost to distance comes back as roughness, so glitter stretches
// to the horizon the way it does in photographs instead of aliasing.
import * as THREE from 'three/webgpu';
import { Fn, If, Loop, abs, cameraPosition, clamp, cos, dot, exp, float, ivec2, length, max, mix, normalize, outputStruct, positionLocal, positionPrevious, pow, property, reflect, sin, smoothstep, sqrt, texture, textureLoad, uniform, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import { rng } from '../../../core/rng.js';
import { Pass, target } from '../pass.js';
import { tileTexture } from '../noise.js';
import { WEATHER, SKY, WIND, rainRipples, tuck } from '../shared.js';

const G = 9.81, TWO_PI = Math.PI * 2;
const SCALES = [{ L: 331, lo: 7, hi: 165, chop: 1.15 }, { L: 47, lo: 1.1, hi: 9, chop: .95 }, { L: 7.7, lo: .13, hi: 1.4, chop: .6 }];

/** Statistical sea: random waves drawn from a Phillips spectrum, snapped to vectors that tile. */
class Cascade {
  constructor(i, { size, waves }) {
    const s = this.s = SCALES[i], r = rng(400 + i); this.n = waves; this.data = new Float32Array(waves * 2 * 4); this.spec = [];
    for (let w = 0; w < waves; w++) {
      const f = (w + r()) / waves, k0 = TWO_PI / s.hi * Math.pow(s.hi / s.lo, f), dk = k0 * Math.log(s.hi / s.lo) / waves; let u; do u = r.range(-1, 1); while (r() > Math.pow(Math.cos(u * Math.PI / 2), i === 0 ? 3 : 1.6));
      const a = u * (i === 0 ? 1.15 : 1.5), kx = Math.round(Math.sin(a) * k0 * s.L / TWO_PI), kz = Math.round(Math.cos(a) * k0 * s.L / TWO_PI) || 1, k = Math.hypot(kx, kz) * TWO_PI / s.L;
      this.spec.push({ k, dk, spread: Math.cos(a) }); this.data.set([kx * TWO_PI / s.L, kz * TWO_PI / s.L, 0, r() * TWO_PI, Math.sqrt(G * k), 0, 0, 0], w * 8);
    }
    this.tex = new THREE.DataTexture(this.data, 2, waves, THREE.RGBAFormat, THREE.FloatType); this.tex.name = 'Ocean / waves ' + i; this.time = uniform(0); this.dt = uniform(.016); this.breaking = uniform(.5); this.wind = -1; this.variance = 0;
    const make = () => { const t = target(size, size, { count: 2, wrap: THREE.RepeatWrapping, name: 'Ocean / ' + i }); const m = t.textures[1]; m.generateMipmaps = true; m.minFilter = THREE.LinearMipmapLinearFilter; m.anisotropy = 8; return t; };
    this.a = make(); this.b = make(); this.disp = texture(this.a.textures[0]); this.prev = texture(this.b.textures[0]); this.slope = texture(this.a.textures[1]); this.history = texture(this.b.textures[0]);
    this.pass = new Pass('ocean ' + i, this.#sum()); this.setWind(8);
  }
  setWind(U) {
    if (Math.abs(U - this.wind) < .05) return; this.wind = U; const Lw = U * U / G, d = this.data; let m = 0;
    this.spec.forEach(({ k, dk }, i) => { const S = .0081 / 2 * Math.pow(k, -3) * Math.exp(-1.1 / (k * Lw) ** 2) * (k > 1.2 ? Math.pow(k / 1.2, .25) : 1), a = Math.sqrt(2 * S * dk) * 1.05; d[i * 8 + 2] = a; m += (a * k) ** 2 / 2; }); this.variance = m; this.tex.needsUpdate = true;
  }
  #sum() {
    const { s, n, tex, time, dt, breaking, history } = this, slopes = property('vec4', 'oceanSlopes');
    const shape = Fn(() => {
      const p = uv().mul(s.L).toVar(), D = vec3(0).toVar(), sl = vec2(0).toVar(), J = vec3(0).toVar();
      Loop(n, ({ i }) => {
        const w = textureLoad(tex, ivec2(0, i)).toVar(), o = textureLoad(tex, ivec2(1, i)).x, th = dot(w.xy, p).sub(o.mul(time)).add(w.w).toVar(), c = cos(th).toVar(), q = sin(th).toVar(), k = length(w.xy).toVar(), d = w.xy.div(k).toVar();
        D.addAssign(vec3(d.x.mul(q).negate(), c, d.y.mul(q).negate()).mul(w.z)); sl.subAssign(w.xy.mul(w.z.mul(q))); J.subAssign(vec3(d.x.mul(w.x), d.y.mul(w.y), d.x.mul(w.y)).mul(w.z.mul(c)));
      });
      const jx = J.x.mul(s.chop).add(1).toVar(), jz = J.y.mul(s.chop).add(1).toVar(), jac = jx.mul(jz).sub(J.z.mul(s.chop).pow2()).toVar();
      const slope = vec2(sl.x.div(max(jx, .35)), sl.y.div(max(jz, .35))).toVar(), old = history.sample(uv()).level(0).w, born = smoothstep(breaking, breaking.sub(.22), jac);
      slopes.assign(vec4(slope, slope.mul(slope)));   // r188 drops writes that only feed a property, hence the 1e-9 below
      return vec4(D.x.mul(s.chop), D.y.add(sl.x.mul(1e-9)), D.z.mul(s.chop), max(born, old.mul(exp(dt.mul(-.42)))));
    })();
    return outputStruct(shape, slopes);
  }
  render(renderer, t, dt) {
    [this.a, this.b] = [this.b, this.a]; this.history.value = this.b.textures[0]; this.disp.value = this.a.textures[0]; this.prev.value = this.b.textures[0]; this.slope.value = this.a.textures[1];
    this.time.value = t; this.dt.value = dt; this.pass.render(renderer, this.a);
  }
  dispose() { this.a.dispose(); this.b.dispose(); this.tex.dispose(); this.pass.dispose(); }
}

export class Ocean {
  /**
   * shore(x, z): metres of open water around a point near the coast. fog/env/clouds come from the atmosphere.
   * still: a sheltered bay, where the wind only ever raises ripples. mirror: a planar mirror from engine.mirrors at this level, so hills and cliffs stand on their heads in it.
   */
  constructor(atm, { level = -36, shore = null, cascades = 3, size = 256, waves = 72, mesh = 1, reach = 470, still = false, mirror = null } = {}) {
    this.atm = atm; this.still = still; this.planar = mirror; this.level = level; this.reach = reach; this.eye = uniform(new THREE.Vector3()); this.cascades = Array.from({ length: cascades }, (_, i) => new Cascade(i, { size, waves })); this.frame = 0; this.acc = cascades > 0 ? new Array(cascades).fill(0) : [];
    this.calm = uniform(still ? .5 : 1); this.shoreTex = shore ? bakeShore(shore, reach) : null; this.plain = mesh < .7;
    // rings grow with distance; the last one lies past the horizon
    const rings = Math.round(230 * mesh), seg = Math.round(300 * mesh), pos = new Float32Array(((rings + 1) * seg) * 3), idx = []; for (let r = 0; r <= rings; r++) { const t = r / rings, R = 260 * t * t + 27500 * Math.pow(t, 7.5) + (r ? .5 : 0); for (let s = 0; s < seg; s++) { const a = (s + (r & 1) * .5) / seg * TWO_PI, k = (r * seg + s) * 3; pos[k] = Math.cos(a) * R; pos[k + 2] = Math.sin(a) * R; if (r < rings) { const n = (s + 1) % seg, p = r * seg, q = p + seg; if (r & 1) idx.push(p + s, p + n, q + n, p + s, q + n, q + s); else idx.push(p + s, p + n, q + s, p + n, q + n, q + s); } } }
    const g = this.geometry = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    this.material = this.#material(); this.mesh = new THREE.Mesh(g, this.material); this.mesh.name = 'Ocean'; this.mesh.frustumCulled = false; this.mesh.renderOrder = 5; this.mesh.castShadow = false; this.mesh.receiveShadow = false; this.mesh.userData.noGI = true;
  }
  #material() {
    const { atm, cascades: C } = this, m = new THREE.NodeMaterial(); m.name = 'Atmosphere / ocean'; m.lights = false; m.side = THREE.DoubleSide;
    const vWorld = varying(vec3(0), 'v_oceanWorld'), vDisp = varying(vec4(0), 'v_oceanDisp');
    const wave = (xz, r, key) => { let d = vec3(0); C.forEach((c, i) => { if (i < 2) d = d.add(c[key].sample(xz.div(c.s.L)).level(0).xyz.mul(smoothstep(c.s.L * (i ? 7 : 11), c.s.L * (i ? 2 : 2.5), r))); }); return d; };
    const shape = (xz, r, key) => { const d = wave(xz, r, key).mul(this.calm); return vec3(xz.x.add(d.x), d.y.add(this.level).sub(r.mul(r).div(2 * 6371000)), xz.y.add(d.z)); };
    m.positionNode = Fn(() => {
      const eye = this.eye, xz = positionLocal.xz.add(eye.xz).toVar(), r = length(positionLocal.xz).toVar(), w = shape(xz, r, 'disp').toVar();
      vWorld.assign(w); vDisp.assign(vec4(xz, r, w.y.sub(this.level)));
      positionPrevious.assign(tuck(shape(xz, r, 'prev'))); return tuck(w);
    })();
    m.colorNode = Fn(() => {
      const xz = vDisp.xy, W = vWorld, v = cameraPosition.sub(W).toVar(), dist = length(v).toVar(), V = v.div(dist).toVar(), sl = vec2(0).toVar(), s2 = vec2(0).toVar(), mean2 = vec2(0).toVar(), foam = float(0).toVar();
      C.forEach((c, i) => { const q = xz.div(c.s.L), t = c.slope.sample(q).toVar(), k = i === 2 ? smoothstep(420, 120, dist).mul(.6).add(.4) : float(1); sl.addAssign(t.xy.mul(k)); s2.addAssign(t.zw.mul(k)); mean2.addAssign(t.xy.mul(t.xy).mul(k)); if (i < 2) foam.addAssign(c.disp.sample(q).level(clamp(dist.div(i ? 180 : 900), 0, 3)).w.mul(i ? .55 : 1)); });
      const lost = max(s2.sub(mean2), 0).toVar();   // slope variance hidden inside this pixel
      const gust = texture(tileTexture(), W.xz.sub(WIND.offset).div(620)).r.sub(.5).mul(.9).toVar(); sl.mulAssign(gust.mul(.8).add(1).mul(this.calm)); lost.mulAssign(gust.add(1));
      If(WEATHER.rain.greaterThan(.002).and(dist.lessThan(70)), () => { sl.addAssign(rainRipples(W.xz, WEATHER.rain).mul(smoothstep(70, 25, dist))); }); lost.addAssign(WEATHER.rain.mul(.006));
      const N = normalize(vec3(sl.x.negate(), 1, sl.y.negate())).toVar(), nv = max(dot(N, V), .02).toVar(), sigma = sqrt(lost.x.add(lost.y).add(.00035)).toVar();
      // Bruneton's fit for the mean Fresnel of a rough sea
      const F = pow(nv.oneMinus(), exp(sigma.mul(-2.69)).mul(5)).div(pow(sigma, 1.5).mul(22.7).add(1)).mul(.98).add(.02).clamp().toVar();
      const Rf = reflect(V.negate(), N).toVar(); Rf.y.assign(max(Rf.y.abs(), .012).add(sigma.mul(.22))); const R = normalize(Rf).toVar();
      const M = this.planar, image = () => { // a facet that leans toward you shows what stands higher: slopes along the view stretch the picture, slopes across it hardly move it
        const c = M.matrix.mul(vec4(W.x, this.level, W.z, 1)), f = normalize(v.xz), along = dot(sl, f), across = sl.x.mul(f.y).sub(sl.y.mul(f.x)); return M.node.sample(c.xy.div(c.w).add(vec2(across.mul(V.y.mul(1.2).add(.04)), along.mul(.9))).clamp(.002, .998)).level(clamp(sigma.mul(12), 0, 2.5)).rgb;
      };
      const mirror = (M ? image() : atm.env.reflect(R, clamp(sigma.mul(11).add(.6), .6, 4.2))).toVar();
      const L = SKY.keyDir, E = vec3(SKY.keyColor).mul(atm.clouds.shadowAt(W)).toVar(), H = normalize(L.add(V)).toVar(), a2 = lost.x.add(lost.y).mul(.5).add(.00022).toVar();
      const h = H.y.max(.05), hs = vec2(H.x, H.z).div(h).add(sl).toVar();   // slope a facet needs to mirror the sun, relative to the visible one
      const D = exp(dot(hs, hs).div(a2.mul(2)).negate()).div(a2.mul(TWO_PI).mul(h.pow(4))), glint = D.mul(F.mul(.4).add(.03)).div(nv.mul(4).max(.12)).mul(smoothstep(-.01, .03, L.y)).min(14);
      const suv = W.xz.div(this.reach).add(.5), rim = max(abs(suv.x.sub(.5)), abs(suv.y.sub(.5))), surf = (this.shoreTex ? mix(this.shoreTex.sample(suv).level(0).r.mul(60), 60, smoothstep(.46, .495, rim)) : float(60)).toVar(), shallow = exp(surf.mul(-.075)).toVar();
      const body = this.still ? vec3(.0075, .0125, .0115) : mix(vec3(.0035, .017, .026), vec3(.012, .06, .058), shallow.mul(.85)), down = vec3(SKY.ambient).add(E.mul(max(L.y, 0)).div(Math.PI)).toVar();
      const crest = smoothstep(.1, 2.6, vDisp.w).mul(smoothstep(900, 150, dist)), back = pow(max(dot(normalize(vec3(L.x, 0, L.z)), V.negate()), 0), 3), through = vec3(.012, .1, .078).mul(E).mul(crest.mul(back.mul(1.4).add(.12))).mul(N.y.oneMinus().mul(3).add(.35));
      const water = body.mul(down).mul(1.6).add(through).mul(F.oneMinus());
      // foam: whitecaps that streak downwind, and surf that runs at the rock in pulses and drains back as lace
      const T = tileTexture(), fp = W.xz.add(sl.mul(1.3)), web = texture(T, fp.div(9.7)).b.mul(.5).add(texture(T, fp.div(3.3).sub(WIND.offset.div(90))).b.mul(.35)).add(this.plain ? .075 : texture(T, fp.div(1.3)).a.mul(.15)).toVar(), patchy = texture(T, W.xz.div(47).add(WEATHER.time.mul(.004))).g.toVar();
      const beat = WEATHER.time.mul(.42).add(patchy.mul(11)), run = pow(sin(beat.add(surf.mul(.42))).mul(.5).add(.5), 3).mul(exp(surf.mul(-.1))), swash = smoothstep(3.4, .3, surf.add(sin(beat.mul(1.7)).mul(.9))), wash = this.shoreTex ? max(exp(surf.mul(-.55)).mul(.62), swash.mul(.9)).add(run.mul(.62)).add(exp(surf.mul(-.14)).mul(patchy).mul(.42)).mul(smoothstep(46, 20, surf)) : float(0);
      const cover = clamp(foam.mul(.9).add(wash), 0, .96).toVar(), edge = cover.oneMinus().mul(.62).add(.12), white = smoothstep(edge, edge.add(.34), web).mul(smoothstep(0, .08, cover)).mul(mix(float(1), float(.62), smoothstep(200, 2500, dist))).toVar();
      const froth = vec3(.62, .66, .66).mul(web.mul(.5).add(.6)).mul(down).mul(N.y.mul(.3).add(.7));
      const col = mix(mirror.mul(F).add(water).add(E.mul(glint)), froth, white.mul(.88)).toVar();
      return vec4(col, 1);
    })();
    return m;
  }
  update(show, dt, camera) {
    if (!camera) return; const W = this.atm.weather, U = this.still ? 1.5 + W.wind * .1 : 5.5 + 11.5 * W.now.swell + (W.wind - W.now.wind) * .3; this.frame++; camera.getWorldPosition(this.eye.value);
    const halve = dt < 1 / 40;   // each scale is refreshed every other frame, the scales in turn: from a cliff nobody sees a wave step
    this.cascades.forEach((c, i) => { c.setWind(U); c.breaking.value = .74 - .12 * (1 - W.now.swell); this.acc[i] += dt; if (!halve || ((this.frame + i) & 1) === 0 || this.frame < 3) { c.render(this.atm.renderer, WEATHER.time.value, this.acc[i]); this.acc[i] = 0; } });
  }
  dispose() { this.cascades.forEach(c => c.dispose()); this.geometry.dispose(); this.material.dispose(); }
}
function bakeShore(fn, reach) {
  const N = 256, d = new Uint8Array(N * N); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) d[j * N + i] = Math.min(255, fn(((i + .5) / N - .5) * reach, ((j + .5) / N - .5) * reach) / 60 * 255);
  const t = new THREE.DataTexture(d, N, N, THREE.RedFormat); t.magFilter = t.minFilter = THREE.LinearFilter; t.name = 'Ocean / shore'; t.needsUpdate = true; return texture(t);
}
