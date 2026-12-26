import { C } from '../vsl.js';
const boot = /* glsl */`
// Boot print in metres, heel at the origin, toe at +y. x: depression, y: lug pattern
vec2 bootprint(vec2 p) {
  float sole = length(vec2(p.x / 0.052, (p.y - 0.185) / 0.095)); float heel = length(vec2(p.x / 0.040, (p.y - 0.035) / 0.040)); float arch = rbox(p - vec2(0.004, 0.09), vec2(0.026, 0.06), 0.02);
  float d = min(min((sole - 1.0) * 0.05, (heel - 1.0) * 0.04), arch); float m = 1.0 - ss(-0.006, 0.003, d); float lug = ss(-0.2, 0.3, sin(p.y * 420.0 + abs(p.x) * 260.0)) * m; return vec2(m, lug);
}
`;
export const mud = {
  id: 'mud', size: [3, 3], depth: .075, res: 2, lib: boot,
  shape: /* glsl */`
  float n = fb(wrp(uv * 4.0, vec2(4.0), sd, 0.3), vec2(4.0), sd + 1.0, 7); vec3 cl0 = facet(uv * 26.0 + n * 1.5, vec2(26.0), sd + 14.0, 1.0); float lump = fb(uv * 30.0, vec2(30.0), sd + 2.0, 5) + (cl0.x * 0.8 - (1.0 - ss(0.0, 0.22, cl0.y)) * 0.5) * ss(-0.15, 0.35, gn(uv * 5.0, vec2(5.0), sd + 15.0)) * 0.8; float fine = fb(uv * 160.0, vec2(160.0), sd + 3.0, 4);
  float h = 0.58 + n * 0.20 + lump * 0.055 + fine * 0.012; float press = 0.0;
  for (int k = 0; k < 2; k++) { float cn = 6.0 + float(k) * 3.0; vec2 g = uv * cn; vec2 i = floor(g); for (int y = -1; y <= 1; y++) { for (int x = -1; x <= 1; x++) { vec2 c = i + vec2(float(x), float(y)); vec3 r = h3(fmod2(c, vec2(cn)), sd + 8.0 + float(k)); vec3 q = h3(fmod2(c, vec2(cn)), sd + 12.0 + float(k)); vec2 p = (g - c - r.xy) * 3.0 / cn; p = rot2(p, r.z * TAU); p.x *= mix(1.0, -1.0, step(0.5, q.x)); if (q.y > 0.88) { vec2 b = bootprint(p); float dp = 0.03 + q.z * 0.09; float dst = h - dp * b.x + b.y * 0.022; float rim = exp(-pow((length(vec2(p.x * 2.2, p.y - 0.12)) - 0.17) * 26.0, 2.0)) * 0.045; h = mix(h + rim * (1.0 - b.x), dst, b.x); press = max(press * (1.0 - b.x), b.x); } } } }
  vec2 st = vor1(uv * 60.0, vec2(60.0), sd + 5.0, 1.0); float stone = (1.0 - ss(0.08, 0.10 + fract(st.y * 57.0) * 0.28, st.x)) * step(0.94, st.y); h += stone * 0.05;
  float straw = scr(uv * 26.0, vec2(26.0), sd + 6.0, 1.3, 0.016, 0.0, 6.28) * step(-0.15, n); h += straw * 0.03;
  return vec4(h, press, stone, straw);`,
  shade: /* glsl */`
  float cl = fb(uv * 5.0, vec2(5.0), sd + 21.0, 6); float f = fb(uv * 200.0, vec2(200.0), sd + 22.0, 3); float dry = ss(0.40, 0.80, s.x + cl * 0.12); vec3 a = mix(${C('#33261b')}, ${C('#6f5a42')}, dry) * (1.0 + f * 0.22 + cl * 0.10); a = mix(a, ${C('#5e574d')}, s.z * 0.7); a = mix(a, ${C('#a08c5c')}, ss(0.2, 0.7, s.w) * 0.75);
  a = a * mix(0.50, 1.0, ss(0.2, 0.95, c.x));
  return mat4(vec4(a, 1.0), vec4(0.0, 0.0, mix(0.40, 0.90, dry) + f * 0.06 - s.y * 0.10, -1.0), vec4(0.0), vec4(0.0));`,
};
const blades = /* glsl */`
// Layered short blades. Returns height, tone, coverage, dryness
vec4 blades(vec2 uv, float n, float sd, float len, float w, float lay) {
  vec4 o = vec4(0.0); 
  for (int l = 0; l < 4; l++) { float cn = n * (1.0 + float(l) * 0.35); cn = floor(cn); vec2 g = uv * cn + float(l) * 0.37; vec2 i = floor(g); vec2 f = g - i;
    for (int y = -1; y <= 1; y++) { for (int x = -1; x <= 1; x++) { vec2 c = vec2(float(x), float(y)); vec3 r = h3(fmod2(i + c, vec2(cn)), sd + float(l) * 5.0); vec3 k = h3(fmod2(i + c, vec2(cn)), sd + 3.0 + float(l) * 5.0);
      float a = r.z * TAU + lay * gn(uv * 5.0, vec2(5.0), sd + 9.0) * 3.0; vec2 d = vec2(cos(a), sin(a)); vec2 p = f - c - r.xy; float t = dot(p, d) / len + 0.5; float bend = (k.x - 0.5) * 0.7; float s = dot(p, vec2(-d.y, d.x)) - bend * (t - 0.5) * (t - 0.5) * len * 2.0;
      float ww = w * (1.0 - t * t) * (0.6 + k.y * 0.6); if (t > 0.0 && t < 1.0 && abs(s) < ww) { float hh = (0.35 + 0.65 * k.z) * (0.45 + 0.55 * (1.0 - abs(t - 0.55) * 1.6)) + float(l) * 0.05; if (hh > o.x) { o = vec4(hh, r.x * 0.6 + 0.4 * t + (1.0 - abs(s) / ww) * 0.15, 1.0, k.x); } } } } }
  return o;
}
`;
export const grass_trampled = {
  id: 'grass_trampled', size: [1.6, 1.6], depth: .040, res: 2, lib: blades,
  shape: /* glsl */`
  float n = fb(uv * 3.0, vec2(3.0), sd, 7) * 0.55 + fb(uv * vec2(13.0, 11.0), vec2(13.0, 11.0), sd + 5.0, 4) * 0.45; float bare = ss(0.02, 0.62, n) * 0.92; vec4 b = blades(uv, 30.0, sd, 1.55, 0.060, 1.0); float soil = 0.24 + fb(uv * 22.0, vec2(22.0), sd + 2.0, 5) * 0.12 + n * 0.08; float keep = b.z * step(bare * 1.15, fract(b.y * 7.31) + 0.10); float h = max(soil, soil + keep * (0.12 + b.x * 0.52) * (1.0 - bare * 0.5));
  return vec4(h, keep, b.y, b.w);`,
  shade: /* glsl */`
  float cl = fb(uv * 3.0, vec2(3.0), sd + 21.0, 6); float f = fb(uv * 180.0, vec2(180.0), sd + 22.0, 3); vec3 g = mix(${C('#2b3a17')}, ${C('#5c7030')}, sat(s.z)); g = mix(g, ${C('#93854d')}, ss(0.62 - cl * 0.3, 0.86, s.w)); g = mix(g, ${C('#7d8a45')}, ss(0.6, 1.0, s.z) * 0.4); vec3 so = mix(${C('#37291d')}, ${C('#5c4833')}, 0.5 + f + cl * 0.4); vec3 a = mix(so, g * (1.0 + f * 0.15), s.y); a = a * mix(0.26, 1.0, ss(0.12, 0.85, c.x));
  return mat4(vec4(a, 1.0), vec4(0.0, 0.0, mix(0.86, 0.62, s.y), -1.0), vec4(0.0), vec4(0.0));`,
};
export const gravel = {
  id: 'gravel', size: [1.2, 1.2], depth: .024, res: 1,
  shape: /* glsl */`
  float h = 0.18 + fb(uv * 40.0, vec2(40.0), sd, 4) * 0.06; float id = 0.0; float m = 0.0;
  for (int l = 0; l < 3; l++) { float n = 22.0 + float(l) * 13.0; vec4 v = vor(uv * n + gn(uv * n * 2.0, vec2(n * 2.0), sd + 7.0) * 0.12, vec2(n), sd + float(l) * 4.0, 0.95); vec3 r = h3(vec2(floor(v.w * 9999.0), float(l)), sd); float r1 = step(0.28 + float(l) * 0.1, r.x); float dome = sqrt(sat(v.z * 2.6)) * r1; float hh = 0.16 + dome * (0.42 + r.y * 0.34) - float(l) * 0.07 + gn(uv * n * 5.0, vec2(n * 5.0), sd + 2.0) * 0.03 * dome; if (hh > h) { h = hh; id = r.z; m = dome; } }
  return vec4(h, m, id, 0.0);`,
  shade: /* glsl */`
  vec3 r = h3(vec2(floor(s.z * 8191.0), 2.0), sd); float f = fb(uv * 260.0, vec2(260.0), sd + 22.0, 3); vec3 a = mix(${C('#6d6a66')}, ${C('#9b958b')}, r.x); a = mix(a, ${C('#8a735c')}, ss(0.7, 1.0, r.y)); a = mix(a, ${C('#4a4b4e')}, ss(0.75, 1.0, r.z)); a = mix(${C('#4b4338')}, a, ss(0.0, 0.3, s.y)) * (1.0 + f * 0.3) * mix(0.35, 1.0, ss(0.1, 0.9, c.x));
  return mat4(vec4(a, 1.0), vec4(0.0, 0.0, 0.86 + f * 0.06, -1.0), vec4(0.0), vec4(0.0));`,
};
export const rock = {
  id: 'rock', size: [5, 5], depth: .34, res: 2,
  // bedded cliff: stepped strata cut by joints, each block split into tilted facets at three sizes. y: joint, z: block id, w: height in the bed
  shape: /* glsl */`
  vec2 w = vec2(fb(uv * 3.0, vec2(3.0), sd, 4), fb(uv * 3.0, vec2(3.0), sd + 1.0, 4)); vec2 fine = vec2(fb(uv * 30.0, vec2(30.0), sd + 7.0, 4), fb(uv * 30.0, vec2(30.0), sd + 8.0, 4));
  float st = uv.y * 9.0 + w.y * 1.1 + fine.y * 0.10; float ly = floor(st); float lf = st - ly; float lr = h1(vec2(fmod1(ly, 9.0), 1.0), sd); float ledge = lr * 0.6 + 0.4 * ss(0.0, 0.7, lf) - ss(0.86, 1.0, lf) * (0.3 + 0.4 * lr);
  vec3 A = facet(uv * vec2(4.0, 5.0) + w * 0.5 + fine * 0.05, vec2(4.0, 5.0), sd + 2.0, 1.5); vec3 B = facet(uv * vec2(9.0, 13.0) + w * 0.9 + fine * 0.10, vec2(9.0, 13.0), sd + 3.0, 1.4); vec3 D = facet(uv * vec2(23.0, 31.0) + w * 1.6 + fine * 0.22, vec2(23.0, 31.0), sd + 4.0, 1.3); vec3 E = facet(uv * vec2(61.0, 74.0) + fine * 0.5, vec2(61.0, 74.0), sd + 5.0, 1.2);
  float open = ss(-0.25, 0.35, gn(uv * 6.0, vec2(6.0), sd + 9.0)); float joint = (1.0 - ss(0.0, 0.05, A.y)) * 0.9 + (1.0 - ss(0.0, 0.06, B.y)) * 0.55 * open; float cr = crk(uv * vec2(11.0, 8.0), vec2(11.0, 8.0), sd + 5.0, 0.018, 0.56);
  float rough = ss(-0.3, 0.4, w.x + fine.x * 0.5);
  float h = 0.44 + ledge * 0.17 + A.x * 0.15 + B.x * 0.090 + D.x * 0.042 * (0.4 + rough) + E.x * 0.016 * rough + fb(uv * 14.0, vec2(14.0), sd + 6.0, 7) * 0.05 + fine.x * 0.012 - joint * 0.10 - cr * 0.05 - 0.10;
  return vec4(h, sat(joint + cr), B.z, lf);`,
  shade: /* glsl */`
  float cl = fb(uv * 4.0, vec2(4.0), sd + 21.0, 6); float md = fb(uv * 26.0, vec2(26.0), sd + 22.0, 6); float f = fb(uv * 240.0, vec2(240.0), sd + 23.0, 3); vec3 r = h3(vec2(floor(s.z * 9999.0), 3.0), sd); vec3 a = mix(${C('#6e675e')}, ${C('#8c8274')}, 0.5 + cl * 0.6); a = mix(a, ${C('#7c6450')}, ss(0.5, 1.0, r.x) * 0.6); a = mix(a, ${C('#4b4a4b')}, ss(0.6, 1.0, r.y) * 0.6); a = a * (0.92 + 0.16 * s.w) * (1.0 + md * 0.28 + f * 0.20);
  a = mix(a, a * 1.35, sat(c.y * 0.5) * 0.6); float li = ss(0.22, 0.42, fb(uv * 11.0, vec2(11.0), sd + 24.0, 6)); a = mix(a, ${C('#8d9170')}, li * 0.45); a = mix(a, ${C('#b1782f')}, ss(0.46, 0.66, fb(uv * 13.0, vec2(13.0), sd + 25.0, 6)) * 0.38); float ms = ss(0.0, 0.6, cl + (0.8 - c.x) * 1.1 - 0.15); a = mix(a, ${C('#38431f')} * (1.0 + f), ms * 0.45); float wt = ss(0.2, 0.8, fb(uv * vec2(24.0, 2.0), vec2(24.0, 2.0), sd + 26.0, 5)); a = a * (1.0 - wt * 0.35) * (1.0 - s.y * 0.45) * mix(0.40, 1.0, ss(0.15, 0.95, c.x));
  return mat4(vec4(a, 1.0), vec4(0.0, 0.0, 0.88 + f * 0.05 - wt * 0.12, -1.0), vec4(0.0), vec4(0.0));`,
};
export const snow = {
  id: 'snow', size: [2, 2], depth: .035, res: 0,
  shape: /* glsl */`
  float n = fb(uv * 3.0, vec2(3.0), sd, 5); float rp = gn(uv * vec2(9.0, 26.0) + vec2(n * 2.0, 0.0), vec2(9.0, 26.0), sd + 1.0); float cr = fb(uv * 240.0, vec2(240.0), sd + 2.0, 3); vec2 cl = vor1(uv * 40.0, vec2(40.0), sd + 3.0, 1.0); float clump = (1.0 - ss(0.1, 0.4, cl.x)) * step(0.82, cl.y);
  return vec4(0.55 + n * 0.30 + rp * 0.06 + cr * 0.03 + clump * 0.10, n, clump, cr);`,
  shade: /* glsl */`
  float f = fb(uv * 5.0, vec2(5.0), sd + 21.0, 5); vec3 a = vec3(0.86, 0.88, 0.91) * (1.0 + f * 0.03 + s.w * 0.04) * mix(vec3(0.80, 0.86, 0.95), vec3(1.0), ss(0.3, 0.95, c.x)); return mat4(vec4(a, 1.0), vec4(0.0, 0.0, 0.62 + s.w * 0.12, -1.0), vec4(0.0), vec4(0.0));`,
};
