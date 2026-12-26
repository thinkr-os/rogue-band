// The weather every module shares: uniforms (one set per page) and the TSL helpers that read them.
// Safe to import from materials, venues and characters. Without an atmosphere everything rests at "calm, dry, clear".
import * as THREE from 'three/webgpu';
import { Fn, If, cameraPosition, cos, dot, exp, float, floor, fract, length, max, min, mix, normalize, positionWorld, normalWorld, smoothstep, texture, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { tileTexture, sampleTile } from './noise.js';

/** Surface weather, all 0..1 unless noted. */
export const WEATHER = {
  wetness: uniform(0),     // how soaked the world is, lags behind the rain
  puddles: uniform(0),     // standing water on level ground
  rain: uniform(0),        // rain falling right now (ripples, splashes)
  snow: uniform(0),        // accumulated snow cover
  snowfall: uniform(0),    // snow falling right now
  fog: uniform(0),
  storm: uniform(0),
  flash: uniform(0),       // lightning, 0..~1.5, spikes for a few frames
  time: uniform(0),        // seconds; every animated effect here runs on it
  prevTime: uniform(0),
};

/** Pre-exposed light. Radiance 1 is about paper white at exposure 1, whatever the hour. */
export const SKY = {
  sunDir: uniform(new THREE.Vector3(0, 1, 0)), moonDir: uniform(new THREE.Vector3(0, -1, 0)),
  keyDir: uniform(new THREE.Vector3(0, 1, 0)), keyColor: uniform(new THREE.Color(5, 5, 5)),   // whichever of sun and moon lights the scene, irradiance, before cloud shadow
  ambient: uniform(new THREE.Color(.4, .5, .7)),      // irradiance / PI arriving from the upper hemisphere
  horizon: uniform(new THREE.Color(.5, .55, .6)),
  night: uniform(0), exposure: uniform(1),
};

export const WIND = {
  dir: uniform(new THREE.Vector2(.94, .34)), speed: uniform(3), gust: uniform(.3),
  offset: uniform(new THREE.Vector2()), prevOffset: uniform(new THREE.Vector2()),  // metres the gust pattern has travelled
  front: uniform(new THREE.Vector4(0, 0, -100, 0)), prevFront: uniform(new THREE.Vector4(0, 0, -100, 0)), // a ring of wind sent out by a drop: origin xz, radius, strength
};
export const GUST_TILE = 110;

/**
 * Wind at a world xz. Returns vec4(windX m/s, windZ m/s, gust 0..~1.5, turbulence -1..1).
 * Pass `prev` true to get last frame's wind, for motion vectors.
 */
export const windAt = (xz, prev = false) => windField(xz, prev ? WIND.prevOffset : WIND.offset, prev ? WIND.prevFront : WIND.front);
const windField = /*@__PURE__*/ Fn(([xz, offset, front]) => {
  const p = xz.sub(offset).div(GUST_TILE).toVar();
  const big = texture(tileTexture(), p, 0).r, small = texture(tileTexture(), p.mul(3.7).add(offset.mul(-.006)), 0).g;
  const g = smoothstep(.36, .78, big).mul(WIND.gust.mul(1.25)).add(small.sub(.5).mul(WIND.gust.mul(.5).add(.12))).toVar();
  const away = xz.sub(front.xy).toVar(), r = length(away).toVar(), ring = exp(r.sub(front.z).div(7).pow2().negate()).mul(front.w).toVar();
  const v = WIND.dir.mul(WIND.speed.mul(g.mul(1.7).add(.55))).add(away.div(r.add(.5)).mul(ring.mul(15)));
  return vec4(v, max(0, g).add(ring), small.mul(2).sub(1));
}, { xz: 'vec2', offset: 'vec2', front: 'vec4', return: 'vec4' });

/** The same field on the CPU. `out` gets {x, z, gust}. */
export function sampleWind(x, z, out = {}) {
  const o = WIND.offset.value, d = WIND.dir.value, s = WIND.speed.value, G = WIND.gust.value, f = WIND.front.value;
  const u = (x - o.x) / GUST_TILE, v = (z - o.y) / GUST_TILE, big = sampleTile(u, v, 0), small = sampleTile(u * 3.7 - o.x * .006, v * 3.7 - o.y * .006, 1);
  const t = Math.min(1, Math.max(0, (big - .36) / .42)), g = t * t * (3 - 2 * t) * G * 1.25 + (small - .5) * (G * .5 + .12);
  const ax = x - f.x, az = z - f.y, r = Math.hypot(ax, az), ring = Math.exp(-(((r - f.z) / 7) ** 2)) * f.w, k = s * (g * 1.7 + .55);
  out.x = d.x * k + ax / (r + .5) * ring * 15; out.z = d.y * k + az / (r + .5) * ring * 15; out.gust = Math.max(0, g) + ring;
  return out;
}

// ---- distances past the far plane --------------------------------------------------------------------------------
/** Sea and far coast reach 28 km while the camera's far plane sits at 2. Beyond `start` they slide in along their own view rays: same pixel, legal depth, order kept. */
export const FAR = { start: uniform(1100), span: uniform(840), scale: uniform(4000), set(far) { this.start.value = far * .55; this.span.value = far * .42; } };
export const tuck = p => { const v = p.sub(cameraPosition), d = max(length(v), 1e-3), x = max(d.sub(FAR.start), 0); return cameraPosition.add(v.mul(min(d, FAR.start).add(FAR.span.mul(x.div(x.add(FAR.scale)))).div(d))); };
/** The real distance of something drawn at distance d. */
export const untuck = d => { const t = max(d.sub(FAR.start), 0).div(FAR.span).min(.98); return min(d, FAR.start).add(FAR.scale.mul(t).div(t.oneMinus())); };

// ---- what the sky can reach -------------------------------------------------------------------------------------
const openTexture = /*@__PURE__*/ (() => { const t = new THREE.DataTexture(new Float32Array([-1e4, 0, 0, 1]), 1, 1, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t; })();
/** Height of the topmost surface seen from above (see Atmosphere.bakeShelter). rect: minX, minZ, 1/sizeX, 1/sizeZ. */
export const SHELTER = { map: texture(openTexture), rect: uniform(new THREE.Vector4(0, 0, 0, 0)), on: uniform(0), open: openTexture };
export const shelterHeight = /*@__PURE__*/ Fn(([p]) => {
  const uv = p.xz.sub(SHELTER.rect.xy).mul(SHELTER.rect.zw).toVar();
  const inside = uv.x.greaterThan(0).and(uv.x.lessThan(1)).and(uv.y.greaterThan(0)).and(uv.y.lessThan(1)).and(SHELTER.on.greaterThan(.5));
  return inside.select(SHELTER.map.sample(uv).level(0).r, -1e4);
}, { p: 'vec3', return: 'float' });
/** 1 where rain and snow land, 0 under a roof. */
export const skyExposure = /*@__PURE__*/ Fn(([p]) => smoothstep(-.35, -.12, p.y.sub(shelterHeight(p))), { p: 'vec3', return: 'float' });

// ---- surfaces ---------------------------------------------------------------------------------------------------
const hash22 = /*@__PURE__*/ Fn(([p]) => { const q = fract(vec3(p.xyx).mul(vec3(.1031, .1030, .0973))).toVar(); q.addAssign(dot(q, q.yzx.add(33.33))); return fract(q.xx.add(q.yz).mul(q.zy)); }, { p: 'vec2', return: 'vec2' });

// Weather that is not there costs nothing: the three below look at their uniform first. Only uniforms may decide, textures are read inside.
/** Slope (d height / d xz) of rain rings on still water. Two layers of cells, each drop lives one second. */
export const rainRipples = /*@__PURE__*/ Fn(([xz, amount]) => {
  const slope = vec2(0).toVar();
  If(amount.greaterThan(.002), () => { for (const [scale, rate, seed] of [[3.1, 1.05, 0], [4.3, 1.35, 19.7]]) {
    const q = xz.mul(scale).add(seed).toVar(), cell = floor(q).toVar();
    for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const c = cell.add(vec2(i, j).sub(step5(fract(q)))).toVar(), h0 = hash22(c).toVar();
      const t = WEATHER.time.mul(rate).add(h0.x.mul(7.13)).toVar(), life = fract(t).toVar(), h = hash22(c.add(floor(t).mul(3.17))).toVar();
      const d = q.sub(c.add(h.mul(.7).add(.15))).toVar(), r = length(d).add(1e-4).toVar(), wave = r.sub(life.mul(.92)).mul(26).toVar();
      const env = exp(wave.mul(wave).mul(-.035)).mul(life.oneMinus().pow2()).mul(smoothstep(0, .06, life)).mul(smoothstep(h.y.mul(.8), h.y.mul(.8).add(.2), amount));
      slope.addAssign(d.div(r).mul(cos(wave)).mul(env));
    }
  } });
  return slope.mul(.42);
}, { xz: 'vec2', amount: 'float', return: 'vec2' });
const step5 = (f) => vec2(f.x.lessThan(.5).select(1, 0), f.y.lessThan(.5).select(1, 0));

/** 0..1 standing water: fills the low spots of a fixed noise as `puddles` rises. Level ground only. */
export const puddleMask = /*@__PURE__*/ Fn(([p, n]) => {
  const pool = float(0).toVar();
  If(WEATHER.puddles.greaterThan(.001), () => { const h = texture(tileTexture(), p.xz.div(17)).g.mul(.7).add(texture(tileTexture(), p.xz.div(4.3)).a.mul(.3)), level = WEATHER.puddles.mul(.62); pool.assign(smoothstep(level.sub(.045), level.add(.012), h.sub(.2)).oneMinus().mul(smoothstep(.93, .99, n.y)).mul(smoothstep(0, .1, WEATHER.puddles)).mul(skyExposure(p))); });
  return pool;
}, { p: 'vec3', n: 'vec3', return: 'float' });

/** 0..1 snow cover for a point with world normal n (x), and the grain of its surface (yzw). */
const snowLook = /*@__PURE__*/ Fn(([p, n]) => {
  const o = vec4(0).toVar();
  If(WEATHER.snow.greaterThan(.001), () => {
  const v = texture(tileTexture(), p.xz.div(9)).g.mul(.6).add(texture(tileTexture(), p.xz.div(1.7)).a.mul(.4)).toVar();
  const cover = WEATHER.snow.mul(1.35).sub(v.mul(.55)).sub(n.y.oneMinus().mul(1.5)).toVar();
  o.assign(vec4(smoothstep(0, .28, cover).mul(skyExposure(p)).mul(smoothstep(0, .03, WEATHER.snow)), texture(tileTexture(), p.xz.div(.9)).a.sub(.5), texture(tileTexture(), p.xz.div(3.1)).ga.sub(.5)));
  });
  return o;
}, { p: 'vec3', n: 'vec3', return: 'vec4' });

/**
 * Weather for any outdoor PBR surface. Pass what you have, assign what comes back:
 *   const w = weatherSurface({ color, roughness, normal: worldNormal, porosity: .8 });
 *   material.colorNode = w.color; material.roughnessNode = w.roughness; material.metalnessNode = w.metalness; material.normalNode = w.normal.transformNormalByViewMatrix(cameraViewMatrix)
 * porosity: how much water darkens it (1 soil, .8 concrete, .5 wood, 0 metal/glass/paint). puddles, snow: true, false or a 0..1 share. sheen 0..1: how glossy
 * a film of water makes it; turf stays dull.
 */
export function weatherSurface({ color, roughness = float(.8), metalness = float(0), normal = normalWorld, position = positionWorld, porosity = .7, puddles = true, snow = true, sheen = 1 }) {
  const p = vec3(position), open = skyExposure(p).toVar(), up = smoothstep(-.2, .6, vec3(normal).y);
  const wet = WEATHER.wetness.mul(open).mul(up.mul(.45).add(.55)).toVar();
  const pool = (puddles === false ? float(0) : puddles === true ? puddleMask(p, vec3(normal)) : puddleMask(p, vec3(normal)).mul(puddles)).toVar(), look = (snow === false ? vec4(0) : snowLook(p, vec3(normal))).toVar(), cover = (snow === true || snow === false ? look.x : look.x.mul(snow)).toVar();
  let c = vec3(color).mul(mix(1, mix(1, .42, porosity), max(wet, pool)));
  let r = mix(float(roughness), max(.12, float(roughness).mul(.42)), wet.mul(sheen)); r = mix(r, .035, pool);
  const ripple = rainRipples(p.xz, WEATHER.rain).mul(max(pool, wet.mul(sheen).mul(.18))).mul(open).toVar();
  let n = normalize(mix(vec3(normal), vec3(0, 1, 0), pool.mul(.97)).sub(vec3(ripple.x, 0, ripple.y)));
  const grain = look.y, soft = look.zw;
  c = mix(c, vec3(.86, .89, .93).add(grain.mul(.05)), cover); r = mix(r, .62, cover);
  n = normalize(mix(n, normalize(vec3(normal).add(vec3(soft.x, 1.2, soft.y).mul(.5))), cover));
  return { color: c, roughness: r, metalness: mix(float(metalness), 0, max(cover, pool.mul(.9))), normal: n, wet, puddle: pool, snow: cover };
}
export { hash22, tileTexture };
