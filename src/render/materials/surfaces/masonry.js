import { C } from '../vsl.js';
// Brick module 225 x 75 mm with 10 mm joints, half bond. y: body mask, z: brick id, w: spall mask.
const brickLib = /* glsl */`
vec4 brickwork(vec2 uv, float sd, float soft) {
  vec2 per = vec2(8.0, 26.0); vec2 g = uv * per; float row = floor(g.y); g.x += fmod1(row, 2.0) * 0.5;
  vec3 r = h3(vec2(fmod1(floor(g.x), per.x), row), sd); vec3 r2 = h3(vec2(fmod1(floor(g.x), per.x), row), sd + 9.0);
  vec2 p = (fract(g) - 0.5) * vec2(0.225, 0.075);
  p.y += p.x * (r.x - 0.5) * 0.02 + (r2.x - 0.5) * 0.0016;
  float w = gn(uv * vec2(72.0, 78.0), vec2(72.0, 78.0), sd + 1.0) * 0.0014 + gn(uv * vec2(260.0, 280.0), vec2(260.0, 280.0), sd + 2.0) * 0.0008;
  float d = rbox(p, vec2(0.1075, 0.0325) - vec2(r.y * 0.002, r.z * 0.0012), 0.005) + w;
  float big = fb(uv * vec2(24.0, 26.0), vec2(24.0, 26.0), sd + 5.0, 4);
  float spall = ss(0.30, 0.46, big + (r2.y - 0.5) * 0.35) * ss(-0.02, 0.0, d);
  d += spall * 0.006 * (0.6 + r2.z);
  float body = 1.0 - ss(-0.0035 - soft, 0.0012 + soft * 0.4, d);
  float grain = fb(uv * vec2(150.0, 160.0), vec2(150.0, 160.0), sd + 3.0, 4);
  float drag = gn(uv * vec2(90.0, 520.0), vec2(90.0, 520.0), sd + 7.0) * (0.4 + r.x);
  vec2 pit = vor1(uv * vec2(170.0, 184.0), vec2(170.0, 184.0), sd + 4.0, 0.95); float pits = (1.0 - ss(0.12, 0.30, pit.x)) * step(0.72, pit.y);
  float crack = crk(uv * vec2(14.0, 15.0), vec2(14.0, 15.0), sd + 6.0, 0.012, 0.62) * step(0.6, r2.x);
  float face = 0.78 + (r2.y - 0.5) * 0.14 + grain * 0.055 + drag * 0.018 - pits * 0.12 - crack * 0.3 - spall * 0.16 + (r2.z - 0.5) * p.x * 0.9;
  float mort = 0.26 + fb(uv * vec2(190.0, 206.0), vec2(190.0, 206.0), sd + 8.0, 3) * 0.10 + big * 0.10;
  return vec4(mix(mort, face, body), body, r.x, max(spall, max(pits * 0.6, crack)));
}
`;
export const brick = {
  id: 'brick', size: [1.8, 1.95], depth: .014, res: 2, lib: brickLib, shape: `return brickwork(uv, sd, 0.0);`,
  shade: /* glsl */`
  vec3 r = h3(vec2(floor(s.z * 4096.0), 3.0), sd); vec3 q = h3(vec2(floor(s.z * 4096.0), 7.0), sd);
  vec3 a = mix(${C('#864736')}, ${C('#9d5c41')}, r.x); a = mix(a, ${C('#66372d')}, ss(0.55, 0.95, r.y)); a = mix(a, ${C('#b98a62')}, ss(0.86, 0.96, r.z) * 0.8); a = mix(a, ${C('#3d2826')}, ss(0.90, 0.97, q.x) * 0.85);
  float cl = fb(uv * vec2(20.0, 22.0), vec2(20.0, 22.0), sd + 31.0, 5); float fine = fb(uv * vec2(260.0, 280.0), vec2(260.0, 280.0), sd + 32.0, 3);
  a = a * (1.0 + cl * 0.42 + fine * 0.34);
  vec2 sp = vor1(uv * vec2(330.0, 356.0), vec2(330.0, 356.0), sd + 33.0, 1.0); a = mix(a, a * 0.30, (1.0 - ss(0.16, 0.30, sp.x)) * step(0.80, sp.y)); a = mix(a, ${C('#c9a98a')}, (1.0 - ss(0.14, 0.26, sp.x)) * step(sp.y, 0.09) * 0.7);
  a = mix(a, a * 1.45 + 0.02, sat(s.w * 0.8)); a = mix(a, a * 1.3 + 0.012, sat(c.y * 0.5) * 0.8);
  float eff = ss(0.18, 0.75, fb(uv * vec2(6.0, 7.0), vec2(6.0, 7.0), sd + 34.0, 5)) * ss(-0.3, 0.5, fine + cl); a = mix(a, ${C('#c8bfb2')}, eff * 0.34);
  float sand = h1(uv * 1900.0, sd + 1.0); vec3 m = ${C('#91887c')} * (0.72 + 0.5 * sand + cl * 0.35);
  vec3 col = mix(m, a, s.y);
  float soot = ss(0.0, 0.9, fb(uv * vec2(3.0, 3.0), vec2(3.0, 3.0), sd + 35.0, 5) + 0.15); col = col * mix(1.0, 0.62, soot * (0.45 + 0.55 * (1.0 - c.x)));
  col = col * mix(0.55, 1.0, ss(0.25, 0.95, c.x));
  return mat4(vec4(col, 1.0), vec4(0.0, 0.0, mix(0.96, 0.84 + fine * 0.08 - s.w * 0.02, s.y), -1.0), vec4(0.0), vec4(0.0));`,
};
export const brick_painted = {
  id: 'brick_painted', size: [1.8, 1.95], depth: .011, res: 2, lib: brickLib,
  shape: /* glsl */`
  vec4 b = brickwork(uv, sd, 0.0016); float n = fb(uv * vec2(9.0, 10.0), vec2(9.0, 10.0), sd + 50.0, 6); float edge = gn(uv * vec2(64.0, 70.0), vec2(64.0, 70.0), sd + 51.0);
  float flake = ss(0.40, 0.425, n + edge * 0.10 + (b.z - 0.5) * 0.30 + b.w * 0.10 - (1.0 - b.y) * 0.16);
  float film = 0.045 + fb(uv * vec2(110.0, 120.0), vec2(110.0, 120.0), sd + 52.0, 3) * 0.012 + gn(uv * vec2(34.0, 300.0), vec2(34.0, 300.0), sd + 53.0) * 0.008;
  float cr = crk(uv * vec2(40.0, 43.0), vec2(40.0, 43.0), sd + 54.0, 0.035, 0.56);
  float h = b.x * 0.9 + (1.0 - flake) * film - cr * 0.05 * (1.0 - flake);
  return vec4(h, b.y, flake, cr);`,
  shade: /* glsl */`
  float cl = fb(uv * vec2(7.0, 8.0), vec2(7.0, 8.0), sd + 31.0, 5); float fine = fb(uv * vec2(260.0, 280.0), vec2(260.0, 280.0), sd + 32.0, 3);
  vec2 g = uv * vec2(8.0, 26.0); g.x += fmod1(floor(g.y), 2.0) * 0.5; vec3 r = h3(vec2(fmod1(floor(g.x), 8.0), floor(g.y)), sd + 60.0);
  vec3 bk = mix(${C('#8f4a36')}, ${C('#b06a47')}, r.x) * (1.0 + fine * 0.5); bk = mix(${C('#8d857a')} * (0.9 + fine * 0.5), bk, s.y);
  vec3 pt = vec3(0.78) * (1.0 + cl * 0.10 + (r.y - 0.5) * 0.05) * (1.0 - s.w * 0.55);
  float run = fb(uv * vec2(46.0, 3.0), vec2(46.0, 3.0), sd + 36.0, 4); float grime = ss(0.05, 0.8, run * 0.6 + cl * 0.6 + (1.0 - c.x) * 0.5);
  pt = pt * mix(vec3(1.0), vec3(0.50, 0.44, 0.36), grime * 0.75); pt = pt * mix(0.60, 1.0, ss(0.3, 0.95, c.x));
  float lip = ss(0.0, 0.5, c.y) * (1.0 - s.z); pt = pt * (1.0 + lip * 0.12);
  vec3 col = mix(pt, bk, s.z);
  return mat4(vec4(col, 1.0), vec4(0.0, 0.0, mix(0.50 + grime * 0.24 + fine * 0.08, 0.92, s.z), 1.0 - s.z), vec4(0.0), vec4(0.0));`,
};
// Six 300 mm ashlar courses, stones of random length per course. y: stone mask, z: stone id, w: weathering
export const limestone = {
  id: 'limestone', size: [2.4, 1.8], depth: .022, res: 2,
  shape: /* glsl */`
  float rows = 6.0; float gy = uv.y * rows; float row = floor(gy); float fy = fract(gy);
  float x = uv.x * 4.0 + 0.5; float d = 9.0; float id = 0.0; float base = floor(x);
  float j0 = base + 0.5 + (h1(vec2(fmod1(base, 4.0), row), sd) - 0.5) * 0.7 * step(0.5, fmod1(base, 4.0)); float lo = j0; float hi = j0; float cid = base;
  if (x < j0) { cid = base - 1.0; lo = base - 0.5 + (h1(vec2(fmod1(base - 1.0, 4.0), row), sd) - 0.5) * 0.7 * step(0.5, fmod1(base - 1.0, 4.0)); } else { hi = base + 1.5 + (h1(vec2(fmod1(base + 1.0, 4.0), row), sd) - 0.5) * 0.7 * step(0.5, fmod1(base + 1.0, 4.0)); }
  id = h1(vec2(fmod1(cid, 4.0), row), sd + 2.0); vec3 r = h3(vec2(fmod1(cid, 4.0), row), sd + 3.0);
  float wob = gn(uv * vec2(48.0, 36.0), vec2(48.0, 36.0), sd + 4.0) * 0.0025 + fb(uv * vec2(130.0, 98.0), vec2(130.0, 98.0), sd + 5.0, 3) * 0.0018;
  vec2 q = vec2((x - (lo + hi) * 0.5) * 0.6, (fy - 0.5) * 0.3); d = rbox(q, vec2((hi - lo) * 0.3, 0.15) - 0.0032, 0.007 + 0.012 * r.x) + wob;
  float worn = fb(uv * vec2(10.0, 7.0), vec2(10.0, 7.0), sd + 6.0, 5);
  float body = 1.0 - ss(-0.0045 - 0.011 * sat(worn * 1.6), 0.001, d);
  float a = (r.x - 0.5) * 0.7 + 0.7; float tool = sin((q.x * sin(a) + q.y * cos(a) + gn(uv * vec2(22.0, 16.0), vec2(22.0, 16.0), sd + 7.0) * 0.006) * TAU / 0.013); tool = tool * ss(-0.1, 0.6, r.y - 0.62 + gn(uv * vec2(14.0, 10.0), vec2(14.0, 10.0), sd + 8.0)) * (1.0 - ss(0.1, 0.4, worn));
  vec2 pq = uv * vec2(110.0, 82.0); pq += vec2(gn(pq * 2.0, vec2(220.0, 164.0), sd + 13.0), gn(pq * 2.0, vec2(220.0, 164.0), sd + 14.0)) * 0.35; vec2 pv = vor1(pq, vec2(110.0, 82.0), sd + 9.0, 1.0); float ps = 0.06 + fract(pv.y * 53.0) * 0.26; float pit = (1.0 - ss(ps * 0.5, ps, pv.x)) * step(0.90 - sat(worn) * 0.55 - (r.y - 0.5) * 0.12, pv.y);
  float er = rdg(uv * vec2(18.0, 13.0), vec2(18.0, 13.0), sd + 10.0, 5) * ss(0.12, 0.5, worn);
  float face = 0.76 + (r.z - 0.5) * 0.20 + (q.y * (r.y - 0.5) + q.x * (r.x - 0.5) * 0.4) * 0.6 + fb(uv * vec2(40.0, 30.0), vec2(40.0, 30.0), sd + 11.0, 6) * 0.10 + tool * 0.020 - pit * 0.10 - er * 0.12;
  float mort = 0.47 + fb(uv * vec2(160.0, 120.0), vec2(160.0, 120.0), sd + 12.0, 3) * 0.10 + fb(uv * vec2(20.0, 15.0), vec2(20.0, 15.0), sd + 15.0, 3) * 0.12;
  return vec4(mix(mort, face, body), body, id, sat(pit * 0.6 + er));`,
  shade: /* glsl */`
  vec3 r = h3(vec2(floor(s.z * 4096.0), 1.0), sd); float cl = fb(uv * vec2(9.0, 7.0), vec2(9.0, 7.0), sd + 21.0, 6); float f = fb(uv * vec2(180.0, 135.0), vec2(180.0, 135.0), sd + 22.0, 4);
  vec3 a = mix(${C('#bfae8e')}, ${C('#ab9f88')}, r.x); a = mix(a, ${C('#cdbc97')}, ss(0.6, 1.0, r.y)); a = mix(a, ${C('#94805f')}, ss(0.0, 0.8, cl) * 0.55);
  float bed = gn(vec2(uv.x * 6.0, uv.y * 90.0 + cl * 3.0), vec2(6.0, 90.0), sd + 23.0); a = a * (1.0 + bed * 0.07 + f * 0.20 + (r.z - 0.5) * 0.16);
  vec2 fos = vor1(uv * vec2(260.0, 195.0), vec2(260.0, 195.0), sd + 24.0, 1.0); a = mix(a, ${C('#ddd2bb')}, (1.0 - ss(0.12, 0.3, fos.x)) * step(fos.y, 0.16) * 0.5);
  a = mix(a, a * 1.25, sat(c.y * 0.6)); vec3 m = ${C('#b3a78f')} * (0.80 + f * 0.4); vec3 col = mix(m, a, s.y);
  float crust = ss(0.10, 0.70, fb(uv * vec2(5.0, 4.0), vec2(5.0, 4.0), sd + 25.0, 6) + (0.70 - c.x) * 0.7 - 0.06); col = mix(col, ${C('#3c3731')} * (1.0 + f * 0.5), crust * 0.50);
  float drip = ss(0.25, 0.8, fb(uv * vec2(40.0, 2.0), vec2(40.0, 2.0), sd + 26.0, 4)); col = col * (1.0 - drip * 0.22); col = col * mix(0.55, 1.0, ss(0.2, 0.9, c.x));
  return mat4(vec4(col, 1.0), vec4(0.0, 0.0, 0.86 + f * 0.08 + crust * 0.05 - bed * 0.02, -1.0), vec4(0.0), vec4(0.0));`,
};
export const concrete = {
  id: 'concrete', size: [2.4, 2.4], depth: .010, res: 2,
  // two 1.2 m form panels, tie holes, blow holes, honeycombing at the pour line. y: hole mask, z: pour band, w: crack
  shape: /* glsl */`
  vec2 m = uv * 2.4; float px = m.x - 1.2 * floor(m.x / 1.2); float jx = min(px, 1.2 - px); float jy = min(m.y, 2.4 - m.y); float pid = floor(m.x / 1.2);
  float lipw = gn(vec2(uv.y * 30.0, 0.5), vec2(30.0, 1.0), sd) * 0.0012; float seam = (1.0 - ss(0.0015, 0.0042, abs(min(jx, jy) - 0.002 + lipw)));
  float step1 = (h1(vec2(pid, 1.0), sd) - 0.5) * 0.10;
  vec2 t = vec2(px - 0.6, m.y - 1.2); t = vec2(abs(t.x) - 0.34, abs(t.y) - 0.62); float td = length(t); float tie = 1.0 - ss(0.0105, 0.0135, td); float cone = (1.0 - ss(0.0135, 0.020, td));
  float dens = fb(uv * vec2(4.0, 5.0), vec2(4.0, 5.0), sd + 3.0, 4);
  vec2 vw = vec2(gn(uv * 92.0, vec2(92.0), sd + 12.0), gn(uv * 92.0, vec2(92.0), sd + 13.0)); vec2 v1 = vor1(uv * 46.0 + vw * 0.16, vec2(46.0), sd + 4.0, 1.0); float hole = (1.0 - ss(0.03 + v1.y * 0.10, 0.10 + v1.y * 0.14, v1.x)) * step(0.90 - sat(dens) * 0.6, h1(vec2(floor(v1.y * 999.0), 2.0), sd));
  vec2 v2 = vor1(uv * 150.0, vec2(150.0), sd + 5.0, 1.0); float pin = (1.0 - ss(0.10, 0.30, v2.x)) * step(0.955 - sat(dens) * 0.55, v2.y);
  float band = exp(-pow((uv.y - 0.38 + gn(vec2(uv.x * 3.0, 0.5), vec2(3.0, 1.0), sd + 6.0) * 0.02) * 26.0, 2.0)); float honey = band * ss(0.05, 0.6, fb(uv * 26.0, vec2(26.0), sd + 7.0, 4));
  float cr = crk(uv * 3.0, vec2(3.0), sd + 8.0, 0.0032, 0.60);
  float roll = fb(uv * 5.0, vec2(5.0), sd + 9.0, 5) * 0.10; float grain = fb(uv * 160.0, vec2(160.0), sd + 10.0, 4) * 0.035; float ply = gn(uv * vec2(26.0, 220.0), vec2(26.0, 220.0), sd + 11.0) * 0.012;
  float h = 0.80 + step1 + roll + grain + ply + seam * 0.07 - tie * 0.75 - cone * 0.06 - hole * 0.42 - pin * 0.20 - honey * 0.28 * (0.5 + v2.y) - cr * 0.35;
  return vec4(h, sat(max(tie, max(hole, pin * 0.7)) + honey * 0.5), band, cr);`,
  shade: /* glsl */`
  vec2 m = uv * 2.4; float pid = floor(m.x / 1.2); float cl = fb(uv * 3.0, vec2(3.0), sd + 21.0, 6); float md = fb(uv * 22.0, vec2(22.0), sd + 22.0, 5); float f = fb(uv * 260.0, vec2(260.0), sd + 23.0, 3);
  vec3 a = mix(${C('#8e8a83')}, ${C('#a09b91')}, 0.5 + cl * 0.6) * (1.0 + (h1(vec2(pid, 4.0), sd) - 0.5) * 0.14); a = a * (1.0 + md * 0.16 + f * 0.16);
  float form = vn(uv * vec2(10.0, 200.0), vec2(10.0, 200.0), sd + 24.0); a = a * (0.95 + form * 0.09);
  float lime = ss(0.35, 0.9, fb(vec2(uv.x * 34.0, uv.y * 3.0), vec2(34.0, 3.0), sd + 25.0, 5) + s.z * 0.45); a = mix(a, ${C('#c4c0b8')}, lime * 0.42);
  float stain = ss(0.05, 0.75, fb(vec2(uv.x * 18.0 + cl, uv.y * 2.0), vec2(18.0, 2.0), sd + 26.0, 5)); a = mix(a, a * vec3(0.60, 0.57, 0.52), stain * 0.62);
  vec2 rs = vec2(fmod1(m.x, 1.2) - 0.6, m.y - 1.2); rs = vec2(abs(rs.x) - 0.34, abs(rs.y) - 0.62); float rd = length(vec2(rs.x + gn(uv * 40.0, vec2(40.0), sd) * 0.004, max(rs.y, 0.0) * 1.0 + max(-rs.y, 0.0) * 0.12)); a = mix(a, ${C('#7a5236')}, (1.0 - ss(0.010, 0.036, rd)) * 0.42 * step(0.4, h1(vec2(pid, 9.0), sd)));
  a = a * (1.0 - s.w * 0.45) * mix(0.42, 1.0, ss(0.2, 0.95, c.x)) * (1.0 - s.y * 0.18);
  return mat4(vec4(a, 1.0), vec4(0.0, 0.0, 0.80 + md * 0.10 + f * 0.06 - form * 0.07 + s.y * 0.1, -1.0), vec4(0.0), vec4(0.0));`,
};
export const concrete_polished = {
  id: 'concrete_polished', size: [3, 3], depth: .003, res: 2,
  shape: /* glsl */`
  vec2 m = uv * 3.0; float j = min(min(m.x, 3.0 - m.x), min(m.y, 3.0 - m.y)); float cut = 1.0 - ss(0.0016, 0.0024, j); float chip = (1.0 - ss(0.002, 0.007 + 0.006 * gn(uv * 60.0, vec2(60.0), sd), j)) * ss(0.2, 0.5, gn(uv * 90.0, vec2(90.0), sd + 1.0));
  float cr = crk(uv * 2.0, vec2(2.0), sd + 2.0, 0.0022, 0.52); float cr2 = crk(uv * 9.0, vec2(9.0), sd + 3.0, 0.008, 0.70);
  vec4 ag = vor(uv * 210.0, vec2(210.0), sd + 4.0, 0.9); vec2 pp = vor1(uv * 120.0, vec2(120.0), sd + 5.0, 1.0); float pop = (1.0 - ss(0.10, 0.22, pp.x)) * step(0.965, pp.y);
  float wave = fb(uv * 4.0, vec2(4.0), sd + 6.0, 4) * 0.16;
  float sx = scr(uv * 9.0, vec2(9.0), sd + 7.0, 1.3, 0.0035, 0.4, 6.0);
  return vec4(0.80 + wave - cut * 0.8 - chip * 0.3 - max(cr, cr2 * 0.6) * 0.5 - pop * 0.5 - sx * 0.05, max(cut, max(cr, cr2 * 0.7)), ag.w, sat(pop + chip));`,
  shade: /* glsl */`
  float cl = fb(uv * 3.0, vec2(3.0), sd + 21.0, 6); float md = fb(uv * 14.0, vec2(14.0), sd + 22.0, 5); vec4 ag = vor(uv * 210.0, vec2(210.0), sd + 4.0, 0.9); vec3 r = h3(vec2(floor(ag.w * 8191.0), 2.0), sd); float expo = ss(-0.25, 0.45, fb(uv * 7.0, vec2(7.0), sd + 23.0, 4));
  vec3 paste = mix(${C('#7c7872')}, ${C('#8d8880')}, 0.5 + cl * 0.7) * (1.0 + md * 0.13 + fb(uv * 300.0, vec2(300.0), sd + 27.0, 2) * 0.10);
  vec3 st = mix(${C('#5b5752')}, ${C('#a8a196')}, r.x); st = mix(st, ${C('#7a5f4a')}, ss(0.8, 0.95, r.y)); st = mix(st, ${C('#2e2d2c')}, ss(0.86, 0.95, r.z));
  float in1 = ss(0.05, 0.16, ag.z) * step(0.42, r.x * 0.6 + r.y * 0.4) * expo; vec3 a = mix(paste, st, in1 * 0.72);
  float burn = ss(0.0, 0.6, fb(uv * vec2(5.0, 4.0) + 0.3, vec2(5.0, 4.0), sd + 24.0, 5)); a = a * (1.0 - burn * 0.12);
  vec2 q = wrp(uv * 3.0, vec2(3.0), sd + 9.0, 0.12); vec2 sv = vor1(q, vec2(3.0), sd + 25.0, 0.9); float ring = exp(-pow((sv.x - 0.16 - sv.y * 0.12) * 46.0, 2.0)); float fill = 1.0 - ss(0.14 + sv.y * 0.12, 0.17 + sv.y * 0.12, sv.x); float on = step(0.45, sv.y); float rb = ss(-0.1, 0.5, gn(uv * 9.0, vec2(9.0), sd + 28.0)); a = a * (1.0 - on * (ring * 0.15 * rb + fill * 0.06));
  float tire = ss(0.35, 0.8, gn(uv * vec2(3.0, 24.0), vec2(3.0, 24.0), sd + 26.0) + md * 0.6); a = a * (1.0 - tire * 0.18);
  a = a * mix(1.0, 0.22, s.y) * (1.0 - s.w * 0.25);
  float ro = 0.27 + cl * 0.05 + md * 0.06 + tire * 0.16 - burn * 0.06 + on * fill * 0.10 + s.y * 0.5 + s.w * 0.45 + in1 * -0.03;
  return mat4(vec4(a, 1.0), vec4(0.0, 0.0, clamp(ro, 0.13, 0.95), -1.0), vec4(0.0), vec4(0.0));`,
};
export const plaster = {
  id: 'plaster', size: [2.6, 2.6], depth: .008, res: 1,
  shape: /* glsl */`
  float tr = 0.0; float a = 0.55; vec2 per = vec2(6.0);
  for (int i = 0; i < 4; i++) { vec2 v = vor1(wrp(uv * per, per, sd + float(i), 0.25), per, sd + float(i) * 3.0, 1.0); tr += a * (v.y + v.x * 0.3); a *= 0.55; per = per + 5.0; }
  float cr = crk(uv * 4.0, vec2(4.0), sd + 8.0, 0.006, 0.55); float n = fb(uv * 5.0, vec2(5.0), sd + 9.0, 6); float off = ss(0.47, 0.49, n + gn(uv * 50.0, vec2(50.0), sd + 1.0) * 0.05);
  float h = 0.62 + tr * 0.10 + fb(uv * 120.0, vec2(120.0), sd + 10.0, 4) * 0.03 - cr * 0.3 - off * (0.42 - fb(uv * 60.0, vec2(60.0), sd + 11.0, 4) * 0.12);
  return vec4(h, off, cr, tr);`,
  shade: /* glsl */`
  float cl = fb(uv * 3.0, vec2(3.0), sd + 21.0, 6); float f = fb(uv * 170.0, vec2(170.0), sd + 22.0, 3); vec3 p = vec3(0.70, 0.68, 0.64) * (1.0 + cl * 0.14 + f * 0.05 + (s.w - 0.6) * 0.06);
  float run = ss(0.0, 0.8, fb(uv * vec2(24.0, 2.0), vec2(24.0, 2.0), sd + 23.0, 5) + cl * 0.5); p = p * mix(vec3(1.0), vec3(0.55, 0.47, 0.36), run * 0.55); p = p * (1.0 - s.z * 0.6) * mix(0.6, 1.0, ss(0.3, 0.95, c.x));
  vec3 u = ${C('#8a7a68')} * (0.9 + f * 0.6 + cl * 0.3); vec3 col = mix(p, u * mix(0.5, 1.0, c.x), s.y);
  return mat4(vec4(col, 1.0), vec4(0.0, 0.0, 0.74 + f * 0.08 + s.y * 0.18 + run * 0.1, 1.0 - s.y), vec4(0.0), vec4(0.0));`,
};
const marbleShape = (wide, busy) => /* glsl */`
  // veins run along x + y = const (an integer shear keeps the tile seamless), bent by slow and quick warps
  vec2 w = vec2(fb(uv * 2.0, vec2(2.0), sd, 4), fb(uv * 2.0, vec2(2.0), sd + 1.0, 4)) * 0.13 + vec2(fb(uv * 7.0, vec2(7.0), sd + 3.0, 5), fb(uv * 7.0, vec2(7.0), sd + 4.0, 5)) * 0.012;
  vec2 p = uv + w; float b = p.x + p.y; float a = p.y; float thick = ss(-0.45, 0.55, gn(uv * vec2(5.0, 6.0), vec2(5.0, 6.0), sd + 5.0));
  float n1 = abs(gn(vec2(b * 4.0, a * 1.0), vec2(4.0, 1.0), sd + 6.0)); float big = (1.0 - ss(0.0, (0.016 + thick * thick * 0.085) * ${wide}, n1)) * (0.45 + 0.55 * thick);
  float halo = exp(-n1 * 9.0) * thick; float n2 = abs(gn(vec2(b * 11.0, a * 3.0), vec2(11.0, 3.0), sd + 7.0)); float v2 = (1.0 - ss(0.0, 0.020 + thick * 0.035, n2)) * ss(-0.25, 0.35, gn(uv * 4.0, vec2(4.0), sd + 8.0));
  vec2 pc = uv + w * 1.6; float n3 = abs(gn(vec2((pc.x - pc.y) * 9.0, pc.y * 5.0), vec2(9.0, 5.0), sd + 9.0)); float v3 = (1.0 - ss(0.0, 0.030, n3)) * ss(0.10, 0.55, gn(uv * 5.0 + 0.3, vec2(5.0), sd + 10.0)) + (1.0 - ss(0.0, 0.05, abs(gn(vec2(b * 27.0, a * 9.0), vec2(27.0, 9.0), sd + 12.0)))) * 0.30 * ss(0.0, 0.5, gn(uv * 6.0, vec2(6.0), sd + 13.0));
  float cloud = sat(0.40 + 0.55 * fb(vec2(b * 3.0, a * 2.0), vec2(3.0, 2.0), sd + 11.0, 6) + halo * 0.35);
  return vec4(0.5 + fb(uv * 3.0, vec2(3.0), sd + 2.0, 2) * 0.2 - v3 * 0.05, big * ss(-0.35 + (1.0 - ${busy}) * 0.35, 0.05 + (1.0 - ${busy}) * 0.4, gn(uv * 3.0, vec2(3.0), sd + 14.0)), sat(v2 * 0.7 + v3 * 0.55) * ${busy}, cloud);`;
