// Still water with a true mirror: ponds, flooded ground, a fountain. The scene is drawn again from below only while the water is on screen.
import * as THREE from 'three/webgpu';
import { Fn, cameraPosition, dot, exp, float, length, max, mix, normalize, positionWorld, pow, reflect, smoothstep, texture, vec2, vec3, vec4 } from 'three/tsl';
import { Mirrors } from '../../engine/mirror.js';
import { SKY, WEATHER, WIND, rainRipples, tileTexture } from '../shared.js';

export class Pool {
  /** centre [x, z], radius or outline [[x, z], ...], level metres, deep: TSL colour of the depths, ripple 0..1, hide: objects the mirror may skip */
  constructor(atm, { centre = [0, 0], radius = 3, outline = null, level = 0, deep = vec3(.012, .022, .02), ripple = 1, hide = [], quality = atm.tier.reflections } = {}) {
    this.atm = atm; const shape = new THREE.Shape(), pts = outline || Array.from({ length: 48 }, (_, i) => { const a = i / 48 * 6.28318, k = radius * (1 + .12 * Math.sin(a * 3 + 1) + .07 * Math.sin(a * 5 + centre[0])); return [centre[0] + Math.cos(a) * k, centre[1] + Math.sin(a) * k]; });
    pts.forEach(([x, z], i) => i ? shape.lineTo(x, -z) : shape.moveTo(x, -z)); const g = new THREE.ShapeGeometry(shape); g.rotateX(-Math.PI / 2); g.translate(0, level, 0); g.computeBoundingSphere();
    this.mirrors = quality > 0 ? new Mirrors(atm.engine) : null; const mirror = this.mirrors?.add({ point: [0, level, 0], normal: [0, 1, 0], size: quality, hide }); this.mirror = mirror; if (mirror) mirror.visible = false;
    const m = this.material = new THREE.NodeMaterial(); m.name = 'Atmosphere / pool'; m.lights = false; const T = tileTexture();
    m.colorNode = Fn(() => {
      const P = positionWorld, v = cameraPosition.sub(P).toVar(), d = length(v).toVar(), V = v.div(d).toVar(), a = texture(T, P.xz.sub(WIND.offset.mul(.16)).div(2.3)), b = texture(T, P.xz.sub(WIND.offset.mul(.27)).div(.83).add(.31)), puff = texture(T, P.xz.sub(WIND.offset).div(24)).r;
      const sl = vec2(a.g.sub(.5), a.a.sub(.5)).mul(.16).add(vec2(b.a.sub(.5), b.g.sub(.5)).mul(.12)).mul(WIND.speed.mul(.1).min(1.3)).mul(smoothstep(.35, .7, puff).mul(.9).add(.15)).mul(ripple).mul(smoothstep(60, 8, d)).add(rainRipples(P.xz, WEATHER.rain).mul(.8)).toVar(), N = normalize(vec3(sl.x.negate(), 1, sl.y.negate())).toVar();
      const nv = max(dot(N, V), .02), F = pow(nv.oneMinus(), 5).mul(.98).add(.02).toVar(), R = reflect(V.negate(), N).toVar(); R.y.assign(max(R.y.abs(), .01));
      const img = mirror ? mirror.sample(vec2(sl.x, sl.y.mul(1.4)).mul(.32), smoothstep(6, 40, d).mul(1.2)) : atm.env.reflect(normalize(R), float(1)), H = normalize(SKY.keyDir.add(V)), spec = exp(pow(max(dot(N, H), 0), 2).reciprocal().sub(1).mul(-900)).mul(30).mul(F.add(.02)).mul(atm.clouds.shadowAt(P));
      const down = vec3(SKY.ambient).add(vec3(SKY.keyColor).mul(max(SKY.keyDir.y, 0).div(Math.PI))); return vec4(mix(vec3(deep).mul(down), img, F).add(vec3(SKY.keyColor).mul(spec)), 1);
    })();
    this.mesh = new THREE.Mesh(g, m); this.mesh.name = 'Pool'; this.mesh.castShadow = false; this.mesh.userData.noGI = true; mirror?.hide.push(this.mesh); this.own = hide.length;
  }
  update(show, dt, camera) {
    const m = this.mirror; if (!m || !camera) return; _m.multiplyMatrices(camera.projectionMatrix, _i.copy(camera.matrixWorld).invert()); _f.setFromProjectionMatrix(_m, camera.coordinateSystem, camera.reversedDepth);
    const s = this.mesh.geometry.boundingSphere; _p.setFromMatrixPosition(camera.matrixWorld); m.visible = _f.intersectsSphere(s) && _p.distanceTo(s.center) < s.radius + 70; if (dt === 0) m.visible = true; if (!m.visible) return;
    if (m.hide.length === this.own + 1) for (const p of this.atm.parts) { const o = p.mesh || p.group; if (o && o !== this.mesh && !p.reflected && !m.hide.includes(o)) m.hide.push(o); }   // blades and drops are lost in a ripple
    const r = this.atm.renderer, t = r.getRenderTarget(), mrt = r.getMRT(); this.mirrors.render(); r.setRenderTarget(t); r.setMRT(mrt);
  }
  dispose() { this.mirrors?.dispose(); this.mesh.geometry.dispose(); this.material.dispose(); }
}
const _m = new THREE.Matrix4(), _i = new THREE.Matrix4(), _f = new THREE.Frustum(), _p = new THREE.Vector3();
