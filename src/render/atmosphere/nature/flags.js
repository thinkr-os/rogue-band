// Flags that know the wind: they stream when it blows, sag into folds when it drops, and snap when a gust front passes.
import * as THREE from 'three/webgpu';
import { Fn, attribute, cos, cross, float, length, max, mix, normalize, positionGeometry, positionPrevious, sin, smoothstep, sqrt, varying, vec2, vec3, vec4, texture } from 'three/tsl';
import { WEATHER, tileTexture, windAt } from '../shared.js';
import { FoliageMaterial } from './foliage.js';
import { rng } from '../../../core/rng.js';

/**
 * list: [{ x, y, z, width, height, id }] where x, y, z is the top of the hoist (the pole side) in world space.
 * color(uv, id): TSL vec3, uv.x 0 at the pole, uv.y 0 at the bottom; id is whatever each flag was given.
 */
export class Flags {
  constructor(atm, list, { color = () => vec3(.35, .02, .02), segments = 22, roughness = .75 } = {}) {
    const g = new THREE.InstancedBufferGeometry(), p = [], ix = [], nx = segments, ny = Math.max(4, Math.round(segments * .45)); for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) p.push(i / nx, j / ny, 0); for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i; ix.push(a, a + 1, a + nx + 1, a + nx + 1, a + 1, a + nx + 2); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); const A = new Float32Array(list.length * 4), B = new Float32Array(list.length * 4), r = rng(3); list.forEach((f, i) => { A.set([f.x, f.y, f.z, r() * 6.283], i * 4); B.set([f.width ?? 1.8, f.height ?? 1.1, f.id ?? 0, 0], i * 4); });
    g.setAttribute('hoist', new THREE.InstancedBufferAttribute(A, 4)); g.setAttribute('cloth', new THREE.InstancedBufferAttribute(B, 4)); g.instanceCount = list.length; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    const at = attribute('hoist', 'vec4'), sz = attribute('cloth', 'vec4'), N = varying(vec3(0), 'v_flagN'), info = varying(vec4(0), 'v_flag');
    const cloth = prev => {
      const w = windAt(at.xz, prev).toVar(), s = max(length(w.xy), .05).toVar(), d = w.xy.div(s).toVar(), t = prev ? WEATHER.prevTime : WEATHER.time, fly = smoothstep(.6, 7.5, s.add(sin(t.mul(.9).add(at.w)).mul(.5))).toVar(), drop = sqrt(fly.oneMinus()).mul(1.36).toVar(), tight = fly.oneMinus();
      return (u, v) => { // hoist stays on the pole; the rest falls and folds as the wind lets go
        const W = sz.x, run = u.mul(W), ph = run.mul(mix(3.4, 8.5, tight)).sub(t.mul(s.mul(.95).add(1.2))).add(v.mul(1.1)).add(at.w), amp = u.mul(u.oneMinus().mul(.35).add(.65)).mul(mix(float(.085), float(.13), tight).mul(W)), side = sin(ph).add(sin(ph.mul(2.13).add(1.1)).mul(.32)).mul(amp), snap = sin(ph.mul(1.6).sub(t.mul(3))).mul(u.mul(u)).mul(.025).mul(W).mul(fly);
        const a = drop.mul(u.mul(-2.2)).exp().oneMinus().mul(.55).add(drop.mul(.45)), out = run.mul(cos(a)).mul(.965), fall = run.mul(sin(a)), q = vec3(at.x, at.y.sub(sz.y.mul(v.oneMinus())), at.z);
        return q.add(vec3(d.x.mul(out).sub(d.y.mul(side)), fall.negate().add(snap).sub(u.mul(u).mul(.05).mul(W)), d.y.mul(out).add(d.x.mul(side))));
      };
    };
    const position = Fn(() => {
      const u = positionGeometry.x, v = positionGeometry.y, f = cloth(false), P = f(u, v).toVar(), e = .02, du = f(u.add(e), v).sub(P), dv = f(u, v.add(e)).sub(P); N.assign(normalize(cross(du, dv))); info.assign(vec4(u, v, sz.z, 0)); positionPrevious.assign(cloth(true)(u, v)); return P;
    })();
    const uvw = vec2(info.x, info.y), weave = texture(tileTexture(), uvw.mul(vec2(7, 5))).a.sub(.5).mul(.12).add(1), c = vec3(color(uvw, info.z)).mul(weave).mul(mix(1, .6, WEATHER.wetness)), hem = smoothstep(.0, .02, uvw.y).mul(smoothstep(1, .98, uvw.y)).mul(smoothstep(1, .985, uvw.x)).mul(.35).add(.65);
    const m = this.material = new FoliageMaterial({ name: 'Flags', position, color: c.mul(hem), normal: N, flip: true, through: c.mul(.75), roughness: float(roughness), wrap: .35 }); this.mesh = new THREE.Mesh(g, m); this.mesh.name = 'Flags'; this.mesh.frustumCulled = false; this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.userData.noGI = this.mesh.userData.noShelter = true;
  }
  dispose() { this.mesh.geometry.dispose(); this.material.dispose(); }
}
