// Air between the camera and things: wavelength-dependent aerial perspective plus an exponential height fog, both coloured by the sky behind them.
import * as THREE from 'three/webgpu';
import { Fn, cameraPosition, dot, exp, float, length, max, mix, output, positionWorld, select, smoothstep, texture, uniform, vec4 } from 'three/tsl';
import { BETA_R, phaseHG } from './sky/lut.js';
import { ATM } from './sky/physics.js';
import { WEATHER, WIND, untuck } from './shared.js';
import { tileTexture } from './noise.js';

export class Fog {
  constructor({ sky, u, shadow = null }) {
    this.sky = sky; this.s = u; this.shadow = shadow;
    this.u = { density: uniform(.0004), height: uniform(9), base: uniform(0), air: uniform(1), glow: uniform(1), drift: uniform(.5) };  // density per metre at `base` metres, `height` = e-folding metres
    this.node = this.#sceneNode();
  }
  /** Colour the air scatters toward the eye when looking along dir. */
  color(dir) {
    const { s, u } = this, base = mix(this.sky.haze(dir), s.gloomColor, s.gloom.mul(.92));
    const nu = dot(dir, s.keyDir);
    const sun = this.beam.mul(phaseHG(nu, float(.76))).mul(u.glow).mul(s.gloom.mul(.93).oneMinus());
    return base.add(sun.mul(smoothstep(.0004, .012, u.density)).mul(.5)).add(s.flashColor.mul(WEATHER.flash).mul(.13));
  }
  /** Direct light at ground level before clouds, set each frame by the atmosphere. */
  beam = uniform(new THREE.Vector3());
  /** Optical depth of the height fog from the camera along dir for dist metres. */
  depth(dir, dist) {
    const { u } = this, k = float(1).div(u.height), y0 = cameraPosition.y.sub(u.base), a = dir.y.mul(k).toVar(), x = a.mul(dist).toVar();
    const integral = select(x.abs().lessThan(1e-3), dist.mul(x.mul(-.5).add(1)), float(1).sub(exp(max(x, -40).negate())).div(select(a.abs().lessThan(1e-7), 1e-7, a)));
    return u.density.mul(exp(max(y0.mul(k), -3).negate())).mul(integral);
  }
  #sceneNode() {
    return Fn(() => {
      const v = positionWorld.sub(cameraPosition).toVar(), d = length(v).toVar(), dir = v.div(max(d, 1e-4)).toVar();
      return vec4(this.apply(output.rgb, dir, untuck(d), positionWorld.xz), output.a);
    })();
  }
  /** Fog any radiance seen along dir at dist metres. xz: where it is, for drifting banks. */
  apply(rgb, dir, dist, xz) {
    const { u } = this, km = dist.mul(.001), c = this.color(dir).toVar();
    const bank = texture(tileTexture(), xz.sub(WIND.offset.mul(.6)).div(170)).g.sub(.5).mul(u.drift).mul(1.6).add(1);
    const tau = this.depth(dir, dist).mul(bank), clear = exp(BETA_R.add(ATM.mieExtinct).mul(km.mul(u.air)).add(tau).negate());
    return mix(c, rgb, clear);
  }
  /** Fog in front of the sky itself: the column out to where the layer thins away. */
  overSky(rgb, dir) {
    const tau = this.depth(dir, float(1).div(max(dir.y, .004)).mul(this.u.height.mul(5)).min(9000));
    return mix(this.color(dir), rgb, exp(tau.negate()));
  }
}
