import * as THREE from 'three/webgpu';
import { Fn, If, Loop, Break, uniform, renderGroup, int, vec3, vec4, float, dot, positionWorld, normalWorld, cameraViewMatrix, positionView, texture, isolate, mix } from 'three/tsl';
import { LightData, MAX_LIGHTS, ROW } from './lightdata.js';
import { ShadowRenderer, SpotShadows, SunShadows } from './shadows.js';
import { target as makeTarget } from './common.js';
import { luminance, lumensToCandela, kelvin } from './units.js';
/**
 * LightRig: any THREE.SpotLight / PointLight in the venue scene is shaded, volumetric and bounced through here at a cost that depends on
 * how many lights reach a pixel, not on how many exist. `castShadow` is a request; the rig grants shadow slots to the lights that matter.
 *
 * Optional per-light hints in light.userData (all live, none ever recompiles anything):
 *   beam 0..n (1)       visibility of the beam in haze, 0 = none    beamLength (m)
 *   gobo 0..7           see goboAtlas()                             goboSpin rad/s, goboAngle rad, goboScale (1)
 *   radius (m, .06)     lamp size: penumbra softness                hero/priority (1)  multiplies shadow importance, hero:true = 8
 *   staticShadow        only static casters: map refreshed rarely   gi 0..n (1) contribution to bounce light
 */
const V3 = THREE.Vector3, _d = new V3(), _s = new THREE.Sphere(), _f = new THREE.Frustum(), _pv = new THREE.Matrix4(), _b = new THREE.Box3(), _c = new THREE.Color();
export class LightRig {
  constructor(renderer, U) {
    this.renderer = renderer; this.U = U; this.data = new LightData(); this.shadowRenderer = new ShadowRenderer(renderer);
    const u = (v, t) => uniform(v, t).setGroup(renderGroup);
    this.sunDir = u(new V3(0, 1, 0)); this.sunColor = u(new THREE.Color(0, 0, 0)); this.sunShadow = u(0);
    this.ambientSky = u(new THREE.Color(0, 0, 0)); this.ambientGround = u(new THREE.Color(0, 0, 0)); this.bounce = u(new THREE.Color(0, 0, 0));
    this.lights = []; this.entries = []; this.sun = null; this.maxRange = 90; this.minRange = 4; this.bounds = new THREE.Box3(new V3(-40, -2, -40), new V3(40, 25, 40)); this.version = 0;
    this.prevDepth = makeTarget('prev depth', 1, 1, { type: THREE.FloatType, format: THREE.RedFormat, filter: THREE.NearestFilter }); this.prevDepthNode = texture(this.prevDepth.texture);
    this.gbufferMRT = null; this.onLights = null; this.environment = null; this.envIntensity = u(1); this.cloudShadow = null; this.probes = null; this.stats = { lights: 0, shadowMaps: 0, cascades: 0 };
  }
  setTier(tier) {
    this.tier = tier; this.spots?.dispose(); this.suns?.dispose();
    this.spots = new SpotShadows(this.shadowRenderer, this.data, tier); this.suns = new SunShadows(this.shadowRenderer, this.data, tier); this.version++;
  }
  /** World box that contains everything lit; the light grid covers it. */
  setBounds(box) { this.bounds.copy(box).expandByScalar(.5); }
  /** Redraws every shadow map on the next frames. */
  shadowsStale() { this.spots.invalidate(); this.suns.valid = false; }
  /** TSL (worldPos) => float, multiplied into sunlight everywhere. Set before compile(). */
  setCloudShadow(fn) { this.cloudShadow = fn; this.version++; }
  collect(scene) {
    const l = []; scene.traverse(o => { if (o.isLight) l.push(o); }); this.lights = l;
    const c = l.find(o => o.isDirectionalLight && o.userData.cloudShadow)?.userData.cloudShadow || null; if (c !== this._sunCloud) { this._sunCloud = c; this.setCloudShadow(c); }
  }
  static shown(l) { for (let o = l; o; o = o.parent) if (!o.visible) return false; return true; }
  static managed(l) { return (l.isSpotLight || l.isPointLight) && !l.isIESSpotLight && !l.isProjectorLight && !l.map && !l.colorNode; }

