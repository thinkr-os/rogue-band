import { C } from '../vsl.js';
export const plastic = {
  id: 'plastic', size: [.2, .2], depth: .00016, res: 0,
  shape: /* glsl */`vec4 v = vor(uv * 210.0, vec2(210.0), sd, 1.0); float sx = scr(uv * 8.0, vec2(8.0), sd + 1.0, 1.35, 0.006, 0.0, 6.28); return vec4(0.4 + sqrt(sat(v.z * 2.5)) * 0.3 + fb(uv * 60.0, vec2(60.0), sd + 2.0, 3) * 0.1 - sx * 0.25, sx, v.w, fb(uv * 4.0, vec2(4.0), sd + 3.0, 5));`,
  shade: /* glsl */`vec3 a = vec3(0.78) * (1.0 + s.w * 0.05 + s.y * 0.10); return mat4(vec4(a, 1.0), vec4(0.0, 0.0, 0.46 + s.w * 0.10 + s.y * 0.10, -1.0), vec4(0.0), vec4(0.0));`,
};
export const rubber = {
  id: 'rubber', size: [.3, .3], depth: .0003, res: 0,
  shape: /* glsl */`float n = fb(uv * 120.0, vec2(120.0), sd, 4); float cl = fb(uv * 5.0, vec2(5.0), sd + 1.0, 6); float sx = scr(uv * 10.0, vec2(10.0), sd + 2.0, 1.35, 0.008, 0.4, 2.0); return vec4(0.5 + n * 0.25 - sx * 0.2, cl, sx, n);`,
  shade: /* glsl */`float d = ss(0.05, 0.9, s.y * 0.6 + s.w * 0.5 + fb(uv * 24.0, vec2(24.0), sd + 21.0, 4) * 0.4); vec3 a = ${C('#1b1b1c')} * (1.0 + s.y * 0.2); a = mix(a, ${C('#6b6760')}, d * 0.14 + s.z * 0.16); return mat4(vec4(a / 0.05 * 0.05, 1.0), vec4(0.0, 0.0, 0.70 + d * 0.18 + s.w * 0.05 - s.z * 0.06, -1.0), vec4(0.0), vec4(0.0));`,
};
export const cone_paper = {
  id: 'cone_paper', size: [.15, .15], depth: .0004, res: 0,
  shape: /* glsl */`float f = 0.0; for (int i = 0; i < 4; i++) { float n = 20.0 + float(i) * 9.0; f = max(f, scr(uv * n, vec2(n), sd + float(i) * 3.0, 1.38, 0.05, 0.0, 6.28)); } float n = fb(uv * 50.0, vec2(50.0), sd + 20.0, 4); return vec4(0.45 + f * 0.25 + n * 0.16, f, n, 0.0);`,
  shade: /* glsl */`float cl = fb(uv * 4.0, vec2(4.0), sd + 21.0, 4); vec3 a = ${C('#2e2c2b')} * (1.0 + s.z * 0.35 + s.y * 0.45 + cl * 0.15); return mat4(vec4(a * mix(0.6, 1.0, c.x), 1.0), vec4(0.0, 0.0, 0.90 - s.y * 0.08, -1.0), vec4(0.0), vec4(0.0));`,
};
// Nitro lacquer: flat colour, checking cracks, buffing swirls. aux carries the crack mask.
export const lacquer = {
  id: 'lacquer', size: [.4, .4], depth: .00005, res: 1,
  shape: /* glsl */`float cr = crk(uv * vec2(5.0, 3.0), vec2(5.0, 3.0), sd, 0.0032, 0.55); float cr2 = crk(uv * vec2(13.0, 5.0), vec2(13.0, 5.0), sd + 1.0, 0.005, 0.70) * 0.6; float sw = 0.0; for (int i = 0; i < 3; i++) { float p = 8.0 + float(i) * 7.0; sw = max(sw, scr(uv * p, vec2(p), sd + 2.0 + float(i) * 3.0, 1.38, 0.0035, 0.0, 6.28)); } float pl = gn(uv * 34.0, vec2(34.0), sd + 9.0); return vec4(0.6 + pl * 0.05 - max(cr, cr2) * 0.4 - sw * 0.06, max(cr, cr2), sw, pl);`,
  shade: /* glsl */`float sm = fb(uv * 5.0, vec2(5.0), sd + 21.0, 5); vec3 a = vec3(0.90) * (1.0 - s.y * 0.35); return mat4(vec4(a, 1.0), vec4(0.0, 0.0, 0.10 + ss(0.1, 0.8, sm) * 0.07 + s.z * 0.10 + s.y * 0.25, 1.0 - s.y), vec4(0.0), vec4(0.0));`,
};
export const laminate = {
  id: 'laminate', size: [.24, .24], depth: .0005, res: 0,
  shape: /* glsl */`vec2 g = uv * vec2(40.0, 24.0); vec2 a = vec2(fract(g.x) - 0.5, fract(g.y) - 0.5); vec2 b = vec2(fract(g.x + 0.5) - 0.5, fract(g.y + 0.5) - 0.5); vec2 s1 = vec2(6.0, 10.0); float d = min(length(a * s1), length(b * s1)); float hx = 1.0 - ss(2.1, 2.8, d); float sx = scr(uv * 6.0, vec2(6.0), sd, 1.35, 0.008, 0.0, 6.28); return vec4(0.3 + hx * 0.45 - sx * 0.3 * hx, hx, sx, fb(uv * 5.0, vec2(5.0), sd + 1.0, 5));`,
  shade: /* glsl */`vec3 a = vec3(0.75) * (1.0 + s.w * 0.08 + s.z * 0.5); return mat4(vec4(a * mix(0.6, 1.0, c.x), 1.0), vec4(0.0, 0.0, 0.42 + s.w * 0.10 + (1.0 - s.y) * 0.12 + s.z * 0.15, -1.0), vec4(0.0), vec4(0.0));`,
};
export const skin = {
  id: 'skin', size: [.07, .07], depth: .00016, res: 0,
  // pores and the criss-cross furrows between them. aux: oiliness
  shape: /* glsl */`vec4 v = vor(wrp(uv * 58.0, vec2(58.0), sd, 0.4), vec2(58.0), sd, 1.0); vec4 u = vor(uv * 120.0, vec2(120.0), sd + 1.0, 1.0); vec2 p = vor1(uv * 34.0, vec2(34.0), sd + 2.0, 1.0); float pore = (1.0 - ss(0.04, 0.17, p.x)) * step(0.35, p.y); float fur = 1.0 - ss(0.0, 0.16, v.z); float fu2 = 1.0 - ss(0.0, 0.20, u.z); return vec4(0.62 + fb(uv * 14.0, vec2(14.0), sd + 3.0, 4) * 0.12 - fur * 0.20 - fu2 * 0.09 - pore * 0.42, pore, fur, v.w);`,
  shade: /* glsl */`float cl = fb(uv * 3.0, vec2(3.0), sd + 21.0, 5); float md = fb(uv * 11.0, vec2(11.0), sd + 22.0, 4); vec3 a = vec3(0.88, 0.86, 0.85) * (1.0 + md * 0.05); a = a * mix(vec3(1.0), vec3(1.02, 0.95, 0.94), ss(-0.1, 0.6, cl)); a = a * (1.0 - s.y * 0.20 - s.z * 0.05); vec2 fr = vor1(uv * 9.0, vec2(9.0), sd + 23.0, 1.0); a = a * mix(vec3(1.0), vec3(0.78, 0.62, 0.52), (1.0 - ss(0.04, 0.12, fr.x)) * step(0.80, fr.y) * 0.7); return mat4(vec4(a, 1.0), vec4(0.0, 0.0, 0.47 + md * 0.06 + s.z * 0.05 + s.y * 0.14 - cl * 0.05, -1.0), vec4(0.0), vec4(0.0));`,
};
export const wax = {
  id: 'wax', size: [.4, .4], depth: .010, res: 0,
  shape: /* glsl */`float n = fb(uv * vec2(9.0, 3.0), vec2(9.0, 3.0), sd, 4); float x = uv.x * 15.0 + gn(uv * vec2(15.0, 4.0), vec2(15.0, 4.0), sd + 1.0) * 0.5; float id = floor(x); float f = fract(x) - 0.5; vec3 r = h3(vec2(fmod1(id, 15.0), 1.0), sd); float yy = fract(uv.y + r.x); float body = ss(0.06, 0.10, yy) * step(0.25, r.y) * (1.0 - ss(0.30 + r.z * 0.35, 0.62 + r.z * 0.35, yy)); float run = sqrt(sat(1.0 - pow(f / (0.30 + r.z * 0.16), 2.0))) * body; float bead = sqrt(sat(1.0 - (f * f * 9.0 + pow((yy - 0.115) * 15.0, 2.0)))) * step(0.25, r.y); return vec4(0.30 + max(run * 0.34, bead * 0.50) + n * 0.12, max(run, bead), n, 0.0);`,
  shade: /* glsl */`float cl = fb(uv * 6.0, vec2(6.0), sd + 21.0, 5); vec3 a = vec3(0.86, 0.82, 0.72) * (1.0 + cl * 0.05) * mix(0.75, 1.0, c.x); return mat4(vec4(a, 1.0), vec4(0.0, 0.0, 0.34 + cl * 0.10, -1.0), vec4(0.0), vec4(0.0));`,
};
// Shared by every surface at run time. A: soft clouds, stains with tide lines, smears (srgb slot, stored linear below). B unused.
export const grunge = {
  id: 'grunge', size: [2, 2], depth: .001, res: 1,
  shape: /* glsl */`
  float a = 0.5 + 0.5 * fb(uv * 3.0, vec2(3.0), sd, 7); float st = 0.0; for (int i = 0; i < 3; i++) { float n = 3.0 + float(i) * 3.0; vec2 q = wrp(uv * n, vec2(n), sd + float(i), 0.35); vec2 v = vor1(q, vec2(n), sd + 3.0 + float(i), 1.0); float r = 0.18 + v.y * 0.22; float on = step(0.45, fract(v.y * 7.0)); st = max(st, on * ((1.0 - ss(r - 0.015, r, v.x)) * 0.35 + exp(-pow((v.x - r) * 38.0, 2.0)) * 0.65)); } st = sat(st * 0.8 + 0.3 * ss(0.0, 0.8, fb(uv * 6.0, vec2(6.0), sd + 9.0, 6)));
  float sm = 0.5 + 0.35 * fb(rot2(uv, 0.0) * vec2(4.0, 13.0), vec2(4.0, 13.0), sd + 10.0, 5) + 0.25 * fb(uv * vec2(17.0, 6.0), vec2(17.0, 6.0), sd + 11.0, 4);
  float sx = 0.0; for (int i = 0; i < 4; i++) { float n = 4.0 + float(i) * 6.0; sx = max(sx, scr(uv * n, vec2(n), sd + 12.0 + float(i) * 2.0, 1.38, 0.006, 0.0, 6.28)); }
  return vec4(a, st, sm, sx);`,
  shade: /* glsl */`
  vec2 g = uv * 7.0; vec2 i = floor(g); vec3 r = h3(i, sd + 40.0); vec2 p = rot2(fract(g) - 0.5 - (r.xy - 0.5) * 0.4, r.z * 6.28) * vec2(0.286, 0.286); float e = length(p / vec2(0.0085, 0.0115) * 0.115 / 0.115); vec2 pc = p + vec2(0.0, 0.004); float ridge = 0.5 + 0.5 * sin((length(pc * vec2(1.0, 0.72)) * 11500.0 + atan2(pc.y, pc.x) * 1.0 + gn(uv * 90.0, vec2(90.0), sd + 41.0) * 3.0)); float fp = (1.0 - ss(0.75, 1.0, e)) * (0.35 + 0.65 * ridge) * step(0.35, r.x) * ss(-0.5, 0.2, gn(uv * 40.0, vec2(40.0), sd + 42.0));
  return mat4(vec4(vec3(s.y, s.z, fp), 1.0), vec4(0.0, 0.0, s.w, s.x), vec4(0.0), vec4(0.0));`,
};
export const micro_grain = {
  id: 'micro_grain', size: [.25, .25], depth: .0006, res: 1, aniso: 4,
  shape: /* glsl */`float n = fb(uv * 60.0, vec2(60.0), sd, 5); vec2 v = vor1(uv * 90.0, vec2(90.0), sd + 1.0, 1.0); float pit = (1.0 - ss(0.08, 0.32, v.x)) * step(0.66, v.y); return vec4(0.6 + n * 0.28 - pit * 0.35, pit, n, 0.0);`,
  shade: /* glsl */`return mat4(vec4(vec3(sat(0.5 + s.z * 0.55 - s.y * 0.30)), 1.0), vec4(0.0, 0.0, sat(0.5 + s.z * 0.3 + s.y * 0.2), -1.0), vec4(0.0), vec4(0.0));`,
};
