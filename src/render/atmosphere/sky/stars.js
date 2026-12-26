// Night sky content: the brightest real stars where they belong, a statistical field for the rest, the Milky Way and the Moon's face.
import * as THREE from 'three/webgpu';
import { Fn, Loop, abs, asin, atan, attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, clamp, cos, dot, exp, float, floor, fract, int, max, mix, mx_noise_float, normalize, pow, screenSize, sin, smoothstep, uniform, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import { rng } from '../../../core/rng.js';
import { Pass, target } from '../pass.js';
import { makePerlin } from '../noise.js';

const PI = Math.PI;
// RA hours, declination degrees, magnitude, B-V
const BRIGHT = [
  [6.752, -16.72, -1.46, 0], [6.399, -52.7, -.74, .15], [14.261, 19.18, -.05, 1.23], [14.66, -60.83, -.27, .71], [18.615, 38.78, .03, 0], [5.278, 46, .08, .8], [5.242, -8.2, .13, -.03], [7.655, 5.22, .34, .42], [5.919, 7.41, .42, 1.85], [1.629, -57.24, .46, -.16], [19.846, 8.87, .76, .22], [4.599, 16.51, .86, 1.54], [16.49, -26.43, .96, 1.83], [13.42, -11.16, .97, -.23], [7.755, 28.03, 1.14, 1], [22.961, -29.62, 1.16, .09], [20.69, 45.28, 1.25, .09], [10.139, 11.97, 1.4, -.11], [6.977, -28.97, 1.5, -.21], [7.577, 31.89, 1.58, .03],
  [5.418, 6.35, 1.64, -.22], [5.438, 28.61, 1.65, -.13], [5.603, -1.2, 1.69, -.18], [5.679, -1.94, 1.77, -.2], [5.533, -.3, 2.23, -.22], [5.796, -9.67, 2.06, -.17], [5.588, -5.91, 2.77, -.24], [11.062, 61.75, 1.79, 1.07], [11.03, 56.38, 2.37, -.02], [11.897, 53.69, 2.44, 0], [12.257, 57.03, 3.31, .08], [12.9, 55.96, 1.77, -.02], [13.399, 54.93, 2.27, .02], [13.792, 49.31, 1.86, -.19], [2.53, 89.26, 1.98, .6], [14.845, 74.16, 2.08, 1.47], [15.345, 71.83, 3.05, .05],
  [.675, 56.54, 2.23, 1.17], [.153, 59.15, 2.27, .34], [.945, 60.72, 2.47, -.15], [1.43, 60.24, 2.68, .13], [1.907, 63.67, 3.38, -.15], [20.37, 40.26, 2.2, .68], [19.512, 27.96, 3.08, 1.13], [20.77, 33.97, 2.46, 1.03], [19.75, 45.13, 2.87, -.03], [19.771, 10.61, 2.72, 1.52], [18.982, 32.69, 3.24, -.05], [18.835, 33.36, 3.52, 0], [17.582, 12.56, 2.08, .15], [17.943, 51.49, 2.23, 1.52], [15.578, 26.71, 2.23, -.02],
  [16.09, -19.81, 2.62, -.07], [16.005, -22.62, 2.32, -.12], [15.98, -26.11, 2.89, -.18], [16.353, -25.59, 2.89, .13], [16.598, -28.22, 2.82, -.25], [16.836, -34.29, 2.29, 1.15], [17.622, -43, 1.87, .4], [17.56, -37.1, 1.63, -.22], [18.403, -34.38, 1.85, -.03], [18.921, -26.3, 2.02, -.22], [18.35, -29.83, 2.7, 1.38], [18.466, -25.42, 2.81, 1.04], [19.043, -29.88, 2.59, .08], [19.163, -27.67, 3.32, 1.18],
  [10.333, 19.84, 2.28, 1.15], [11.235, 20.52, 2.56, .12], [11.818, 14.57, 2.13, .09], [9.765, 23.77, 2.98, .81], [13.036, 10.96, 2.83, .94], [12.694, -1.45, 2.74, .36], [14.75, 27.07, 2.37, .97], [13.911, 18.4, 2.68, .58], [.14, 29.09, 2.06, -.11], [1.162, 35.62, 2.05, 1.58], [2.065, 42.33, 2.26, 1.37], [23.063, 28.08, 2.42, 1.67], [23.079, 15.21, 2.49, -.04], [.22, 15.18, 2.83, -.23], [21.736, 9.88, 2.39, 1.53],
  [3.136, 40.96, 2.12, -.05], [3.405, 49.86, 1.8, .48], [3.791, 24.11, 2.87, -.09], [3.75, 24.05, 3.6, -.1], [3.77, 24.37, 3.7, -.07], [3.82, 24.05, 3.63, -.09], [2.12, 23.46, 2, 1.15], [1.911, 20.81, 2.64, .13], [6.378, -17.96, 1.98, -.24], [7.14, -26.39, 1.84, .68], [7.402, -29.3, 2.45, -.08], [6.629, 16.4, 1.93, 0], [12.443, -63.1, .77, -.24], [12.795, -59.69, 1.25, -.23], [12.519, -57.11, 1.63, 1.6], [9.46, -8.66, 1.98, 1.44], [.726, -17.99, 2.04, 1.02], [3.038, 4.09, 2.53, 1.64],
];
const bvToRGB = bv => { const t = 4600 * (1 / (.92 * bv + 1.7) + 1 / (.92 * bv + .62)), c = new THREE.Color(), k = t / 100; c.setRGB(k <= 66 ? 1 : 1.293 * Math.pow(k - 60, -.1332), k <= 66 ? .39 * Math.log(k) - .632 : 1.13 * Math.pow(k - 60, -.0755), k >= 66 ? 1 : k <= 19 ? 0 : .543 * Math.log(k - 10) - 1.196, THREE.SRGBColorSpace); c.r = Math.min(1, Math.max(0, c.r)); c.g = Math.min(1, Math.max(0, c.g)); c.b = Math.min(1, Math.max(0, c.b)); return c.lerp(new THREE.Color(1, 1, 1), .25); };
const equatorial = (raHours, dec) => { const a = raHours * PI / 12, d = dec * PI / 180; return new THREE.Vector3(Math.cos(d) * Math.cos(a), Math.sin(d), -Math.cos(d) * Math.sin(a)); };
// galactic frame: north pole at RA 12.857h dec 27.13, centre at RA 17.761h dec -28.94
const GP = equatorial(12.857, 27.13), GC = equatorial(17.761, -28.94).projectOnPlane(GP).normalize(), GY = new THREE.Vector3().crossVectors(GP, GC);

/** Sprites for the stars: one instanced draw, sized to a pixel or two whatever the resolution. occlusion(dir) -> 0..1 light that gets through. */
export function createStars({ count = 3600, rotation, brightness, occlusion, time, twinkle }) {
  const r = rng(20260), pos = [], col = [], push = (v, mag, bv) => { const c = bvToRGB(bv), f = Math.pow(10, -.4 * (mag - 1)); pos.push(v.x, v.y, v.z, mag); col.push(c.r, c.g, c.b, f); };
  for (const [ra, dec, m, bv] of BRIGHT) push(equatorial(ra, dec), m, bv);
  while (pos.length / 4 < count) {
    const y = r.range(-1, 1), a = r() * PI * 2, s = Math.sqrt(1 - y * y), v = new THREE.Vector3(s * Math.cos(a), y, s * Math.sin(a)), b = Math.abs(v.dot(GP));
    if (r() > .38 + .62 * Math.exp(-b * 3.2)) continue;  // crowd toward the galactic plane
    push(v, 2.6 + 3.7 * Math.pow(r(), .36), r.range(-.2, 1.5) * (r() < .5 ? .5 : 1));
  }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute('starDir', new THREE.InstancedBufferAttribute(new Float32Array(pos), 4)); g.setAttribute('starColor', new THREE.InstancedBufferAttribute(new Float32Array(col), 4)); g.instanceCount = pos.length / 4;
  const m = new THREE.NodeMaterial(); m.name = 'Atmosphere / stars'; m.transparent = true; m.blending = THREE.AdditiveBlending; m.depthWrite = false; m.fog = false;
  const corner = attribute('position', 'vec3').xy, sd = attribute('starDir', 'vec4'), sc = attribute('starColor', 'vec4'), dir = rotation.mul(sd.xyz);
  const vCorner = varying(corner, 'v_starCorner'), vColor = varying(vec3(0), 'v_starColor');
  m.vertexNode = Fn(() => {
    const d = normalize(dir).toVar(), alt = d.y, clip = cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(cameraPosition.add(d.mul(10)), 1)).toVar();
    const thick = exp(float(-.16).div(max(alt, .02))), id = float(sd.x.mul(917.3).add(sd.z.mul(331.7)));
    const scint = sin(time.mul(id.fract().mul(9).add(5)).add(id)).mul(sin(time.mul(id.mul(3.1).fract().mul(7).add(3)).add(id.mul(2)))).mul(twinkle).mul(mix(float(.55), float(.12), smoothstep(0, .7, alt))).add(1);
    const light = pow(sc.w, .72).mul(thick).mul(scint).mul(brightness).mul(occlusion(d)).toVar();
    vColor.assign(sc.rgb.mul(light)); vCorner.assign(corner);
    const px = clamp(pow(sc.w, .22).mul(1.5), 1, 3.2).mul(screenSize.y.div(1080).max(.75)), visible = light.greaterThan(.0004).and(alt.greaterThan(-.01));
    return visible.select(vec4(clip.xy.add(corner.mul(px).mul(2).div(screenSize).mul(clip.w)), clip.w.mul(.99999), clip.w), vec4(2, 2, 2, 1));
  })();
  m.colorNode = Fn(() => { const d2 = dot(vCorner, vCorner); return vec4(vColor.mul(exp(d2.mul(-3.2)).sub(.04).max(0)), 1); })();
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = -90; mesh.name = 'Stars'; mesh.castShadow = mesh.receiveShadow = false; return mesh;
}

