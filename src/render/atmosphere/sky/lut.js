// Physically based clear sky (Hillaire 2020). Transmittance and multiple scattering come from the CPU tables in physics.js,
// the sky-view table is integrated here for the sun and the moon together whenever they move.
import * as THREE from 'three/webgpu';
import { Fn, Loop, asin, atan, clamp, cos, dot, exp, float, length, max, normalize, pow, sin, smoothstep, sqrt, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { ATM, T_W, T_H, MS_N, transmittanceTable, multiScatterTable } from './physics.js';
import { Pass, target } from '../pass.js';

const { ground: Rg, top: Rt } = ATM, H = Math.sqrt(Rt * Rt - Rg * Rg), PI = Math.PI;
export const BETA_R = /*@__PURE__*/ vec3(...ATM.rayleigh), BETA_O = /*@__PURE__*/ vec3(...ATM.ozone);

function tableTexture(data, w, h, name) {
  const half = new Uint16Array(data.length); for (let i = 0; i < data.length; i++) half[i] = THREE.DataUtils.toHalfFloat(data[i]);
  const t = new THREE.DataTexture(half, w, h, THREE.RGBAFormat, THREE.HalfFloatType); t.magFilter = t.minFilter = THREE.LinearFilter; t.name = name; t.needsUpdate = true; return t;
}
let tables = null;
const getTables = () => tables ??= { T: tableTexture(transmittanceTable(), T_W, T_H, 'Sky / transmittance'), MS: tableTexture(multiScatterTable(), MS_N, MS_N, 'Sky / multiple scattering') };

/** Light surviving from space to altitude h (km) at zenith cosine mu, including the planet's soft shadow edge. */
export const sunTransmittance = /*@__PURE__*/ Fn(([h, mu]) => {
  const r = max(h, 0).add(Rg).toVar(), rho = sqrt(max(r.mul(r).sub(Rg * Rg), 0)).toVar(), d = max(0, r.mul(mu).negate().add(sqrt(max(0, r.mul(r).mul(mu.mul(mu).sub(1)).add(Rt * Rt)))));
  const dMin = r.negate().add(Rt).toVar(), x = d.sub(dMin).div(rho.add(H).sub(dMin)), y = rho.div(H);
  const t = texture(getTables().T, vec2(x.mul((T_W - 1) / T_W).add(.5 / T_W), y.mul((T_H - 1) / T_H).add(.5 / T_H)), 0).rgb;
  const dip = sqrt(max(0, float(1).sub(float(Rg).div(r).pow2()))).negate();
  return t.mul(smoothstep(-.0047, .0047, mu.sub(dip)));
}, { h: 'float', mu: 'float', return: 'vec3' });

export const phaseRayleigh = c => c.mul(c).add(1).mul(3 / (16 * PI));
export const phaseMie = (c, g = ATM.mieG) => c.mul(c).add(1).mul(3 / (8 * PI) * (1 - g * g) / (2 + g * g)).div(pow(float(1 + g * g).sub(c.mul(2 * g)), 1.5));
/** Henyey-Greenstein with a node g. */
export const phaseHG = (c, g) => g.mul(g).oneMinus().div(pow(g.mul(g).add(1).sub(c.mul(g).mul(2)), 1.5)).mul(1 / (4 * PI));

/** World direction <-> sky-view uv. Half the rows sit within 11 degrees of the horizon. */
export const dirToSkyUV = /*@__PURE__*/ Fn(([d]) => {
  const el = asin(clamp(d.y, -1, 1)).div(PI / 2).toVar(), s = sqrt(el.abs()).mul(.5);
  return vec2(atan(d.z, d.x).div(2 * PI).add(.5), el.greaterThanEqual(0).select(s.add(.5), float(.5).sub(s)));
}, { d: 'vec3', return: 'vec2' });
const skyUVToDir = q => { const az = q.x.sub(.5).mul(2 * PI), s = q.y.mul(2).sub(1), el = s.mul(s.abs()).mul(PI / 2); return vec3(cos(el).mul(cos(az)), sin(el), cos(el).mul(sin(az))); };

export class SkyLUT {
  constructor(renderer, { width = 256, height = 160, steps = 28 } = {}) {
    this.renderer = renderer;
    this.u = { sunDir: uniform(new THREE.Vector3(0, 1, 0)), moonDir: uniform(new THREE.Vector3(0, 1, 0)), sunE: uniform(new THREE.Vector3()), moonE: uniform(new THREE.Vector3()), glow: uniform(new THREE.Vector3()), haze: uniform(1) };
    this.rt = target(width, height, { wrap: THREE.RepeatWrapping, wrapT: THREE.ClampToEdgeWrapping, name: 'Sky / view' });
    this.map = texture(this.rt.texture);
    this.pass = new Pass('sky view', this.#integrate(steps)); this.dirty = true;
  }
  #integrate(STEPS) {
    const { sunDir, moonDir, sunE, moonE, glow, haze } = this.u, { MS } = getTables();
    return Fn(() => {
      const d = skyUVToDir(uv()).toVar(), r0 = float(Rg + .06).toVar(), mu = d.y.toVar();
      const toTop = r0.mul(mu).negate().add(sqrt(max(0, r0.mul(r0).mul(mu.mul(mu).sub(1)).add(Rt * Rt)))), dg = r0.mul(r0).mul(mu.mul(mu).sub(1)).add(Rg * Rg).toVar();
      const toGround = r0.mul(mu).negate().sub(sqrt(max(0, dg))), hit = mu.lessThan(0).and(dg.greaterThan(0)), len = hit.select(max(0, toGround), toTop).toVar();
      const L = vec3(0).toVar(), tr = vec3(1).toVar();
      const nuS = dot(d, sunDir), nuM = dot(d, moonDir), rS = phaseRayleigh(nuS).toVar(), rM = phaseRayleigh(nuM).toVar(), mS = phaseMie(nuS).toVar(), mM = phaseMie(nuM).toVar();
      const inscatter = (dir, E, pR, pM, p, pr, h, R, M) => { const m = dot(p, dir).div(pr).toVar(), ms = texture(MS, vec2(m.mul(.5).add(.5), h.div(Rt - Rg)).mul((MS_N - 1) / MS_N).add(.5 / MS_N), 0).rgb; return R.mul(pR).add(M.mul(pM)).mul(sunTransmittance(h, m)).add(R.add(M).mul(ms)).mul(E); };
      Loop(STEPS, ({ i }) => {
        const a = float(i).div(STEPS).toVar(), b = float(i).add(1).div(STEPS).toVar(), t = len.mul(a.mul(a).add(b.mul(b)).mul(.5)), dt = len.mul(b.mul(b).sub(a.mul(a))).toVar();
        const p = vec3(d.x.mul(t), r0.add(mu.mul(t)), d.z.mul(t)).toVar(), pr = length(p).toVar(), h = max(0, pr.sub(Rg)).toVar();
        const dR = exp(h.div(-ATM.rayleighH)), dM = exp(h.div(-ATM.mieH)).mul(haze).toVar(), dO = max(0, float(1).sub(h.sub(ATM.ozoneMid).abs().div(ATM.ozoneHalf)));
        const R = BETA_R.mul(dR).toVar(), M = vec3(dM.mul(ATM.mieScatter)).toVar(), ex = R.add(dM.mul(ATM.mieExtinct)).add(BETA_O.mul(dO)).max(1e-7).toVar(), st = exp(ex.mul(dt).negate()).toVar();
        const S = inscatter(sunDir, sunE, rS, mS, p, pr, h, R, M).add(inscatter(moonDir, moonE, rM, mM, p, pr, h, R, M));
        L.addAssign(tr.mul(S).mul(st.oneMinus()).div(ex)); tr.mulAssign(st);
      });
      L.addAssign(glow.mul(exp(max(0, mu).mul(-7)).mul(1.7).add(.6)).mul(hit.select(0, 1)));
      return vec4(L, 1);
    })();
  }
  /** Clear-sky radiance along unit direction d. */
  radiance(d) { return this.map.sample(dirToSkyUV(d)).level(0).rgb; }
  /** Same, but directions below the horizon read the horizon: what fog at a distance fades to. */
  haze(d) { return this.radiance(normalize(vec3(d.x, max(d.y, .012), d.z))); }
  update() { if (this.dirty) { this.pass.render(this.renderer, this.rt); this.dirty = false; } }
  dispose() { this.rt.dispose(); this.pass.dispose(); }
}
