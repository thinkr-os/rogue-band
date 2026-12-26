// Image based light from the live sky, without PMREM's bursts. The sky is drawn into a small octahedral map, then one roughness level per
// frame is filtered into an atlas and eased in, so the ambient light follows clouds and sunset continuously at a few microseconds a frame.
import * as THREE from 'three/webgpu';
import { Fn, Loop, abs, cos, cross, dot, float, floor, fract, log2, max, min, mix, mod, normalize, select, sin, smoothstep, sqrt, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { Pass, target } from '../pass.js';

const PI = Math.PI, SRC = 128, TILE = 64, PAD = 1.5, LEVELS = [0, .12, .25, .42, .65, 1];   // roughness per tile; the last one is irradiance
const encode = Fn(([d]) => { const n = d.div(abs(d.x).add(abs(d.y)).add(abs(d.z))).toVar(), s = vec2(select(n.x.greaterThanEqual(0), 1, -1), select(n.z.greaterThanEqual(0), 1, -1)); return select(n.y.greaterThanEqual(0), n.xz, abs(n.zx).oneMinus().mul(s)).mul(.5).add(.5); }, { d: 'vec3', return: 'vec2' });
const decode = Fn(([q]) => { const f = q.mul(2).sub(1).toVar(), y = float(1).sub(abs(f.x)).sub(abs(f.y)).toVar(), t = max(y.negate(), 0), s = vec2(select(f.x.greaterThanEqual(0), t.negate(), t), select(f.y.greaterThanEqual(0), t.negate(), t)); return normalize(vec3(f.x.add(s.x), y, f.y.add(s.y))); }, { q: 'vec2', return: 'vec3' });

/** Scene environment node: materials ask it for radiance along a direction at a roughness, exactly as they ask a PMREM. */
class SkyEnvNode extends THREE.Node {
  static get type() { return 'SkyEnvNode'; }
  constructor(env) { super('vec3'); this.env = env; }
  getNodeType() { return 'vec3'; }
  // One node instance is looked up along many directions in the same shader (cones, reflections, transparents). Each caller brings its own
  // context, so each gets its own lookup instead of sharing whichever was built first.
  build(builder, output) {
    const { getUV, getTextureLevel } = builder.context, seen = this.seen ||= new WeakMap(); let n = seen.get(getUV);
    if (!n) seen.set(getUV, n = this.env.sample(getUV(this, builder), float(getTextureLevel(this))).mul(this.env.intensity)); return n.build(builder, output);
  }
}

export class SkyEnv {
  constructor(renderer, model, { samples = 48 } = {}) {
    this.renderer = renderer; this.intensity = uniform(1); this.step = 0; this.primed = false;
    this.src = target(SRC, SRC, { mips: true, name: 'Sky env / source' }); this.atlas = target(TILE * LEVELS.length, TILE, { name: 'Sky env / atlas' });
    this.map = texture(this.atlas.texture); this.sharp = texture(this.src.texture);
    this.draw = new Pass('sky env', Fn(() => {
      const d = decode(uv()).toVar(), up = normalize(vec3(d.x, max(d.y, .004), d.z)), s = model.radiance(up, { discs: false, stars: false });
      const ground = model.ground ? model.ground(d) : vec3(.05);
      return vec4(min(mix(ground, s.color, smoothstep(-.05, .02, d.y)), 40), 1);
    })());
    const rough = uniform(.5), alpha = uniform(1); this.uRough = rough; this.uAlpha = alpha;
    this.filter = new Pass('sky env filter', Fn(() => {
      const px = uv().mul(vec2(TILE * LEVELS.length, TILE)), t = mod(px, TILE).sub(PAD).div(TILE - PAD * 2).clamp(), n = decode(t).toVar();
      const upv = select(abs(n.y).lessThan(.95), vec3(0, 1, 0), vec3(1, 0, 0)), tx = normalize(cross(upv, n)).toVar(), ty = cross(n, tx).toVar(), sum = vec3(0).toVar(), wsum = float(0).toVar(), a = rough.mul(rough).toVar();
      Loop(samples, ({ i }) => {
        const xi = vec2(float(i).add(.5).div(samples), fract(float(i).mul(.61803399))), phi = xi.y.mul(2 * PI);
        // GGX half vectors for reflections, cosine lobe for the diffuse tile
        const cosT = select(rough.greaterThan(.99), sqrt(xi.x.oneMinus()), sqrt(xi.x.oneMinus().div(a.mul(a).sub(1).mul(xi.x).add(1)))).toVar(), sinT = sqrt(max(0, cosT.mul(cosT).oneMinus()));
        const h = tx.mul(cos(phi).mul(sinT)).add(ty.mul(sin(phi).mul(sinT))).add(n.mul(cosT)).toVar(), l = select(rough.greaterThan(.99), h, h.mul(dot(n, h).mul(2)).sub(n)).toVar(), nl = select(rough.greaterThan(.99), 1, max(0, dot(n, l))).toVar();
        const D = select(rough.greaterThan(.99), cosT.div(PI), a.mul(a).div(PI).div(cosT.mul(cosT).mul(a.mul(a).sub(1)).add(1).pow2()).mul(.25)), lod = log2(float(SRC * SRC / (4 * PI) / samples).div(max(D, 1e-4))).mul(.5).add(1).clamp(0, 6);
        sum.addAssign(texture(this.src.texture, encode(l)).level(select(rough.lessThan(.01), 0, lod)).rgb.mul(nl)); wsum.addAssign(nl);
      });
      return vec4(sum.div(max(wsum, 1e-3)), alpha);
    })());
    this.filter.material.transparent = true; this.filter.material.blending = THREE.NormalBlending; this.filter.material.premultipliedAlpha = false;
    this.node = new SkyEnvNode(this);
  }
  /** Radiance around world direction d for a surface roughness; 1 is irradiance / PI. A real shader function, so it may be called from inside loops. */
  sample = Fn(([d, roughness]) => {
    const r = roughness.clamp().toVar(), q = encode(normalize(d)).mul(TILE - PAD * 2).add(PAD).toVar();
    let lvl = float(0); for (let i = 1; i < LEVELS.length; i++) lvl = lvl.add(r.sub(LEVELS[i - 1]).div(LEVELS[i] - LEVELS[i - 1]).clamp());
    const l = lvl.toVar(), i = floor(min(l, LEVELS.length - 1.001)).toVar(), at = k => this.map.sample(vec2(q.x.add(k.mul(TILE)), q.y).div(vec2(TILE * LEVELS.length, TILE))).level(0).rgb;
    return mix(at(i), at(i.add(1)), l.sub(i));
  }, { d: 'vec3', roughness: 'float', return: 'vec3' });
  /** Sharp lookup straight from the source map, for water. blur is a mip level. */
  reflect(d, blur) { return this.sharp.sample(encode(d)).level(blur).rgb; }
  update(ease = .4) {
    if (!this.primed) { this.draw.render(this.renderer, this.src); for (let i = 0; i < LEVELS.length; i++) this.#tile(i, 1); this.primed = true; return; }
    if (this.idle = !this.idle) return; const s = this.step++ % (LEVELS.length + 1);   // every other frame: the sky is never in a hurry
    if (s === LEVELS.length) this.draw.render(this.renderer, this.src); else this.#tile(s, ease);
  }
  #tile(i, alpha) { this.uRough.value = LEVELS[i]; this.uAlpha.value = alpha; this.filter.render(this.renderer, this.atlas, { rect: [i * TILE, 0, TILE, TILE] }); }
  dispose() { this.src.dispose(); this.atlas.dispose(); this.draw.dispose(); this.filter.dispose(); }
}