  update(scene, camera, dt) {
    const T = this.tier, list = this.entries, pool = this._pool ??= new WeakMap(); list.length = 0; let sun = null; const sky = this.ambientSky.value.setScalar(0), gnd = this.ambientGround.value.setScalar(0);
    _pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); _f.setFromProjectionMatrix(_pv, camera.coordinateSystem, camera.reversedDepth);
    for (const l of this.lights) {
      if (l.intensity <= 0 || !LightRig.shown(l)) continue;
      if (l.isDirectionalLight) { if ( l.intensity > 0 && (!sun || l.intensity * luminance(l.color) > sun.intensity * luminance(sun.color))) sun = l; continue; }
      if (l.isHemisphereLight) { sky.add(_c.copy(l.color).multiplyScalar(l.intensity)); gnd.add(_c.copy(l.groundColor).multiplyScalar(l.intensity)); continue; }
      if (l.isAmbientLight) { _c.copy(l.color).multiplyScalar(l.intensity); sky.add(_c); gnd.add(_c); continue; }
      if (!LightRig.managed(l)) continue;
      const lum = l.intensity * Math.max(l.color.r, l.color.g, l.color.b); if (lum < .01) continue;
      let e = pool.get(l); if (!e) pool.set(l, e = { light: l, pos: new V3(), dir: new V3(0, -1, 0), right: new V3(1, 0, 0), goboAngle: 0, fade: 0, slot: -1 });
      e.pos.setFromMatrixPosition(l.matrixWorld); e.half = l.isSpotLight ? Math.min(l.angle, 1.5) : Math.PI;
      if (l.isSpotLight) { e.dir.setFromMatrixPosition(l.target.matrixWorld).sub(e.pos); if (e.dir.lengthSq() < 1e-8) e.dir.set(0, -1, 0); e.dir.normalize(); e.right.addScaledVector(e.dir, -e.right.dot(e.dir)); if (e.right.lengthSq() < 1e-4) e.right.set(e.dir.y, e.dir.z, e.dir.x).cross(e.dir); e.right.normalize(); }
      e.range = l.distance > 0 ? l.distance : Math.min(this.maxRange, Math.max(this.minRange, Math.sqrt(lum / .06)));
      const h = l.userData, mid = l.isSpotLight ? Math.min(e.range * .5, 14) : 0; _s.center.copy(e.pos).addScaledVector(e.dir, mid); _s.radius = mid + 3;
      const near = 1 / (1 + _s.center.distanceTo(camera.position) * .06), seen = _f.intersectsSphere(_s) ? 1 : .15;
      e.importance = Math.pow(lum, .5) * (l.isSpotLight ? .3 + Math.min(e.half, .6) : .5) * near * seen * (h.hero === true ? 8 : (h.hero || h.priority || 1)); list.push(e);
    }
    list.sort((a, b) => b.importance - a.importance); if (list.length > T.maxLights) list.length = T.maxLights;
    this.sun = sun; const D = this.data; this.stats.lights = list.length; this.stats.shadowMaps = this.stats.cascades = 0; let kd = Math.min(1, dt * 5);
    this.shadowRenderer.casters.update(); const S = this.spots, want = this.renderer.shadowMap.enabled ? list.filter(e => e.light.castShadow && e.light.isSpotLight) : []; for (const e of list) e.slot = -1; S.assign(want);
    this.stats.shadowMaps = S.render(scene, want, dt);
    if (sun) {
      this.sunDir.value.setFromMatrixPosition(sun.matrixWorld).sub(_d.setFromMatrixPosition(sun.target.matrixWorld)).normalize(); this.sunColor.value.copy(sun.color).multiplyScalar(sun.intensity);
      const cast = sun.castShadow && this.renderer.shadowMap.enabled; this.sunShadow.value = cast ? 1 : 0; const h = sun.userData; this.suns.tan.value = h.angularRadius ?? .006;
      if (cast) this.stats.cascades = this.suns.render(scene, camera, this.sunDir.value, { distance: h.shadowDistance ?? h.csm?.maxFar, margin: h.shadowMargin, dt });
    } else { this.sunColor.value.setScalar(0); this.sunShadow.value = 0; this.suns.valid = false; }
    // grid bounds: what the lights reach, cut to the venue
    _b.makeEmpty(); let flux = 0; const fr = this.bounce.value.setScalar(0);
    list.forEach((e, i) => {
      const l = e.light, h = l.userData, c = l.color, I = l.intensity, spot = l.isSpotLight, co = spot ? Math.cos(e.half) : -1, ci = spot ? Math.cos(e.half * (1 - l.penumbra)) : 1;
      const slot = e.slot >= 0 && S.slots[e.slot].valid ? e.slot : -1; e.fade = slot >= 0 ? Math.min(1, e.fade + kd) : 0; e.goboAngle += (h.goboSpin || 0) * dt;
      D.set(ROW.POS, i, e.pos.x, e.pos.y, e.pos.z, e.range); D.set(ROW.COLOR, i, c.r * I, c.g * I, c.b * I, h.radius ?? .06); D.set(ROW.DIR, i, e.dir.x, e.dir.y, e.dir.z, co);
      D.set(ROW.CONE, i, 1 / Math.max(ci - co, 1e-4), spot ? 1 : 0, slot, h.gobo || 0); if (slot >= 0) D.data[(ROW.SLOTP * MAX_LIGHTS + slot) * 4 + 3] = e.fade;
      const a = e.goboAngle + (h.goboAngle || 0), ca = Math.cos(a), sa = Math.sin(a), r = e.right, d = e.dir, ux = d.y * r.z - d.z * r.y, uy = d.z * r.x - d.x * r.z, uz = d.x * r.y - d.y * r.x;
      D.set(ROW.RIGHT, i, r.x * ca + ux * sa, r.y * ca + uy * sa, r.z * ca + uz * sa, h.gobo || 0); D.set(ROW.BEAM, i, spot ? h.beam ?? 1 : 0, h.goboScale || 1, Math.tan(Math.min(e.half, 1.3)), h.beamLength || e.range);
      _s.center.copy(e.pos); _s.radius = e.range; _b.expandByPoint(_d.copy(e.pos).addScalar(-e.range)); _b.expandByPoint(_d.copy(e.pos).addScalar(e.range));
      const f = spot ? 6.2832 * (1 - Math.cos(e.half * (1 - l.penumbra * .5))) : 12.566; fr.r += c.r * I * f; fr.g += c.g * I * f; fr.b += c.b * I * f; flux++;
    });
    if (flux) { _b.intersect(this.bounds); if (_b.isEmpty()) _b.copy(this.bounds); D.setGrid(_b); }
    // mean indirect irradiance of an enclosure with average reflectance rho: E = flux * rho / (area * (1 - rho))
    const s = this.bounds.getSize(_d), area = 2 * (s.x * s.y + s.y * s.z + s.x * s.z); fr.multiplyScalar(.3 / (.7 * area));
    this.onLights?.(list); D.count.value = list.length; D.upload(this.renderer); D.renderGrid(this.renderer);
  }

  // ---- shading ----
  /** Unoccluded fill: AmbientLight + HemisphereLight irradiance for a normal. */
  ambient(N) { return mix(this.ambientGround, this.ambientSky, N.y.mul(.5).add(.5)); }
  /** Environment radiance along a world direction at a roughness (1 = irradiance / PI). Zero without an environment. */
  sky(dir, rough) { const e = this.environment; if (!e) return vec3(0); return isolate(e.context({ getUV: () => dir, getTextureLevel: () => float(rough) })).rgb.mul(this.envIntensity); }
  sunVisibility(p, n, noise) { const s = this.sunShadow.greaterThan(.5).select(this.suns.soft(p, n, noise), 1); return this.cloudShadow ? s.mul(this.cloudShadow(p)) : s; }
  /** Short screen-space ray towards the light through last frame's depth: grounds feet, cables and frets that shadow maps miss. */
  contact(p, L, noise) {
    const U = this.U, n = this.tier.contact; if (!n) return float(1);
    return Fn(() => {
      const o = float(1).toVar(), len = positionView.z.negate().mul(.02).clamp(.06, .4).toVar();
      If(U.reset.lessThan(.5), () => {
        Loop(n, ({ i }) => {
          const t = float(i).add(noise).div(n).mul(len).toVar(), s = U.prevScreen(p.add(L.mul(t))).toVar(), z = this.prevDepthNode.sample(U.piuv(s.xy)).level(0).r, d = s.z.sub(z).toVar();
          If(d.greaterThan(s.z.mul(.0015).add(.006)).and(d.lessThan(.18)), () => { o.assign(t.div(len).pow2()); Break(); });
        });
      });
      return o;
    })();
  }
  /** Called while a material's lighting is built. */
  shade(builder, node) {
    const D = this.data, U = this.U, receive = builder.object.receiveShadow === true && this.renderer.shadowMap.enabled, forward = !this.gbufferMRT || builder.renderer.getMRT() !== this.gbufferMRT;
    const translucent = builder.material.isMeshSSSNodeMaterial === true || builder.material.transmission > 0;
    // a lamp behind the surface adds nothing to three's physical shading, so it is not evaluated at all. Clear coat has a smoother normal of its own: some leeway
    const m = builder.material, plain = !translucent && builder.context.lightingModel?.constructor === THREE.PhysicalLightingModel, coat = !!m.clearcoatNode || m.clearcoat > 0, faces = (ndl) => plain ? ndl.greaterThan(coat ? -.3 : 0) : float(1).greaterThan(0);
    Fn(() => {
      const p = positionWorld, N = normalWorld, noise = U.ign().toVar(), toView = (L) => cameraViewMatrix.mul(vec4(L, 0)).xyz.normalize();
      If(this.sunColor.r.add(this.sunColor.g).add(this.sunColor.b).greaterThan(0), () => {
        const vis = float(1).toVar(), ndl = dot(N, this.sunDir).toVar();
        if (receive) If(translucent ? float(1).greaterThan(0) : ndl.greaterThan(0), () => { vis.assign(this.sunVisibility(p, N, noise)); If(vis.greaterThan(0), () => { vis.mulAssign(this.contact(p, this.sunDir, noise)); }); }); else if (this.cloudShadow) vis.assign(this.cloudShadow(p));
        node.setupDirectLight(builder, node, { lightDirection: toView(this.sunDir), lightColor: vec3(this.sunColor).mul(vis) });
      });
      D.forEach(D.mask(p), (i) => {
        const e = D.eval(i, p);
        If(e.att.greaterThan(0), () => {
          const ndl = dot(N, e.L).toVar(); If(faces(ndl), () => {
          const col = D.row(ROW.COLOR, i).toVar(), vis = e.att.toVar();
          if (receive) If((translucent ? float(1).greaterThan(0) : ndl.greaterThan(0)).and(e.cone.z.greaterThanEqual(0)), () => {
            vis.mulAssign(this.spots.soft(p, N, int(e.cone.z.add(.5)), e.d, col.w, noise, ndl));
            If(i.lessThan(2).and(vis.greaterThan(0)), () => { vis.mulAssign(this.contact(p, e.L, noise)); });
          });
          node.setupDirectLight(builder, node, { lightDirection: toView(e.L), lightColor: col.xyz.mul(vis) });
          }); });
      });
    }, 'void')();
    if (forward) {
      const mirrored = builder.renderer.getRenderTarget()?.texture?.name === 'mirror'; // a planar mirror does without the four probe volumes: with them a dressed surface needs 17 samplers, and a stage may have 16
      const fill = this.probes && !mirrored ? this.probes.irradiance(positionWorld, normalWorld) : vec3(this.bounce).mul(normalWorld.y.mul(-.25).add(1));
      builder.context.irradiance.addAssign(fill.add(this.ambient(normalWorld)));
    }
  }
  dispose() { this.data.dispose(); this.spots?.dispose(); this.suns?.dispose(); this.shadowRenderer.dispose(); this.prevDepth.dispose(); }
}
/**
 * A stage fixture as a plain THREE.SpotLight with sane physical defaults. Aim it with `aim(x,y,z)` or by moving `.target`.
 * { lumens | candela, kelvin | color, angle (half, rad), penumbra, beam, gobo, goboSpin, radius, castShadow, hero, position:[x,y,z], target:[x,y,z] }
 */
export function fixture(o = {}) {
  const angle = o.angle ?? .16, pen = o.penumbra ?? .35, col = o.color !== undefined ? new THREE.Color(o.color) : kelvin(o.kelvin ?? 6500);
  const l = new THREE.SpotLight(col, o.candela ?? lumensToCandela(o.lumens ?? 9000, angle, pen), o.distance ?? 0, angle, pen, 2); l.castShadow = !!o.castShadow;
  Object.assign(l.userData, { beam: o.beam ?? 1, gobo: o.gobo ?? 0, goboSpin: o.goboSpin ?? 0, radius: o.radius ?? .08, hero: o.hero ?? 1 });
  if (o.position) l.position.set(...o.position); if (o.target) l.target.position.set(...o.target);
  l.aim = (x, y, z) => { l.target.position.set(x, y, z); return l; }; return l;
}
