import { C } from '../vsl.js';
// Stage deck: one endless field of ply rolled matt black. The set builder lays the sheets, so joints are geometry and every sheet shows its own
// window of this; nothing in here may be a landmark the eye finds again on the next sheet. Grain runs along u, the long side of a sheet.
export const stage_ply = {
  id: 'stage_ply', size: [2.44, 2.44], depth: .0030, res: 2,
  // y: paint worn through, z: hairline scratches, w: rubber scuffs
  shape: /* glsl */`
  float grain = gn(uv * vec2(6.0, 150.0) + vec2(0.0, fb(uv * 5.0, vec2(5.0), sd + 1.0, 3) * 2.0), vec2(6.0, 150.0), sd + 2.0) * 0.5 + gn(uv * vec2(11.0, 420.0), vec2(11.0, 420.0), sd + 3.0) * 0.4;
  float roll = fb(uv * 330.0, vec2(330.0), sd + 4.0, 3); float brk = gn(uv * 60.0, vec2(60.0), sd + 11.0);
  float big = scr(uv * 4.0, vec2(4.0), sd + 6.0, 1.38, 0.0032, 0.2, 2.2) * ss(-0.35, 0.25, brk); float med = scr(uv * 13.0, vec2(13.0), sd + 7.0, 1.35, 0.005, 0.0, 6.28); float fine = scr(uv * 34.0, vec2(34.0), sd + 8.0, 1.3, 0.009, 0.0, 6.28);
  float rub = max(scr(uv * 9.0, vec2(9.0), sd + 14.0, 0.75, 0.050, 0.3, 2.4), scr(uv * 15.0, vec2(15.0), sd + 16.0, 0.9, 0.060, 0.0, 6.28) * 0.7) * ss(-0.30, 0.35, gn(uv * vec2(170.0, 90.0), vec2(170.0, 90.0), sd + 15.0));
  vec2 dv = vor1(uv * 26.0, vec2(26.0), sd + 9.0, 1.0); float dent = (1.0 - ss(0.02, 0.12, dv.x)) * step(0.93, dv.y);
  float tra = fb(uv * vec2(7.0, 9.0), vec2(7.0, 9.0), sd + 5.0, 6); float bare = max(ss(0.44, 0.80, tra + grain * 0.30 + brk * 0.10) * 0.55, big * ss(0.35, 0.8, big) * 0.7);
  float h = 0.72 + grain * (0.05 + 0.09 * bare) + roll * 0.045 * (1.0 - bare) - big * 0.22 - med * 0.08 - fine * 0.03 - dent * 0.22 - bare * 0.05;
  return vec4(h, sat(bare), max(med, fine * 0.7), rub);`,
  shade: /* glsl */`
  float cl = fb(uv * 5.0, vec2(5.0), sd + 21.0, 6); float md = fb(uv * 18.0, vec2(18.0), sd + 22.0, 5); float f = fb(uv * 220.0, vec2(220.0), sd + 23.0, 3);
  float gr = gn(uv * vec2(7.0, 260.0), vec2(7.0, 260.0), sd + 24.0); vec3 wood = mix(${C('#75614b')}, ${C('#564535')}, 0.5 + gr * 0.7 + cl * 0.4) * (1.0 + f * 0.15) * 0.55;
  vec3 a = ${C('#26262a')} * (1.0 + cl * 0.16 + md * 0.18 + f * 0.10);
  float dust = ss(-0.15, 0.75, cl * 0.6 + md * 0.55 + f * 0.25); a = mix(a, ${C('#5d5952')}, dust * 0.17); a = mix(a, ${C('#77736e')}, s.z * 0.34); a = mix(a, ${C('#0c0c0e')}, s.w * 0.55);
  vec3 col = mix(a, wood, s.y) * mix(0.55, 1.0, c.x);
  float ro = 0.52 + md * 0.10 + f * 0.05 + cl * 0.05 + dust * 0.16 + s.y * 0.20 + s.z * 0.05 - s.w * 0.17;
  return mat4(vec4(col, 1.0), vec4(0.0, 0.0, clamp(ro, 0.22, 0.95), -1.0), vec4(0.0), vec4(0.0));`,
};
const woodFig = /* glsl */`
// Flat-sawn figure along y. x: ring darkness, y: pore streaks, z: fibre
vec3 plank(vec2 p, vec2 per, float sd, float ring, float seed) {
  float bow = gn(vec2(p.y * 0.6, seed * 17.0), vec2(per.y * 0.6, 64.0), sd) * 0.5; float x = p.x + bow * 0.55 + fb(vec2(p.x * 1.0, p.y * 0.5), vec2(per.x, per.y * 0.5), sd + 1.0, 3) * 0.30;
  float r = x * ring + gn(p * vec2(1.0, 0.5), vec2(per.x, per.y * 0.5), sd + 2.0) * 0.9; float t = fract(r); float late = pow(t, 3.0) * (1.0 - ss(0.94, 1.0, t));
  float pore = ss(0.45, 0.85, vn(p * vec2(70.0, 5.0), per * vec2(70.0, 5.0), sd + 3.0)); float fib = gn(p * vec2(46.0, 1.6), per * vec2(46.0, 1.6), sd + 4.0) * 0.6 + gn(p * vec2(120.0, 4.0), per * vec2(120.0, 4.0), sd + 5.0) * 0.4;
  return vec3(late, pore, fib);
}
`;
export const hardwood = {
  id: 'hardwood', size: [2, 1.4], depth: .0028, res: 2, lib: woodFig,
  // 20 courses of 70 mm strip, boards 1 m on average. y: gap, z: board id, w: figure
  shape: /* glsl */`
  float rows = 20.0; float gy = uv.y * rows; float row = floor(gy); float fy = fract(gy); float x = uv.x * 2.0 + 0.5; float b = floor(x); float j0 = b + 0.5 + (h1(vec2(fmod1(b, 2.0), row), sd) - 0.5) * 0.8 * step(0.5, fmod1(b, 2.0)); float cid = b; if (x < j0) { cid = b - 1.0; }
  float j1 = cid + 0.5 + (h1(vec2(fmod1(cid, 2.0), row), sd) - 0.5) * 0.8 * step(0.5, fmod1(cid, 2.0)); float j2 = cid + 1.5 + (h1(vec2(fmod1(cid + 1.0, 2.0), row), sd) - 0.5) * 0.8 * step(0.5, fmod1(cid + 1.0, 2.0)); vec3 r = h3(vec2(fmod1(cid, 2.0), row), sd + 3.0);
  float dx = min(x - j1, j2 - x) * 1.0; float dy = min(fy, 1.0 - fy) * 0.07; float e = min(dx, dy) + gn(uv * vec2(90.0, 60.0), vec2(90.0, 60.0), sd + 6.0) * 0.0002; float gap = 1.0 - ss(0.0003, 0.0011, e); float bev = 1.0 - ss(0.0, 0.0030, e);
  vec3 p = plank(vec2((fy + r.x * 7.0) * 0.9, uv.x * 4.0 + r.y * 4.0), vec2(64.0, 4.0), sd + floor(r.z * 97.0), 5.0 + r.z * 5.0, r.x);
  float cup = (fy - 0.5) * (fy - 0.5) * (r.x - 0.3) * 0.7; float sx = max(scr(uv * vec2(14.0, 10.0), vec2(14.0, 10.0), sd + 7.0, 1.35, 0.005, 0.3, 3.0), scr(uv * vec2(40.0, 28.0), vec2(40.0, 28.0), sd + 8.0, 1.3, 0.007, 0.0, 6.28) * 0.6);
  return vec4(0.80 + cup + (r.y - 0.5) * 0.10 - gap * 0.7 - bev * 0.10 - p.y * 0.05 - p.x * 0.04 + p.z * 0.02 - sx * 0.12, gap, r.z, p.x * 0.6 + p.y * 0.3 + p.z * 0.2 + sx * 0.0);`,
  shade: /* glsl */`
  vec3 r = h3(vec2(floor(s.z * 8191.0), 2.0), sd); float cl = fb(uv * vec2(4.0, 3.0), vec2(4.0, 3.0), sd + 21.0, 6); float md = fb(uv * vec2(26.0, 18.0), vec2(26.0, 18.0), sd + 22.0, 4); vec3 a = mix(${C('#b07e4b')}, ${C('#8f5f35')}, r.x); a = mix(a, ${C('#c79a66')}, ss(0.75, 1.0, r.y)); a = mix(a, a * vec3(0.42, 0.34, 0.28), sat(s.w)); a = a * (1.0 + (r.z - 0.5) * 0.30 + md * 0.08);
  float wornp = ss(0.05, 0.75, fb(uv * vec2(6.0, 26.0), vec2(6.0, 26.0), sd + 24.0, 5) * 0.6 + cl * 0.45 + md * 0.3 + (r.z - 0.5) * 0.35); a = mix(a, a * 1.10 + vec3(0.03, 0.028, 0.024), wornp * 0.5); float gr = ss(0.0, 0.8, fb(uv * vec2(9.0, 7.0), vec2(9.0, 7.0), sd + 23.0, 6) - 0.05); a = a * (1.0 - gr * 0.35); a = mix(a, ${C('#17110c')}, s.y); a = a * mix(0.6, 1.0, c.x);
  float sx = max(scr(uv * vec2(14.0, 10.0), vec2(14.0, 10.0), sd + 7.0, 1.35, 0.005, 0.3, 3.0), scr(uv * vec2(40.0, 28.0), vec2(40.0, 28.0), sd + 8.0, 1.3, 0.007, 0.0, 6.28) * 0.6); a = mix(a, a * 1.5 + 0.02, sx * 0.4);
  return mat4(vec4(a, 1.0), vec4(0.0, 0.0, clamp(0.27 + wornp * 0.17 + md * 0.06 + gr * 0.14 + sx * 0.2 + s.y * 0.5 + s.w * 0.05, 0.16, 0.95), -1.0), vec4(0.0), vec4(0.0));`,
};
const wood = (id, size, dark, mid, light, ring, opts = {}) => ({
  id, size, depth: .0004, res: 1, lib: woodFig,
  shape: /* glsl */`
  vec2 per = vec2(${(opts.px || 6).toFixed(1)}, ${(opts.py || 3).toFixed(1)}); vec3 p = plank(uv * per, per, sd, ${ring.toFixed(1)}, 0.3); float fl = ${opts.flame ? `0.5 + 0.5 * sin((uv.y * 50.0 + gn(uv * vec2(4.0, 5.0), vec2(4.0, 5.0), sd + 9.0) * 1.2 + gn(uv * vec2(14.0, 8.0), vec2(14.0, 8.0), sd + 8.0) * 0.30 + gn(uv * vec2(46.0, 20.0), vec2(46.0, 20.0), sd + 7.0) * 0.10) * TAU) * (0.20 + 0.80 * ss(-0.35, 0.45, gn(uv * vec2(9.0, 22.0), vec2(9.0, 22.0), sd + 10.0)))` : '0.0'};
  return vec4(0.6 - p.y * ${(opts.pore ?? .3).toFixed(2)} - p.x * 0.06 + p.z * 0.08, p.x, p.y, ${opts.flame ? 'fl' : 'p.z'});`,
  shade: /* glsl */`
  float cl = fb(uv * vec2(4.0, 2.0), vec2(4.0, 2.0), sd + 21.0, 5); float f = gn(uv * vec2(300.0, 14.0), vec2(300.0, 14.0), sd + 22.0); vec3 a = mix(${C(light)}, ${C(mid)}, sat(0.35 + cl * 0.8)); a = mix(a, ${C(dark)}, sat(s.y * ${(opts.ringCol ?? .8).toFixed(2)} + s.z * ${(opts.poreCol ?? .5).toFixed(2)})); a = a * (1.0 + f * 0.10); ${opts.flame ? 'a = mix(a * 0.84, a * 1.05, ss(0.0, 1.0, s.w)); ' : ''}${opts.ray ? `vec4 rv = vor(uv * vec2(${(opts.px || 6) * 15}.0, 70.0) + vec2(0.0, gn(uv * vec2(20.0, 5.0), vec2(20.0, 5.0), sd + 24.0)), vec2(${(opts.px || 6) * 15}.0, 70.0), sd + 23.0, 1.0); a = mix(a, a * 1.28 + 0.01, (1.0 - ss(0.10, 0.30, rv.x)) * step(0.72, rv.w) * ss(-0.2, 0.4, gn(uv * 5.0, vec2(5.0), sd + 25.0)) * 0.6); ` : ''}
  return mat4(vec4(a, 1.0), vec4(0.0, 0.0, ${(opts.rough ?? .42).toFixed(2)} + s.z * 0.16 + cl * 0.06 + f * 0.03, -1.0), vec4(0.0), vec4(0.0));`,
});
export const wood_maple = wood('wood_maple', [.5, 1], '#a8794a', '#d3aa74', '#e6c792', 3, { flame: true, ringCol: .35, pore: .10, poreCol: .18, rough: .34 });
export const wood_rosewood = wood('wood_rosewood', [.3, .6], '#1f110c', '#3d2118', '#573324', 7, { pore: .5, poreCol: .75, px: 5, py: 2, ringCol: .7, rough: .46 });
export const wood_ebony = wood('wood_ebony', [.3, .6], '#080706', '#171311', '#2a211b', 6, { pore: .25, poreCol: .5, px: 5, py: 2, rough: .36 });
export const wood_mahogany = wood('wood_mahogany', [.5, 1], '#4a2416', '#73402a', '#8a5437', 3, { pore: .45, poreCol: .5, ringCol: .4, rough: .44 });
export const wood_oak = wood('wood_oak', [.6, 1.2], '#4d351f', '#8d6841', '#ad8657', 4, { pore: .55, poreCol: .48, ringCol: .62, rough: .48, ray: true, py: 2 });
export const wood_birch = wood('wood_birch', [.6, 1.2], '#a88457', '#cba877', '#dcc096', 2, { pore: .15, poreCol: .22, ringCol: .28, rough: .60 });
export const wood_rough = {
  id: 'wood_rough', size: [1.2, 1.2], depth: .006, res: 1, lib: woodFig,
  shape: /* glsl */`
  float n = 8.0; float gx = uv.x * n; float id = floor(gx); float fx = fract(gx); vec3 r = h3(vec2(id, 1.0), sd); vec3 p = plank(vec2(fx * 1.0 + r.x * 9.0, uv.y * 3.0), vec2(64.0, 3.0), sd + id, 4.0 + r.y * 3.0, r.x); float e = min(fx, 1.0 - fx) * 0.15 + gn(vec2(uv.y * 40.0, id + 0.5), vec2(40.0, n), sd) * 0.0008; float gap = 1.0 - ss(0.0010, 0.0045, e);
  float chk = ss(0.52, 0.66, gn(uv * vec2(70.0, 3.0), vec2(70.0, 3.0), sd + 4.0)) ; vec2 nl = vec2(abs(fx - 0.5) - 0.25, fract(uv.y * 2.0) - 0.5) * vec2(0.15, 0.6); float nail = 1.0 - ss(0.0025, 0.0036, length(nl));
  return vec4(0.7 + (r.z - 0.5) * 0.2 - gap * 0.65 + p.z * 0.14 - p.y * 0.12 - p.x * 0.10 - chk * 0.30 - nail * 0.12, sat(gap + chk * 0.8), r.y, sat(p.x + p.y * 0.4) + nail * 2.0);`,
  shade: /* glsl */`
  vec3 r = h3(vec2(floor(s.z * 8191.0), 2.0), sd); float cl = fb(uv * 5.0, vec2(5.0), sd + 21.0, 6); float f = gn(uv * vec2(260.0, 12.0), vec2(260.0, 12.0), sd + 22.0); vec3 a = mix(${C('#7a6a58')}, ${C('#5e4a36')}, r.x); float sil = fb(vec2(uv.x * 34.0, uv.y * 4.0), vec2(34.0, 4.0), sd + 25.0, 5) * 0.7 + cl * 0.35 + (r.y - 0.45) * 0.9; a = mix(a, ${C('#8a857b')}, ss(-0.1, 0.9, sil) * 0.62); a = mix(a, a * 0.45, sat(min(s.w, 1.0)) * 0.7); a = a * (1.0 + f * 0.22); a = mix(a, ${C('#4a2c1a')}, step(1.5, s.w)); a = a * (1.0 - s.y * 0.7) * mix(0.5, 1.0, c.x);
  return mat4(vec4(a, 1.0), vec4(0.0, 0.0, 0.84 + f * 0.05, -1.0), vec4(0.0), vec4(0.0));`,
};
