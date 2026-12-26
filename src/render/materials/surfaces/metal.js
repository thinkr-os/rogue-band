import { C } from '../vsl.js';
// Metal sets store metalness in aux, so paint, rust and dirt read as dielectric.
export const steel_brushed = {
  id: 'steel_brushed', size: [.6, .6], depth: .0002, res: 1, metal: true,
  shape: /* glsl */`
  float a = gn(uv * vec2(5.0, 420.0), vec2(5.0, 420.0), sd) * 0.5 + gn(uv * vec2(11.0, 210.0), vec2(11.0, 210.0), sd + 1.0) * 0.35 + gn(uv * vec2(3.0, 64.0), vec2(3.0, 64.0), sd + 2.0) * 0.3;
  float sx = scr(uv * 7.0, vec2(7.0), sd + 3.0, 1.35, 0.005, 0.0, 0.9);
  return vec4(0.55 + a * 0.3 - sx * 0.4, a, sx, 0.0);`,
  shade: /* glsl */`
  float cl = fb(uv * 3.0, vec2(3.0), sd + 21.0, 5); vec3 a = vec3(0.560, 0.565, 0.575) * (1.0 + s.y * 0.10 + cl * 0.05); float smg = ss(-0.3, 0.8, fb(uv * vec2(3.0, 17.0), vec2(3.0, 17.0), sd + 22.0, 5));
  return mat4(vec4(a, 1.0), vec4(0.0, 0.0, 0.30 + s.y * 0.09 + smg * 0.07 + s.z * 0.1, 1.0), vec4(0.0), vec4(0.0));`,
};
// Neutral polished metal: tint supplies the reflectance (chrome, brass, copper, black chrome)
export const metal_polished = {
  id: 'metal_polished', size: [.5, .5], depth: .00004, res: 1, metal: true,
  shape: /* glsl */`
  float sw = 0.0; for (int i = 0; i < 3; i++) { float p = 9.0 + float(i) * 8.0; sw = max(sw, scr(uv * p, vec2(p), sd + float(i) * 3.0, 1.35, 0.0045, 0.0, 6.28)); }
  float pit = 1.0 - ss(0.05, 0.13, vor1(uv * 40.0, vec2(40.0), sd + 9.0, 1.0).x); pit = pit * step(0.93, vor1(uv * 40.0, vec2(40.0), sd + 9.0, 1.0).y);
  return vec4(0.6 - sw * 0.3 - pit * 0.5, sw, pit, fb(uv * 5.0, vec2(5.0), sd + 10.0, 5));`,
  shade: /* glsl */`
  float smg = ss(0.05, 0.75, s.w); float dull = ss(0.2, 0.8, fb(uv * vec2(9.0, 4.0), vec2(9.0, 4.0), sd + 22.0, 5));
  return mat4(vec4(vec3(1.0) * (1.0 - s.z * 0.6 - dull * 0.05), 1.0), vec4(0.0, 0.0, 0.055 + smg * 0.085 + dull * 0.07 + s.y * 0.11 + s.z * 0.5, 1.0 - s.z * 0.7), vec4(0.0), vec4(0.0));`,
};
export const brass = {
  id: 'brass', size: [.5, .5], depth: .0002, res: 1, metal: true,
  shape: /* glsl */`
  float n = fb(uv * 6.0, vec2(6.0), sd, 6); float sw = scr(uv * 11.0, vec2(11.0), sd + 1.0, 1.35, 0.006, 0.0, 6.28); vec2 sp = vor1(wrp(uv * 34.0, vec2(34.0), sd + 3.0, 0.7), vec2(34.0), sd + 2.0, 1.0); float sr = 0.03 + fract(sp.y * 41.0) * 0.20; float spot = (1.0 - ss(sr * 0.5, sr, sp.x)) * step(0.93 - sat(n) * 0.7, sp.y);
  return vec4(0.6 + n * 0.1 - sw * 0.25 - spot * 0.12, n, spot, sw);`,
  shade: /* glsl */`
  float t = ss(0.0, 0.95, s.y + 0.25 * fb(uv * 26.0, vec2(26.0), sd + 21.0, 4)); vec3 a = mix(vec3(0.887, 0.700, 0.360), vec3(0.560, 0.360, 0.150), t * 0.75); a = mix(a, vec3(0.180, 0.105, 0.050), s.z * 0.8); a = mix(a, vec3(0.94, 0.78, 0.46), s.w * 0.5);
  return mat4(vec4(a, 1.0), vec4(0.0, 0.0, 0.17 + t * 0.24 + s.z * 0.25 - s.w * 0.02, 1.0 - s.z * 0.35), vec4(0.0), vec4(0.0));`,
};
export const gold_leaf = {
  id: 'gold_leaf', size: [.64, .64], depth: .0012, res: 1, metal: true,
  // 80 mm leaves laid with overlaps, cracked over red bole
  shape: /* glsl */`
  vec2 g = uv * 8.0; vec2 w = vec2(gn(uv * vec2(8.0, 40.0), vec2(8.0, 40.0), sd), gn(uv * vec2(40.0, 8.0), vec2(40.0, 8.0), sd + 1.0)) * 0.07; vec2 id = floor(g + w); vec2 f = fract(g + w); vec3 r = h3(fmod2(id, vec2(8.0)), sd);
  float lap = 1.0 - ss(0.0, 0.035, min(f.x, f.y)); float lip = 1.0 - ss(0.0, 0.012, abs(min(f.x, f.y) - 0.035));
  float wr = rdg(uv * 26.0 + r.xy * 8.0, vec2(26.0), sd + 2.0, 4); float n = fb(uv * 14.0, vec2(14.0), sd + 3.0, 6);
  float tear = ss(0.36, 0.42, n + lap * -0.3 + (r.z - 0.5) * 0.35); float cr = crk(uv * 30.0, vec2(30.0), sd + 4.0, 0.05, 0.60); tear = max(tear, cr);
  return vec4(0.5 + lap * 0.10 + wr * 0.14 + n * 0.12 - tear * 0.10 + lip * 0.03, tear, r.x, lap);`,
  shade: /* glsl */`
  float f = fb(uv * 60.0, vec2(60.0), sd + 21.0, 4); vec3 a = mix(vec3(1.0, 0.70, 0.29), vec3(0.94, 0.62, 0.22), s.z); a = a * (1.0 + f * 0.10 + s.w * 0.04); vec3 bole = ${C('#6e2414')} * (1.0 + f * 0.5); vec3 col = mix(a, bole, s.y * 0.9); float gr = ss(0.4, 1.0, 1.0 - c.x); col = mix(col, ${C('#3a2817')}, gr * 0.6);
  return mat4(vec4(col, 1.0), vec4(0.0, 0.0, 0.23 + f * 0.10 + s.y * 0.40 + s.z * 0.06, 1.0 - s.y * 0.95), vec4(0.0), vec4(0.0));`,
};
export const steel_rusted = {
  id: 'steel_rusted', size: [1.4, 1.4], depth: .0035, res: 1, metal: true,
  shape: /* glsl */`
  float n = fb(wrp(uv * 4.0, vec2(4.0), sd, 0.3), vec2(4.0), sd + 1.0, 7); float m = fb(uv * 30.0, vec2(30.0), sd + 2.0, 5); float rust = ss(-0.30, 0.05, n + m * 0.25);
  vec2 v = vor1(uv * 90.0, vec2(90.0), sd + 3.0, 1.0); float pit = (1.0 - ss(0.10, 0.42, v.x)) * step(0.45, v.y); float flk = ss(0.22, 0.26, n + m * 0.2 + gn(uv * 60.0, vec2(60.0), sd + 4.0) * 0.1); vec4 pl = vor(uv * 34.0 + vec2(m, n) * 0.6, vec2(34.0), sd + 5.0, 1.0);
  float scale = flk * ss(0.0, 0.10, pl.z) * (0.4 + pl.w * 0.6);
  float h = 0.45 + rust * (0.10 + m * 0.16 - pit * 0.12) + scale * 0.26 + fb(uv * 200.0, vec2(200.0), sd + 6.0, 3) * 0.06 * rust;
  return vec4(h, rust, scale, n);`,
  shade: /* glsl */`
  float m = fb(uv * 24.0, vec2(24.0), sd + 21.0, 6); float f = fb(uv * 240.0, vec2(240.0), sd + 22.0, 3); float t = sat(0.5 + m * 0.42 + s.w * 0.5 + fb(uv * 90.0, vec2(90.0), sd + 27.0, 4) * 0.25);
  vec3 a = mix(${C('#2a1d18')}, ${C('#533526')}, ss(0.05, 0.55, t)); a = mix(a, ${C('#6f4830')}, ss(0.50, 0.95, t)); a = mix(a, ${C('#94704d')}, ss(0.90, 1.2, t + f * 0.3)); a = mix(a, ${C('#1f1714')}, s.z * 0.5); a = a * (1.0 + f * 0.40);
  float run = ss(0.1, 0.8, fb(uv * vec2(34.0, 2.0), vec2(34.0, 2.0), sd + 23.0, 4)); vec3 mt = vec3(0.33, 0.32, 0.31) * (1.0 + f * 0.2) * mix(vec3(1.0), vec3(0.62, 0.47, 0.38), sat(run + m * 0.6 + 0.25)); vec3 col = mix(mt, a, ss(0.0, 0.8, s.y)); col = mix(col, ${C('#6b3216')}, run * 0.3); col = col * mix(0.55, 1.0, c.x);
  return mat4(vec4(col, 1.0), vec4(0.0, 0.0, mix(0.46 + m * 0.10, 0.90 + f * 0.06, s.y), (1.0 - s.y) * 0.95), vec4(0.0), vec4(0.0));`,
};
// Enamel over primer over steel. Paint stays near white so tint sets the colour; chips stay untinted through metalness/aux.
export const steel_painted = {
  id: 'steel_painted', size: [1.2, 1.2], depth: .0009, res: 1, metal: true,
  shape: /* glsl */`
  float n = fb(uv * 5.0, vec2(5.0), sd, 7); float e = gn(uv * 90.0, vec2(90.0), sd + 1.0) + gn(uv * 210.0, vec2(210.0), sd + 11.0) * 0.6; float zone = ss(-0.15, 0.45, fb(uv * 3.0, vec2(3.0), sd + 12.0, 4));
  float kn = 0.0; float kr = 0.0; for (int i = 0; i < 3; i++) { float c = 16.0 + float(i) * 17.0; vec2 v = vor1(wrp(uv * c, vec2(c), sd + 2.0 + float(i), 0.6), vec2(c), sd + 2.0 + float(i), 1.0); float on = step(0.990 - zone * 0.10, v.y); float r = 0.04 + pow(fract(v.y * 370.0), 2.0) * 0.20; kn = max(kn, on * (1.0 - ss(r, r + 0.03, v.x + e * 0.085))); kr = max(kr, on * (1.0 - ss(r + 0.02, r + 0.05, v.x + e * 0.085))); }
  float chip = max(ss(0.565, 0.575, n + e * 0.05), kn); float ring = max(ss(0.545, 0.56, n + e * 0.05), kr);
  float sx = max(scr(uv * 8.0, vec2(8.0), sd + 3.0, 1.35, 0.007, 0.2, 1.8), scr(uv * 19.0, vec2(19.0), sd + 4.0, 1.3, 0.008, 0.0, 6.28) * 0.7);
  float peel = gn(uv * 130.0, vec2(130.0), sd + 5.0) * 0.02 + gn(uv * 70.0, vec2(70.0), sd + 6.0) * 0.02;
  return vec4(0.80 + peel - chip * 0.55 - sx * 0.22 + (ring - chip) * 0.05, chip, sat(ring - chip), sx);`,
  shade: /* glsl */`
  float f = fb(uv * 160.0, vec2(160.0), sd + 21.0, 4); float cl = fb(uv * 3.0, vec2(3.0), sd + 22.0, 5); vec3 p = vec3(0.80) * (1.0 + cl * 0.07 + f * 0.02); p = mix(p, vec3(0.95), s.w * 0.35);
  float r = ss(-0.2, 0.35, fb(uv * 30.0, vec2(30.0), sd + 23.0, 4) + 0.15); vec3 u = mix(vec3(0.30, 0.29, 0.285), mix(${C('#36221a')}, ${C('#694631')}, 0.5 + f), r); p = mix(p, vec3(0.42, 0.40, 0.38), s.z * 0.30); vec3 col = mix(p, u, s.y);
  float bleed = ss(0.15, 0.8, fb(uv * vec2(44.0, 3.0), vec2(44.0, 3.0), sd + 24.0, 4)) * 0.30; col = mix(col, col * vec3(0.62, 0.45, 0.32), bleed * (1.0 - s.y)); col = col * mix(0.6, 1.0, c.x);
  return mat4(vec4(col, 1.0), vec4(0.0, 0.0, mix(0.34 + cl * 0.09 + s.w * 0.25 + bleed * 0.2, 0.45 + r * 0.45, s.y), 1.0 - s.y), vec4(0.0), vec4(0.0));`,
};
export const steel_galvanised = {
  id: 'steel_galvanised', size: [.9, .9], depth: .0003, res: 1, metal: true,
  shape: /* glsl */`
  vec2 q = wrp(uv * 26.0, vec2(26.0), sd, 0.45); vec4 v = vor(q, vec2(26.0), sd, 1.0); float a = v.w * TAU; vec2 d = vec2(cos(a), sin(a)); float fe = gn((uv.x * d.x + uv.y * d.y) * vec2(420.0, 420.0) + v.w * 50.0, vec2(4096.0), sd + 1.0);
  return vec4(0.5 + (v.w - 0.5) * 0.25 + fe * 0.10 - (1.0 - ss(0.0, 0.05, v.z)) * 0.12, v.w, fe, v.z);`,
  shade: /* glsl */`
  float cl = fb(uv * 4.0, vec2(4.0), sd + 21.0, 6); float f = fb(uv * 120.0, vec2(120.0), sd + 22.0, 4); vec3 a = mix(vec3(0.42, 0.44, 0.46), vec3(0.72, 0.74, 0.76), ss(0.0, 1.0, s.y)) * (1.0 + s.z * 0.12); float wr = ss(0.18, 0.6, cl + f * 0.2); a = mix(a, vec3(0.66, 0.67, 0.66), wr * 0.7);
  float drip = ss(0.3, 0.8, fb(uv * vec2(30.0, 2.0), vec2(30.0, 2.0), sd + 23.0, 4)); a = a * (1.0 - drip * 0.25);
  return mat4(vec4(a, 1.0), vec4((s.y - 0.5) * 0.05, (h1(vec2(floor(s.y * 999.0), 1.0), sd) - 0.5) * 0.05, 0.30 + s.y * 0.18 + s.z * 0.05 + wr * 0.35 + drip * 0.1, 1.0 - wr * 0.75), vec4(0.0), vec4(0.0));`,
};
// Lozenge tread, 24 mm bars at +-45 degrees on a 33 mm half pitch
export const tread_plate = {
  id: 'tread_plate', size: [.8, .8], depth: .0022, res: 2, metal: true,
  shape: /* glsl */`
  vec2 g = uv * 24.0; vec2 i = floor(g); vec2 f = (fract(g) - 0.5) * 33.33; float odd = fmod1(i.x + i.y, 2.0); vec2 p = rot2(f, 0.7853982 + odd * 1.5707963); vec3 r = h3(i, sd);
  float d = length(vec2(max(abs(p.x) - 7.5, 0.0) * 0.8, p.y)) - 3.7 * (1.0 - 0.45 * pow(sat(abs(p.x) / 13.0), 2.0)); float bar = 1.0 - ss(-1.7, 0.7, d);
  float n = fb(uv * 40.0, vec2(40.0), sd + 1.0, 5); float ham = gn(uv * 90.0, vec2(90.0), sd + 2.0) * 0.02; float sx = max(scr(uv * 9.0, vec2(9.0), sd + 3.0, 1.35, 0.006, 0.4, 2.4), scr(uv * 21.0, vec2(21.0), sd + 4.0, 1.3, 0.007, 0.0, 6.28) * 0.6); float dent = (1.0 - ss(0.0, 0.22, vor1(uv * 11.0, vec2(11.0), sd + 5.0, 1.0).x)) * 0.10 * step(0.7, vor1(uv * 11.0, vec2(11.0), sd + 5.0, 1.0).y);
  return vec4(0.18 + bar * (0.72 + r.x * 0.05) + ham + n * 0.02 - sx * 0.10 * (0.3 + bar) - dent * bar, bar, n, sx);`,
  shade: /* glsl */`
  float cl = fb(uv * 4.0, vec2(4.0), sd + 21.0, 6); float f = fb(uv * 200.0, vec2(200.0), sd + 22.0, 3); float top = ss(0.55, 1.0, s.y); vec3 a = vec3(0.44, 0.44, 0.45) * (1.0 + cl * 0.08 + f * 0.06); a = mix(a, vec3(0.62, 0.62, 0.62), top * 0.8); a = mix(a, vec3(0.70), s.w * 0.4);
  float gr = sat((1.0 - top) * (0.42 + ss(-0.4, 0.9, cl * 0.5 + s.z) * 0.34) + (1.0 - c.x) * 0.5); vec3 dirt = mix(${C('#2b2622')}, ${C('#51422f')}, 0.5 + f); float rs = ss(0.25, 0.75, s.z + cl * 0.15) * (1.0 - top); dirt = mix(dirt, ${C('#7a431f')}, rs * 0.8); a = mix(a, dirt, gr * 0.72);
  return mat4(vec4(a, 1.0), vec4(0.0, 0.0, mix(0.42 + f * 0.05, 0.26, top) + gr * 0.38 + s.w * 0.06, 1.0 - gr * 0.75), vec4(0.0), vec4(0.0));`,
};
export const corrugated = {
  id: 'corrugated', size: [1.216, 1.216], depth: .018, res: 1, metal: true,
  shape: /* glsl */`
  float w = 0.5 + 0.5 * sin(uv.x * TAU * 16.0); float n = fb(uv * 5.0, vec2(5.0), sd, 6); vec2 s1 = vec2(fract(uv.x * 4.0) - 0.125, fract(uv.y * 2.0) - 0.5) * vec2(304.0, 608.0); float scw = 1.0 - ss(5.5, 7.0, length(s1)); float wash = 1.0 - ss(8.5, 10.0, length(s1));
  return vec4(0.08 + w * 0.80 + n * 0.02 + max(scw * 0.10, wash * 0.05), n, max(scw, wash * 0.5), w);`,
  shade: /* glsl */`
  float m = fb(uv * 22.0, vec2(22.0), sd + 21.0, 5); float f = fb(uv * 180.0, vec2(180.0), sd + 22.0, 3); float run = ss(-0.1, 0.7, fb(uv * vec2(48.0, 2.0), vec2(48.0, 2.0), sd + 23.0, 5) + (1.0 - ss(0.0, 0.25, uv.y)) * 0.5 + s.y * 0.3);
  vec3 a = vec3(0.52, 0.53, 0.54) * (1.0 + m * 0.14 + f * 0.08); float r = sat(run * ss(-0.3, 0.4, s.y + m * 0.3)); vec3 ru = mix(${C('#5a2a16')}, ${C('#a4602c')}, 0.5 + m * 0.8 + f * 0.4); a = mix(a, ru, r); a = a * mix(0.55, 1.0, c.x);
  return mat4(vec4(a, 1.0), vec4(0.0, 0.0, 0.40 + m * 0.08 + r * 0.46, 1.0 - r), vec4(0.0), vec4(0.0));`,
};