const marbleShade = (base, cloud, vein, warm) => /* glsl */`
  float f = fb(uv * 240.0, vec2(240.0), sd + 22.0, 3); vec3 a = mix(${C(base)}, ${C(cloud)}, ss(0.35, 0.85, s.w) * 0.8); a = mix(a, ${C(vein)}, sat(s.y * 0.85 + s.z * 0.55)); a = mix(a, ${C(warm)}, s.y * ss(0.5, 0.9, s.w) * 0.5); a = a * (1.0 + f * 0.05);
  float sm = fb(uv * 9.0, vec2(9.0), sd + 23.0, 5); float sx = scr(uv * 14.0, vec2(14.0), sd + 24.0, 1.3, 0.004, 0.0, 6.28);
  return mat4(vec4(a, 1.0), vec4(0.0, 0.0, 0.10 + sat(sm) * 0.12 + sx * 0.12 + s.z * 0.05, -1.0), vec4(0.0), vec4(0.0));`;
export const marble = { id: 'marble', size: [2.2, 2.2], depth: .001, res: 2, shape: marbleShape('1.0', '1.0'), shade: marbleShade('#e6e3de', '#bfbfc0', '#7b7e82', '#a3947b') };
export const marble_black = { id: 'marble_black', size: [2.2, 2.2], depth: .001, res: 2, shape: marbleShape('0.42', '0.45'), shade: marbleShade('#0f0f11', '#19191b', '#cfc9bd', '#9c8052') };
export const asphalt = {
  id: 'asphalt', size: [2.4, 2.4], depth: .012, res: 2,
  shape: /* glsl */`
  vec4 a = vor(uv * 170.0, vec2(170.0), sd, 0.95); vec4 b = vor(uv * 330.0, vec2(330.0), sd + 1.0, 0.95); float wear = fb(uv * 4.0, vec2(4.0), sd + 2.0, 5);
  float s1 = ss(0.02, 0.30, a.z) * step(0.35, a.w); float s2 = ss(0.02, 0.32, b.z) * step(0.3, b.w); float cr = crk(uv * 3.0, vec2(3.0), sd + 3.0, 0.010, 0.50); float al = crk(uv * 14.0, vec2(14.0), sd + 4.0, 0.045, 0.72);
  float h = 0.55 + max(s1 * (0.24 + a.w * 0.12), s2 * 0.18) + wear * 0.10 + fb(uv * 300.0, vec2(300.0), sd + 5.0, 2) * 0.03 - max(cr, al) * 0.5;
  return vec4(h, max(s1, s2 * 0.7), max(cr, al), mix(b.w, a.w, s1));`,
  shade: /* glsl */`
  vec3 r = h3(vec2(floor(s.w * 8191.0), 2.0), sd); float cl = fb(uv * 3.0, vec2(3.0), sd + 21.0, 6); float f = fb(uv * 300.0, vec2(300.0), sd + 22.0, 3); vec3 st = mix(${C('#4c4a48')}, ${C('#7d7871')}, r.x); st = mix(st, ${C('#93836f')}, ss(0.85, 0.97, r.y));
  vec3 bit = ${C('#232325')}; float pol = sat(s.y * ss(0.5, 0.85, s.x) * 1.2); vec3 a = mix(bit, st, pol * (0.55 + cl * 0.35)) * (1.0 + f * 0.25 + cl * 0.18); float oil = ss(0.42, 0.62, fb(uv * 5.0, vec2(5.0), sd + 23.0, 4)); a = a * (1.0 - oil * 0.5) * (1.0 - s.z * 0.6) * mix(0.45, 1.0, c.x);
  return mat4(vec4(a, 1.0), vec4(0.0, 0.0, 0.86 - oil * 0.28 + f * 0.08, -1.0), vec4(0.0), vec4(0.0));`,
};
// Setts laid in courses: 16 courses of 100 mm. y: stone mask, z: id, w: dome
export const cobble = {
  id: 'cobble', size: [1.6, 1.6], depth: .030, res: 2,
  shape: /* glsl */`
  float rows = 16.0; vec2 uw = uv; float gy = uw.y * rows + gn(vec2(uv.x * 5.0, floor(uv.y * rows) + 0.5), vec2(5.0, rows), sd) * 0.05; float row = floor(uv.y * rows); float fy = gy - row;
  float n = 13.0; float x = uv.x * n + 0.5; float b = floor(x); float j0 = b + 0.5 + (h1(vec2(fmod1(b, n), row), sd) - 0.5) * 0.62 * step(0.5, fmod1(b, n)); float lo = j0; float hi = j0; float cid = b;
  if (x < j0) { cid = b - 1.0; lo = b - 0.5 + (h1(vec2(fmod1(b - 1.0, n), row), sd) - 0.5) * 0.62 * step(0.5, fmod1(b - 1.0, n)); } else { hi = b + 1.5 + (h1(vec2(fmod1(b + 1.0, n), row), sd) - 0.5) * 0.62 * step(0.5, fmod1(b + 1.0, n)); }
  vec3 r = h3(vec2(fmod1(cid, n), row), sd + 2.0); vec3 k = h3(vec2(fmod1(cid, n), row), sd + 5.0);
  vec2 q = vec2((x - (lo + hi) * 0.5) * 1.6 / n, (fy - 0.5) * 0.1); vec2 hb = vec2((hi - lo) * 0.8 / n, 0.05) - 0.0065 - vec2(k.x, k.y) * 0.004; q = rot2(q, (k.z - 0.5) * 0.10);
  float wob = gn(uv * 64.0, vec2(64.0), sd + 3.0) * 0.0032 + gn(uv * 170.0, vec2(170.0), sd + 4.0) * 0.0012; float d = rbox(q, hb, 0.016 + r.y * 0.010) + wob;
  float mask = 1.0 - ss(-0.0075, 0.0045, d); float dome = sqrt(sat(-d / 0.030)); vec2 e = q / hb;
  float top = 0.60 + dome * 0.30 + (r.x - 0.5) * 0.16 + (e.x * (r.y - 0.5) + e.y * (r.z - 0.5)) * 0.10 + fb(uv * 44.0, vec2(44.0), sd + 6.0, 5) * 0.05 - crk(uv * 22.0, vec2(22.0), sd + 7.0, 0.03, 0.72) * 0.10;
  float sand = 0.34 + fb(uv * 13.0, vec2(13.0), sd + 8.0, 4) * 0.12 + fb(uv * 210.0, vec2(210.0), sd + 9.0, 3) * 0.06;
  return vec4(max(mix(sand, top, mask), sand * mask), mask, r.x, dome);`,
  shade: /* glsl */`
  vec3 r = h3(vec2(floor(s.z * 8191.0), 1.0), sd); vec3 k = h3(vec2(floor(s.z * 8191.0), 6.0), sd); float f = fb(uv * 230.0, vec2(230.0), sd + 21.0, 3); float cl = fb(uv * 3.0, vec2(3.0), sd + 22.0, 5); float md = fb(uv * 34.0, vec2(34.0), sd + 23.0, 4);
  vec3 a = mix(${C('#5b5854')}, ${C('#75706a')}, r.x); a = mix(a, ${C('#665b52')}, ss(0.65, 1.0, r.y) * 0.8); a = mix(a, ${C('#4a4b4c')}, ss(0.7, 1.0, r.z)); a = a * (0.84 + k.x * 0.30);
  float sp = h1(uv * 1500.0, sd); a = a * (0.80 + 0.40 * sp) * (1.0 + md * 0.22 + f * 0.18); a = mix(a, a * 1.22, ss(0.55, 0.95, s.w));
  vec3 dirt = mix(${C('#3b342b')}, ${C('#57503f')}, 0.5 + f); float moss = ss(0.08, 0.5, fb(uv * 5.0, vec2(5.0), sd + 24.0, 5)); dirt = mix(dirt, ${C('#3f4a22')} * (1.0 + f), moss * 0.75);
  float dm = 1.0 - s.y * ss(0.18, 0.62, s.w + f * 0.12); vec3 col = mix(a, dirt, dm); float gum = 1.0 - ss(0.10, 0.13, vor1(uv * 9.0, vec2(9.0), sd + 25.0, 1.0).x); gum = gum * step(0.8, vor1(uv * 9.0, vec2(9.0), sd + 25.0, 1.0).y); col = mix(col, ${C('#2b2a29')}, gum * s.y * 0.5);
  col = col * mix(0.40, 1.0, ss(0.15, 0.95, c.x)) * (1.0 + cl * 0.14);
  return mat4(vec4(col, 1.0), vec4(0.0, 0.0, mix(0.66 + md * 0.08 + f * 0.08 - ss(0.6, 1.0, s.w) * 0.14, 0.95, dm), -1.0), vec4(0.0), vec4(0.0));`,
};
