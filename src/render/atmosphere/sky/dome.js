// Puts the sky together: clear air, sun and moon discs, Milky Way, cirrus, cloud map, lightning, horizon haze.
import * as THREE from 'three/webgpu';
import { Fn, If, acos, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, clamp, cross, dot, exp, float, max, min, mix, normalize, positionLocal, pow, smoothstep, sqrt, texture, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { ATM } from './physics.js';
import { BETA_R, sunTransmittance, phaseHG } from './lut.js';
import { sampleGalaxy, moonTexture, milkyWay } from './stars.js';
import { tileTexture } from '../noise.js';
import { WEATHER } from '../shared.js';

const R = 6360;
export function createSkyUniforms() {
  return {
    sunDir: uniform(new THREE.Vector3(0, 1, 0)), moonDir: uniform(new THREE.Vector3(0, -1, 0)), moonLight: uniform(new THREE.Vector3(1, 0, 0)), // toward the sun as the moon sees it
    keyDir: uniform(new THREE.Vector3(0, 1, 0)), cloudDir: uniform(new THREE.Vector3(0, 1, 0)),   // what lights the ground, what lights the clouds
    sunE: uniform(new THREE.Vector3(6, 6, 6)), moonE: uniform(new THREE.Vector3()),   // above the atmosphere
    ambient: uniform(new THREE.Vector3(.2, .3, .5)), gloom: uniform(0), gloomColor: uniform(new THREE.Vector3(.3, .32, .35)),
    starE: uniform(0), night: uniform(0), galaxy: uniform(0), starRot: uniform(new THREE.Matrix3()), starInv: uniform(new THREE.Matrix3()),
    sunSize: uniform(.0068), moonSize: uniform(.0095), cirrus: uniform(.35), cirrusWind: uniform(new THREE.Vector2()),
    flashDir: uniform(new THREE.Vector3(0, .3, -1)), flashColor: uniform(new THREE.Vector3(.75, .85, 1.25)), ground: uniform(new THREE.Vector3(.03, .04, .05)),
  };
}

/** sky: SkyLUT, clouds: Clouds|null, u: createSkyUniforms() */
export function createSkyModel({ renderer, sky, clouds, u, galaxy = true }) {
  const sheet = texture(tileTexture()), moonMap = texture(moonTexture()), galaxyMap = galaxy ? texture(milkyWay(renderer).texture) : null;

  /** Thin ice clouds at 9 km: combed streaks, drawn per pixel because they are too fine for the map. Returns vec4(premultiplied colour, transmittance). */
  const cirrus = Fn(([dir]) => {
    const mu = max(dir.y, .02).toVar(), t = float(9).div(mu.add(.035)).toVar(), p = dir.xz.mul(t).sub(u.cirrusWind).toVar();
    const along = p.x.mul(.9).add(p.y.mul(.42)).toVar(), across = p.y.mul(.9).sub(p.x.mul(.42)).toVar();
    const bend = sheet.sample(p.div(140)).level(0).g.sub(.5).mul(5).toVar(), patch = sheet.sample(p.div(88).add(.4)).level(0).g;
    const comb = sheet.sample(vec2(along.div(130), across.add(bend).div(23))).level(0).toVar(), fine = sheet.sample(vec2(along.div(71), across.add(bend).div(7.3)).add(.13)).level(0).toVar(), hair = sheet.sample(vec2(along.div(37), across.add(bend).div(3.1)).add(.7)).level(0).a;
    const thread = comb.g.mul(.5).add(fine.g.mul(.3)).add(hair.mul(.1));
    const amount = smoothstep(u.cirrus.mul(-.3).add(.62), u.cirrus.mul(-.16).add(.86), patch.mul(.55).add(thread.mul(.55))).mul(fine.a.mul(.8).add(.6)).mul(smoothstep(.015, .16, dir.y)).toVar();
    const a = clamp(amount.mul(u.cirrus.mul(.75).add(.2))).toVar(), nu = dot(dir, u.keyDir);
    const lit = sunTransmittance(float(9), u.sunDir.y).mul(u.sunE).add(sunTransmittance(float(9), u.moonDir.y).mul(u.moonE)).mul(phaseHG(nu, float(.62)).mul(.75).add(.055));
    return vec4(lit.add(u.ambient.mul(.42)).mul(a), a.mul(.85).oneMinus());
  }, { dir: 'vec3', return: 'vec4' });

  const moonDisc = Fn(([dir]) => {
    const m = u.moonDir, right = normalize(cross(vec3(0, 1, 0), m)).toVar(), up = cross(m, right), p = vec2(dot(dir, right).negate(), dot(dir, up)).div(u.moonSize).toVar(), r2 = dot(p, p).toVar(), out = vec4(0).toVar();
    If(r2.lessThan(1.1).and(dot(dir, m).greaterThan(0)), () => {
      const z = sqrt(max(0, r2.oneMinus())), tex = moonMap.sample(p.mul(vec2(1, 1)).mul(.5).add(.5)).level(0).toVar(), n = normalize(right.mul(p.x.negate().add(tex.y.sub(.5).mul(-.42))).add(up.mul(p.y.add(tex.z.sub(.5).mul(-.42)))).sub(m.mul(z.add(.05)))).toVar();
      const mu0 = dot(n, u.moonLight), lit = smoothstep(-.04, .2, mu0).mul(mix(float(.72), float(1), max(0, mu0)));   // regolith is flat: hardly any limb darkening
      const edge = smoothstep(1.03, .95, r2);
      out.assign(vec4(vec3(1, .97, .9).mul(tex.x.mul(tex.x)).mul(lit.add(.011)), edge));
    });
    return out;
  }, { dir: 'vec3', return: 'vec4' });

  /** Radiance of the sky along dir. discs: draw sun and moon. stars: draw the galaxy. */
  function radiance(dir, { discs = true, stars = true } = {}) {
    const d = normalize(dir).toVar(), clear = sky.radiance(d).toVar(), above = smoothstep(-.004, .003, d.y).toVar();
    const col = clear.toVar(), space = vec3(0).toVar();
    if (stars && galaxyMap) If(u.galaxy.greaterThan(.01).and(d.y.greaterThan(-.01)), () => { space.addAssign(sampleGalaxy(galaxyMap, d, u.starInv).mul(u.starE.mul(u.galaxy)).mul(exp(float(-.2).div(max(d.y, .02))))); });
    if (discs) {
      const s = acos(clamp(dot(d, u.sunDir), -1, 1)).div(u.sunSize).toVar();
      If(s.lessThan(1.15), () => { const x = min(s, 1), limb = pow(max(1e-3, x.mul(x).oneMinus()), vec3(.2, .28, .38)); space.addAssign(sunTransmittance(float(.02), d.y.sub(.002)).mul(u.sunE).mul(limb).mul(smoothstep(1.12, .94, s)).mul(28)); });
      const m = moonDisc(d).toVar();
      space.assign(mix(space, m.rgb.mul(u.moonE).mul(2.6).mul(sunTransmittance(float(.02), d.y)), m.a));
      const halo = exp(acos(clamp(dot(d, u.moonDir), -1, 1)).div(u.moonSize).mul(-.34)); col.addAssign(u.moonE.mul(halo).mul(.05).mul(sunTransmittance(float(.02), u.moonDir.y)));
    }
    col.addAssign(space.mul(above));
    const ci = cirrus(d).toVar(); col.assign(mix(col, col.mul(ci.a).add(ci.rgb), u.gloom.mul(.7).oneMinus().mul(above)));
    if (clouds) {
      const c = clouds.sample(d), T = c.T.toVar(), km = c.km.toVar();
      const g = vec2(d.x, d.z).mul(km), muAt = u.cloudDir.y.add(dot(g, u.cloudDir.xz).div(R)), tint = sunTransmittance(float(2.2), muAt).toVar();
      const air = exp(BETA_R.mul(.86).add(ATM.mieExtinct * .42).mul(km).mul(-1)).toVar(), veil = mix(clear, u.gloomColor.mul(mix(float(1), float(1.25), smoothstep(.3, .02, d.y))), u.gloom.mul(.92)).toVar();
      const bolt = max(0, dot(d, u.flashDir)), flash = exp(bolt.oneMinus().mul(-26)).mul(3.2).add(exp(bolt.oneMinus().mul(-3.5)).mul(.35)).mul(WEATHER.flash).mul(c.sky.mul(1.9).add(.12)).toVar();
      const body = c.lit.mul(tint).mul(2.1).add(u.ambient.mul(c.sky).mul(1.15)).add(u.flashColor.mul(flash)).toVar();
      col.assign(col.mul(T).add(body.mul(air)).add(veil.mul(air.oneMinus()).mul(T.oneMinus())));
      col.assign(mix(col, veil, u.gloom.mul(exp(max(0, d.y).mul(-16))).mul(.8)));
    }
    return { color: col, above, dir: d };
  }

  /** fog: Fog, so the horizon dissolves the way the scene does. */
  function createDome(fog) {
    const m = new THREE.NodeMaterial(); m.name = 'Atmosphere / dome'; m.side = THREE.BackSide; m.depthWrite = false; m.depthTest = true; m.fog = false; m.lights = false;
    const dir = normalize(positionLocal); // round whichever camera is drawing, so that the one under a mirror has a sky as well
    m.vertexNode = Fn(() => { const c = cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(cameraPosition.add(positionLocal), 1)).toVar(); return vec4(c.xy, c.w, c.w); })();
    m.colorNode = Fn(() => {
      const s = radiance(dir), below = max(0, s.dir.y.negate()).toVar(), land = mix(sky.haze(s.dir), u.ground.add(u.ambient.mul(.05)), smoothstep(.0, .09, below));
      const c = mix(mix(land, u.gloomColor, u.gloom.mul(.85).mul(smoothstep(.12, 0, below))), s.color, s.above).toVar();
      return vec4(fog ? fog.overSky(c, s.dir) : c, 1);
    })();
    // the sky is not a surface: keep it out of GI, AO and SSR whatever the engine asks its MRT for
    m.userData.isSky = true;
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(20, 24, 16), m); mesh.frustumCulled = false; mesh.renderOrder = -100; mesh.name = 'Sky'; mesh.castShadow = mesh.receiveShadow = false;
    return mesh;
  }
  return { radiance, createDome, cirrus, moonMap };
}