const galaxies = new WeakMap();
/** Equirectangular galactic map: glow, dust lanes and unresolved stars. Baked once per renderer. */
export function milkyWay(renderer, width = 2048) {
  let rt = galaxies.get(renderer); if (rt) return rt;
  rt = target(width, width / 2, { mips: true, wrap: THREE.RepeatWrapping, wrapT: THREE.ClampToEdgeWrapping, name: 'Milky Way' });
  // A loop to a limit the compiler cannot know: written out, sixteen copies of this noise kept the graphics process busy for three seconds of the first loading screen.
  const octaves = Fn(([p, n, gain]) => { const s = float(0).toVar(), a = float(1).toVar(), t = float(0).toVar(), k = float(1).toVar(), o = float(0).toVar(); Loop({ start: int(0), end: n, type: 'int', condition: '<' }, () => { s.addAssign(mx_noise_float(p.mul(k).add(o)).mul(a)); t.addAssign(a); a.mulAssign(gain); k.mulAssign(2.03); o.addAssign(7.7); }); return s.div(t); }, { p: 'vec3', n: 'int', gain: 'float', return: 'float' });
  const fbm = (p, n, gain = .5) => octaves(p, uniform(n, 'int'), float(gain));
  const size = rt.width, pass = new Pass('milky way', Fn(() => {
    const l = uv().x.sub(.5).mul(2 * PI).toVar(), b = uv().y.sub(.5).mul(PI).toVar(), d = vec3(cos(b).mul(cos(l)), sin(b), cos(b).mul(sin(l))).toVar();
    const warp = fbm(d.mul(3), 4).mul(.13).toVar(), bb = b.add(warp.mul(.55)).toVar(), centre = exp(l.mul(l).mul(-.75)).toVar();
    const width = mix(float(.11), float(.2), centre), disc = exp(bb.div(width).pow2().mul(-.5)).toVar(), wide = exp(abs(b).mul(-4.2)).mul(.2);
    const clouds = fbm(d.mul(6.5).add(3), 6, .58).mul(.9).add(.62).max(0).toVar(), dust = fbm(d.mul(vec3(5, 8.5, 5)).add(11), 6, .6).toVar();
    // the Great Rift: dark lanes hugging the plane, thickest toward the centre
    const lane = smoothstep(-.12, .3, dust.add(exp(bb.div(.055).pow2().mul(-1)).mul(centre.mul(.34).add(.17))).sub(.1)).mul(exp(bb.div(.17).pow2().mul(-1))).mul(.88);
    const glow = disc.mul(centre.mul(1.7).add(.55)).mul(clouds).add(wide).add(exp(l.mul(l).mul(-5).sub(b.mul(b).mul(24))).mul(.9)).mul(lane.oneMinus()).toVar();
    const tint = mix(vec3(.72, .84, 1.12), vec3(1.16, .95, .74), centre.mul(.65).add(lane.mul(.4)).clamp());
    const cell = floor(vec2(l.div(2 * PI).mul(size).mul(cos(b).max(.05)), b.div(PI).mul(size / 2))), h = fract(sin(dot(cell, vec2(127.1, 311.7))).mul(43758.5453)), speck = pow(h, 60).mul(glow.mul(2.2).add(.12)).mul(.3);
    return vec4(tint.mul(glow).add(speck), 1);

  })());
  pass.render(renderer, rt, { clear: true }); pass.dispose(); galaxies.set(renderer, rt); return rt;
}
/** Milky Way radiance (peak about 1) along a world direction. invRotation takes the world back to star space. */
export const sampleGalaxy = (map, dir, invRotation) => {
  const e = invRotation.mul(dir).toVar(), g = vec3(dot(e, vec3(GC.x, GC.y, GC.z)), dot(e, vec3(GP.x, GP.y, GP.z)), dot(e, vec3(GY.x, GY.y, GY.z))).toVar();
  return map.sample(vec2(atan(g.z, g.x).div(2 * PI).add(.5), asin(clamp(g.y, -1, 1)).div(PI).add(.5))).level(0).rgb;
};

