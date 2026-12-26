import { C } from '../vsl.js';
const weave = /* glsl */`
// Plain/twill weave. n: threads across the tile (must divide by the repeat), over: repeat length, stepn: diagonal step
// x: height, y: 1 warp on top, z: thread id, w: across-thread position
vec4 weave(vec2 uv, float n, float over, float stepn, float sd, float slub) {
  vec2 g = uv * n; vec2 w = vec2(gn(uv * vec2(n * 0.5, 9.0), vec2(n * 0.5, 9.0), sd), gn(uv * vec2(9.0, n * 0.5), vec2(9.0, n * 0.5), sd + 1.0)) * slub; g = g + w; vec2 i = floor(g); vec2 f = fract(g) - 0.5; float ph = fmod1(i.x + i.y * stepn, over); float up = step(0.5, ph);
  float tw = h1(vec2(fmod1(i.x, n), 1.0), sd + 2.0); float tf = h1(vec2(fmod1(i.y, n), 2.0), sd + 2.0);
  float pw = cos(f.x * PI) * (0.72 + 0.28 * cos(f.y * PI)); float pf = cos(f.y * PI) * (0.72 + 0.28 * cos(f.x * PI)); float a = pw * mix(0.45, 1.0, up); float b = pf * mix(1.0, 0.45, up);
  float isw = step(b, a); return vec4(max(a, b), isw, mix(tf, tw, isw), mix(f.y, f.x, isw));
}
`;
export const denim = {
  id: 'denim', size: [.12, .12], depth: .0005, res: 0, lib: weave, micro: true,
  shape: /* glsl */`vec4 v = weave(uv, 168.0, 3.0, 1.0, sd, 0.22); float fz = gn(uv * 500.0, vec2(500.0), sd + 5.0); float sl = gn(uv * vec2(84.0, 5.0), vec2(84.0, 5.0), sd + 6.0); return vec4(v.x * (0.75 + v.z * 0.25) * 0.8 + fz * 0.05, v.y, v.z, sl);`,
  shade: /* glsl */`
  float f = gn(uv * 420.0, vec2(420.0), sd + 21.0); vec3 ind = mix(${C('#152140')}, ${C('#33507f')}, sat(s.z * 0.5 + s.w * 0.4 + 0.25)); ind = mix(ind, ${C('#7f96b8')}, ss(0.55, 0.95, s.x) * 0.26 + ss(0.3, 0.8, f) * 0.10); vec3 we = ${C('#98a2b2')} * (0.8 + s.z * 0.3); vec3 a = mix(we, ind, s.y) * mix(0.45, 1.0, c.x);
  return mat4(vec4(a, 1.0), vec4(0.0, 0.0, 0.86 + f * 0.05, -1.0), vec4(0.0), vec4(0.0));`,
};
export const cotton = {
  id: 'cotton', size: [.1, .1], depth: .00035, res: 0, lib: weave, micro: true,
  shape: /* glsl */`
  float nx = 90.0; float ny = 120.0; vec2 g = uv * vec2(nx, ny); g.x += gn(uv * vec2(12.0, 30.0), vec2(12.0, 30.0), sd) * 0.12; vec2 i = floor(g); vec2 f = fract(g) - 0.5; float v = abs(f.x) * 1.1; float yy = fract(g.y + v * 0.9) - 0.5; float r = h1(vec2(i.x, 3.0), sd); float loopd = cos(yy * PI) * (0.55 + 0.45 * cos((abs(f.x) - 0.25) * TAU)); return vec4(loopd * 0.8 + gn(uv * 420.0, vec2(420.0), sd + 1.0) * 0.08, r, yy, 0.0);`,
  shade: /* glsl */`float cl = fb(uv * 6.0, vec2(6.0), sd + 21.0, 4); float f = gn(uv * 380.0, vec2(380.0), sd + 22.0); vec3 a = vec3(0.80) * (1.0 + cl * 0.05 + f * 0.06 + (s.y - 0.5) * 0.04) * mix(0.5, 1.0, c.x); return mat4(vec4(a, 1.0), vec4(0.0, 0.0, 0.90, -1.0), vec4(0.0), vec4(0.0));`,
};
export const canvas = {
  id: 'canvas', size: [.2, .2], depth: .0009, res: 0, lib: weave, micro: true,
  shape: /* glsl */`vec4 v = weave(uv, 120.0, 2.0, 1.0, sd, 0.30); return vec4(v.x * (0.7 + v.z * 0.3) * 0.85 + gn(uv * 400.0, vec2(400.0), sd + 5.0) * 0.05, v.y, v.z, v.w);`,
  shade: /* glsl */`float cl = fb(uv * 5.0, vec2(5.0), sd + 21.0, 5); float f = gn(uv * 360.0, vec2(360.0), sd + 22.0); vec3 a = vec3(0.72) * (0.92 + (s.z - 0.5) * 0.18 + cl * 0.08 + f * 0.08) * mix(0.42, 1.0, c.x); return mat4(vec4(a, 1.0), vec4(0.0, 0.0, 0.90 + f * 0.04, -1.0), vec4(0.0), vec4(0.0));`,
};
export const velvet = {
  id: 'velvet', size: [.6, .6], depth: .002, res: 1,
  shape: /* glsl */`float n = fb(wrp(uv * 5.0, vec2(5.0), sd, 0.5), vec2(5.0), sd + 1.0, 5); float p = gn(uv * 330.0, vec2(330.0), sd + 2.0); float r = gn(uv * vec2(110.0, 12.0), vec2(110.0, 12.0), sd + 3.0); return vec4(0.5 + n * 0.22 + p * 0.10 + r * 0.05, n, p, r);`,
  shade: /* glsl */`vec3 a = vec3(0.62) * (1.0 + s.y * 0.28 + s.z * 0.18 + s.w * 0.08) * mix(0.6, 1.0, c.x); return mat4(vec4(a, 1.0), vec4(0.0, 0.0, 0.94, -1.0), vec4(0.0), vec4(0.0));`,
};
// Amp cloth: heavy cords, two up two down, a bright metallic thread every sixth
export const grille = {
  id: 'grille', size: [.12, .12], depth: .0012, res: 0, lib: weave, micro: true,
  shape: /* glsl */`vec4 v = weave(uv, 72.0, 4.0, 1.0, sd, 0.10); vec2 g = floor(uv * 72.0); float met = step(4.5, fmod1(mix(g.y, g.x, v.y), 6.0)); float twist = 0.5 + 0.5 * sin((mix(uv.x, uv.y, v.y) * 72.0 * 2.0 + v.w) * TAU); return vec4(v.x * (0.86 + twist * 0.14) * 0.9, met, v.z, twist);`,
  shade: /* glsl */`float cl = fb(uv * 4.0, vec2(4.0), sd + 21.0, 3); vec3 a = vec3(0.75) * (0.75 + s.z * 0.35 + s.w * 0.15 + cl * 0.06); a = mix(a, vec3(0.95, 0.86, 0.62) * 1.0, s.y * 0.85); a = a * mix(0.22, 1.0, ss(0.1, 0.9, c.x)); return mat4(vec4(a, 1.0), vec4(0.0, 0.0, mix(0.86, 0.40, s.y), 1.0 - s.y * 0.8), vec4(0.0), vec4(0.0));`,
};
export const tolex = {
  id: 'tolex', size: [.25, .25], depth: .0011, res: 0,
  shape: /* glsl */`
  vec2 q = wrp(uv * vec2(52.0, 40.0), vec2(52.0, 40.0), sd, 0.35); vec4 v = vor(q, vec2(52.0, 40.0), sd, 1.0); vec4 u = vor(uv * vec2(118.0, 96.0), vec2(118.0, 96.0), sd + 1.0, 1.0); float a = sqrt(sat(v.z * 2.8)); float b = sqrt(sat(u.z * 2.6)); float fold = rdg(uv * vec2(12.0, 9.0), vec2(12.0, 9.0), sd + 2.0, 3);
  return vec4(0.12 + a * (0.50 + v.w * 0.20) + b * 0.16 - fold * 0.10, a, v.w, b);`,
  shade: /* glsl */`float cl = fb(uv * 4.0, vec2(4.0), sd + 21.0, 5); vec3 a = vec3(0.72) * (0.82 + s.y * 0.22 + cl * 0.06); a = a * mix(0.5, 1.0, c.x); a = mix(a, a * 1.3, ss(0.7, 1.0, s.x) * 0.3); return mat4(vec4(a, 1.0), vec4(0.0, 0.0, 0.50 + (1.0 - s.y) * 0.22 + cl * 0.06, -1.0), vec4(0.0), vec4(0.0));`,
};
export const leather = {
  id: 'leather', size: [.32, .32], depth: .0013, res: 1,
  shape: /* glsl */`
  vec2 q = wrp(uv * vec2(58.0, 58.0), vec2(58.0), sd, 0.6); vec4 v = vor(q, vec2(58.0), sd, 1.0); vec4 u = vor(uv * 150.0, vec2(150.0), sd + 1.0, 1.0); float peb = sqrt(sat(v.z * 2.4)); float sm = sqrt(sat(u.z * 2.2));
  float n1 = abs(gn(wrp(uv * 6.0, vec2(6.0), sd + 2.0, 0.5), vec2(6.0), sd + 2.0)); float n2 = abs(gn(wrp(uv * 13.0, vec2(13.0), sd + 3.0, 0.5), vec2(13.0), sd + 3.0)); float crease = (1.0 - ss(0.0, 0.055, n1)) * 0.9 + (1.0 - ss(0.0, 0.06, n2)) * 0.5 * ss(-0.1, 0.4, gn(uv * 4.0, vec2(4.0), sd + 4.0)); float pore = (1.0 - ss(0.05, 0.16, vor1(uv * 100.0, vec2(100.0), sd + 5.0, 1.0).x));
  return vec4(0.30 + peb * 0.28 + sm * 0.10 + fb(uv * 5.0, vec2(5.0), sd + 6.0, 4) * 0.20 - crease * 0.24 - pore * 0.08, sat(crease), v.w, peb);`,
  shade: /* glsl */`float cl = fb(uv * 5.0, vec2(5.0), sd + 21.0, 6); float f = fb(uv * 160.0, vec2(160.0), sd + 22.0, 3); float worn = ss(0.52, 0.80, s.x + cl * 0.18); vec3 a = vec3(0.60) * (1.0 + cl * 0.16 + f * 0.08 + (s.z - 0.5) * 0.08); a = mix(a, vec3(0.88, 0.80, 0.70), worn * 0.32); a = a * (1.0 - s.y * 0.30) * mix(0.45, 1.0, c.x); return mat4(vec4(a, 1.0), vec4(0.0, 0.0, 0.44 + (1.0 - s.w) * 0.20 + f * 0.05 - worn * 0.10 + s.y * 0.10, -1.0), vec4(0.0), vec4(0.0));`,
};
export const carpet = {
  id: 'carpet', size: [.5, .5], depth: .006, res: 1,
  shape: /* glsl */`vec2 v = vor1(uv * 150.0, vec2(150.0), sd, 0.9); float t = 1.0 - ss(0.0, 0.62, v.x); float n = fb(uv * 6.0, vec2(6.0), sd + 1.0, 5); return vec4(0.35 + t * 0.45 + (v.y - 0.5) * 0.18 + n * 0.14, t, v.y, n);`,
  shade: /* glsl */`float f = gn(uv * 420.0, vec2(420.0), sd + 21.0); vec3 a = vec3(0.68) * (0.72 + s.z * 0.45 + f * 0.14 + s.w * 0.18); a = mix(a, a * vec3(0.7, 0.62, 0.52), ss(0.1, 0.6, s.w) * 0.6); return mat4(vec4(a * mix(0.30, 1.0, ss(0.1, 0.9, c.x)), 1.0), vec4(0.0, 0.0, 0.96, -1.0), vec4(0.0), vec4(0.0));`,
};