/** The near side: maria, highlands, ray craters, at their real places. R: albedo, GB: slope. */
export function moonTexture() {
  const N = 256, px = new Uint8Array(N * N * 4), h = new Float32Array(N * N), al = new Float32Array(N * N), r = rng(1969), p1 = makePerlin(5, 16), p2 = makePerlin(6, 32), p3 = makePerlin(9, 64);
  const MARIA = [[-.25, .52, .33, 1], [.28, .46, .2, 1], [.48, .15, .24, 1], [.82, .29, .11, 1.1], [.76, -.1, .16, .9], [.56, -.26, .1, .8], [-.58, -.4, .12, .9], [-.25, -.35, .2, .75], [-.62, .22, .32, .85], [-.45, .02, .24, .75], [-.05, .8, .16, .45], [.12, .1, .1, .5], [.3, .74, .12, .35], [-.38, -.18, .16, .7]];
  const RAYS = [[-.14, -.68, .045, 1], [-.33, .17, .035, .7], [-.6, .13, .02, .6], [-.68, .4, .018, .8], [.55, -.14, .02, .3], [.42, -.5, .03, .3], [.62, .62, .02, .4]];
  const pits = Array.from({ length: 420 }, () => { const y = r.range(-1, .9), a = r.range(-1, 1); return [a, y, .008 + .05 * Math.pow(r(), 4)]; });
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = (i + .5) / N * 2 - 1, y = (j + .5) / N * 2 - 1, k = j * N + i, n1 = p1(x * 3 + 8, y * 3 + 8), n2 = p2(x * 8 + 9, y * 8 + 9), n3 = p3(x * 21 + 30, y * 21 + 30), wx = n1 * .1 + n2 * .06 + n3 * .025, wy = p1(x * 3 + 2, y * 3 + 11) * .1 - n2 * .05 + n3 * .02; let dry = 1;
    for (const [mx, my, mr, s] of MARIA) { const d = Math.hypot((x - mx + wx) / mr, (y - my + wy) / mr); if (d < 1.45) { const e = Math.min(1, Math.max(0, (1.45 - d) / .85)); dry *= 1 - Math.min(1, s) * e * e * (3 - 2 * e) * .96; } } const m = 1 - dry;
    let a = .92 - .44 * Math.min(1, m) + p2(x * 11 + 11, y * 11 + 11) * .07 + p3(x * 26 + 26, y * 26 + 26) * .06 * (1 - m * .6), z = p3(x * 14 + 14, y * 14 + 14) * .3 * (1 - m * .8);
    for (const [cx, cy, cr, s] of RAYS) { const dx = x - cx, dy = y - cy, d = Math.sqrt(dx * dx + dy * dy); if (d > s * 1.9) continue; const ang = Math.atan2(dy, dx), ray = Math.pow(Math.abs(Math.sin(ang * 5.5 + cx * 40) * Math.cos(ang * 3 + cy * 30)), 3); a += s * (.24 * Math.exp(-((d / cr) ** 2)) + .2 * ray * Math.exp(-d / (.42 * s)) * (d > cr ? 1 : 0)); }
    al[k] = a; h[k] = z;
  }
  for (const [cx, cy, cr] of pits) { // only the pixels each crater covers
    const px0 = v => Math.max(0, Math.min(N - 1, Math.round((v + 1) / 2 * N - .5))); for (let j = px0(cy - cr * 1.4); j <= px0(cy + cr * 1.4); j++) for (let i = px0(cx - cr * 1.4); i <= px0(cx + cr * 1.4); i++) {
      const x = (i + .5) / N * 2 - 1 - cx, y = (j + .5) / N * 2 - 1 - cy, d = Math.sqrt(x * x + y * y) / cr, k = j * N + i; if (d < 1.4) { h[k] += d < 1 ? -(1 - d * d) * cr * 26 : (1.4 - d) * cr * 26; al[k] += d > .85 && d < 1.15 ? .05 : -.02; }
    }
  }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = j * N + i, gx = h[j * N + Math.min(N - 1, i + 1)] - h[j * N + Math.max(0, i - 1)], gy = h[Math.min(N - 1, j + 1) * N + i] - h[Math.max(0, j - 1) * N + i], c = v => Math.max(0, Math.min(255, v * 255)); px[k * 4] = c(al[k]); px[k * 4 + 1] = c(.5 + gx * .35); px[k * 4 + 2] = c(.5 + gy * .35); px[k * 4 + 3] = 255; }
  const t = new THREE.DataTexture(px, N, N, THREE.RGBAFormat); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.name = 'Moon'; t.needsUpdate = true; return t;
}
