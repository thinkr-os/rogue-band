// The run-time surface program in VSL. `surfaceSource(v)` writes the variant described by v.
// With relief on, the fourth value of the third column packs floor(lod * 64) + marched depth (0..1); below zero means outside the silhouette.
//   proj 'uv' | 'tri' | 'world'   tile 'none' | 'hex' | 'rows' | 'drift' | 'cell'   pom steps (0 = off)   weather, wear, micro: booleans
//   traffic: wear, polish and trodden dust where a band walks (needs wear), in world space from the venue contract: stage front at z = 0, players 2 to 3 m behind it
export const COMMON = /* glsl */`
mat3 axisFrame(int ax, vec3 s) {
  if (ax == 0) { return mat3(vec3(0.0, 0.0, -s.x), vec3(0.0, 1.0, 0.0), vec3(s.x, 0.0, 0.0)); }
  if (ax == 1) { return mat3(vec3(1.0, 0.0, 0.0), vec3(0.0, 0.0, -s.y), vec3(0.0, s.y, 0.0)); }
  return mat3(vec3(s.z, 0.0, 0.0), vec3(0.0, 1.0, 0.0), vec3(0.0, 0.0, s.z));
}
vec3 gradAxis(vec3 r1, vec3 r2, float sg, float dx, float dy) { vec3 t = sg * (dx * r1 + dy * r2); return t / (length(t) + 1e-12); }
vec2 octEnc(vec3 n) { vec3 v = n / (abs(n.x) + abs(n.y) + abs(n.z)); if (v.z < 0.0) { return (1.0 - abs(v.yx)) * vec2(mix(-1.0, 1.0, step(0.0, v.x)), mix(-1.0, 1.0, step(0.0, v.y))); } return v.xy; }
vec3 octDec(vec2 e) { vec3 v = vec3(e.x, e.y, 1.0 - abs(e.x) - abs(e.y)); if (v.z < 0.0) { v = vec3((1.0 - abs(e.y)) * mix(-1.0, 1.0, step(0.0, e.x)), (1.0 - abs(e.x)) * mix(-1.0, 1.0, step(0.0, e.y)), v.z); } return normalize(v); }
float texLod(vec2 dx, vec2 dy, vec2 size) { vec2 a = dx * size; vec2 b = dy * size; return max(0.0, 0.5 * log2(max(min(dot(a, a), dot(b, b)) * 4.0, max(dot(a, a), dot(b, b)) * 0.06) + 1e-9)); }
// Courses: every run of bricks (units > 0) or every tile-long stretch of a course (units 0; sets have a joint at u = 0) is taken from another course of the set
vec2 rowShift(vec2 u, float rows, float units) {
  float r = floor(u.y * rows); float f = u.y * rows - r;
  if (units > 0.0) { float od = fmod1(r, 2.0); float b = floor(u.x * units + 0.5 * od) + floor(h1(vec2(r, 5.0), 2.0) * 5.0); vec3 h = h3(vec2(floor(b / 5.0), r), 1.0); return vec2(u.x + floor(h.x * units) / units, (floor(h.y * rows * 0.5) * 2.0 + od + f) / rows); }
  float x = u.x + h1(vec2(r, 7.0), 1.0); float c = floor(x); return vec2(x, (floor(h1(vec2(c, r), 3.0) * rows) + f) / rows);
}
// Slabs, sheets and form panels: every cell of the tile grid shows a randomly flipped / turned copy. sym 1: mirror x, 2: all eight, 3: mirror both, brick-staggered, 4: as 2, laid as a two-colour chequer
float cellSq(float sym) { return step(abs(abs(sym - 3.0) - 1.0), 0.1); }
vec4 cellXf(vec2 c, float sym) { vec3 r = h3(c, 11.0); return vec4(1.0 - 2.0 * step(0.5, r.x), 1.0 - 2.0 * step(0.5, r.y) * step(1.5, sym), step(0.5, r.z) * cellSq(sym), fract(r.z * 7.0)); }
vec2 cellSt(vec2 u, float sym, float w) { float x = u.x * w; return vec2(x, u.y * mix(1.0, w, cellSq(sym)) + step(abs(sym - 3.0), 0.1) * 0.5 * fmod1(floor(x), 2.0)); }
vec2 cellUv(vec2 u, float sym, float w) { vec2 q = cellSt(u, sym, w); vec2 c = floor(q); vec2 f = q - c - 0.5; vec4 k = cellXf(c, sym); if (k.z > 0.5) { f = f.yx; } f = f * k.xy + 0.5; float ny = mix(1.0, w, cellSq(sym)); return vec2((f.x + floor(k.w * w)) / w, (f.y + floor(h1(c, 13.0) * ny)) / ny); }
// Expanding rings from drops on a jittered lattice. Returns a slope.
vec2 rippleLayer(vec2 p, float t, float sd) {
  vec2 i = floor(p); vec2 f = p - i; vec2 o = vec2(0.0);
  for (int y = -1; y <= 1; y++) { for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(float(x), float(y)); vec3 r = h3(i + g, sd); float ph = t * (0.75 + r.z * 0.5) + r.z * 7.0; float k = fract(ph); vec3 q = h3(i + g + floor(ph) * 17.0, sd + 1.0);
    vec2 d = f - g - 0.2 - q.xy * 0.6; float l = length(d) + 1e-4; float w = (l - k * 0.85) * 24.0; float e = exp(-w * w * 0.10) * (1.0 - k) * (1.0 - k); o += d / l * sin(w) * e;
  } }
  return o;
}
vec2 ripples(vec2 p, float t, float rain) { return (rippleLayer(p * 7.0, t, 1.0) + rippleLayer(p * 11.0 + 3.7, t * 1.2, 5.0) * step(0.35, rain) * 0.8) * (0.10 + 0.16 * rain); }
// How much a stage is walked on: a broad path along the front edge, deepest where singer, lead and bass stand. 0..1
float treadAt(vec3 w) { float z = w.z + 2.3; vec2 d = vec2((abs(abs(w.x) - 1.55) - 1.55) * 0.95, z + 0.25 - 0.17 * abs(w.x)); return exp(-z * z * 0.30 - w.x * w.x * 0.018) * 0.50 + exp(-dot(d, d) * 1.5) * 0.50; }
// Metal-flake: each cell of a jittered lattice is a chip lying at its own small angle. xy tilt, z hue random, w how resolved the chips are
vec4 flakes(vec2 p, float pixel, float size, float tilt) {
  vec2 q = p / size; float px = pixel / size; vec4 v = vor(q, vec2(4096.0), 3.0, 1.0); vec3 r = h3(vec2(floor(v.w * 65535.0), 1.0), 2.0); float k = 1.0 - smoothstep(0.35, 1.6, px); return vec4((r.xy - 0.5) * 2.0 * tilt * k, r.z, k);
}
`;


export function surfaceSource(v) {
  const id = v.id, pom = v.pom | 0, H = u => tileAt(u);
  const tileAt = u => v.tile === 'rows' ? `rowShift(${u}, g6.z, g6.w)` : v.tile === 'cell' ? `cellUv(${u}, g6.z, g6.w)` : u;
  const march = !pom ? '' : /* glsl */`
  float fd = fade * ${v.tile === 'drift' ? '(1.0 - smoothstep(0.12, 0.48, dk))' : '1.0'};
  if (fd > 0.0) {
    vec2 S = -vt.xy / max(vt.z, 0.14) * g1.z * g1.xy * fd; float n = floor(mix(${pom.toFixed(1)}, ${Math.max(6, pom * .35).toFixed(1)}, sat(vt.z * 1.15))); float st = 1.0 / n; float t = 0.0; float hp = 1.0; float hh = 1.0; float hit = 0.0;
    for (int i = 0; i <= ${pom}; i++) { hh = TEXL(tA, ${H('U0 + S * t + off')}, ml).w; if (hh >= 1.0 - t || t >= 1.0) { hit = 1.0; break; } hp = hh; t += st; }
    float lo = t - st; float up = t; float fl = 1.0 - lo - hp; float fu = 1.0 - up - hh;
    for (int i = 0; i < 3; i++) { float k = clamp(fl / max(fl - fu, 1e-4), 0.04, 0.96); float m = mix(lo, up, k); float fm = 1.0 - m - TEXL(tA, ${H('U0 + S * m + off')}, ml).w; if (fm > 0.0) { lo = m; fl = fm; } else { up = m; fu = fm; } }
    t = clamp(mix(lo, up, fl / max(fl - fu, 1e-4)), 0.0, 1.0); if (hit < 0.5) { t = 1.0; }
    U0 = U0 + S * t; dep = t;
  }`;
  const one = (u, ox, oy) => `A = TEXG(tA, ${u}, ${ox}, ${oy}); B = TEXG(tB, ${u}, ${ox}, ${oy});`;
  const body = {
    none: /* glsl */`vec2 U = U0; vec4 A; vec4 B; ${one('U', 'dx', 'dy')} cu = U;`,
    rows: /* glsl */`vec2 U = ${tileAt('U0')}; vec4 A; vec4 B; ${one('U', 'dx', 'dy')} cu = U; cell = mix(0.5, h1(vec2(floor(U0.y * g6.z), floor(U0.x * g6.w + 0.5 * fmod1(floor(U0.y * g6.z), 2.0))), 5.0), step(0.5, g6.w));`,
    cell: /* glsl */`vec2 U = cellUv(U0, g6.z, g6.w); vec4 ck = cellXf(floor(cellSt(U0, g6.z, g6.w)), g6.z); vec2 ex = dx; vec2 ey = dy; if (ck.z > 0.5) { ex = dx.yx; ey = dy.yx; } ex = ex * ck.xy; ey = ey * ck.xy; vec4 A; vec4 B; ${one('U', 'ex', 'ey')} cu = U; cell = ck.w;
    if (cellSq(g6.z) > 0.5 && g6.w > 1.5) {
      vec2 cs = cellSt(U0, g6.z, g6.w); vec2 cc = floor(cs); vec2 cf = 0.5 - abs(cs - cc - 0.5); float aa = (max(length(dx), length(dy)) * 0.75) * g6.w + 1e-5; float jw = 0.0011 * g1.x * g6.w; float jn = (1.0 - smoothstep(jw, jw + aa, min(cf.x, cf.y))) * min(1.0, jw * 2.0 / aa);
      if (g6.z > 3.5 && fmod1(cc.x + cc.y, 2.0) > 0.5) { A = vec4(vec3(0.013, 0.012, 0.012) + vec3(1.0, 0.93, 0.80) * max(0.68 - lum(A.xyz), 0.0) * 0.85, A.w); }
      A = mix(A, vec4(0.10, 0.092, 0.08, 0.2), jn * 0.85); B = mix(B, vec4(0.50196, 0.50196, 0.85, B.w * 0.6), jn);
    }`,
    // stochastic hexagons: three randomly turned copies, height-weighted so features never ghost
    hex: /* glsl */`
    vec2 st2 = U0 * g6.w; vec2 sk = vec2(st2.x - 0.57735027 * st2.y, 1.15470054 * st2.y); vec2 bs = floor(sk); vec2 fr = sk - bs; float tz = 1.0 - fr.x - fr.y; float s = step(0.0, -tz); float s2 = 2.0 * s - 1.0;
    vec3 W = vec3(-tz * s2, s - fr.y * s2, s - fr.x * s2); W = W * W * W; W = W * W; W = W / (W.x + W.y + W.z); vec4 A = vec4(0.0); vec4 B = vec4(0.0); vec2 sl = vec2(0.0); float ws = 0.0;
    for (int i = 0; i < 3; i++) {
      float w = W.x; vec2 c = bs + s; if (i == 1) { w = W.y; c = bs + vec2(s, 1.0 - s); } if (i == 2) { w = W.z; c = bs + vec2(1.0 - s, s); }
      if (w > 0.03) { vec3 r = h3(c, 9.0); float an = (r.z - 0.5) * g6.z; vec2 cen = vec2(c.x + 0.5 * c.y, 0.8660254 * c.y) / g6.w; vec2 u = rot2(U0 - cen, an) + cen + r.xy; vec2 ux = rot2(dx, an); vec2 uy = rot2(dy, an); vec4 a = TEXG(tA, u, ux, uy); vec4 b = TEXG(tB, u, ux, uy); w = w * (0.25 + a.w); vec2 nn = b.xy * 2.00787 - 1.00787; nn = -nn / max(sqrt(max(1.0 - dot(nn, nn), 0.0)), 0.2); A += a * w; B += b * w; sl += rot2(nn, -an) * w; ws += w; }
    }
    A = A / ws; B = B / ws; slo = sl / ws; cu = U0;`,
    // two offset copies chosen by a slow noise; the seam follows the relief
    drift: /* glsl */`
    vec2 U = U0 + off; vec4 A; vec4 B; ${one('U', 'dx', 'dy')} cu = U; 
    if (dk > 0.02) { vec4 a2 = TEXG(tA, U0 + off2, dx, dy); vec4 b2 = TEXG(tB, U0 + off2, dx, dy); float k = sat((dk * 1.5 - 0.25 + (a2.w - A.w) * 0.9)); k = mix(dk, k, 0.8); A = mix(A, a2, k); B = mix(B, b2, k); }`,
  }[v.tile];
  const plane = /* glsl */`
mat4 plane_${id}(tex2D tA, tex2D tB, tex2D tG, vec2 q, vec2 dqx, vec2 dqy, vec3 vt, float fade, vec4 g1, vec4 g6) {
  vec2 dx = dqx * g1.xy; vec2 dy = dqy * g1.xy; vec2 U0 = q * g1.xy; vec2 off = vec2(0.0); float lod = texLod(dx, dy, TEXS(tA)); float ml = lod + 1.0; float dep = 0.0; vec2 slo = vec2(0.0); vec2 cu = U0; float cell = 0.5;
  ${v.tile === 'drift' ? 'vec2 dq = q * 0.042; float dn = (TEXG(tG, dq, dqx * 0.042, dqy * 0.042).w * 1.5 + TEXG(tG, dq * 2.7 + 0.31, dqx * 0.1134, dqy * 0.1134).w * 0.5) * 9.0; float di = floor(dn); float df = dn - di; float dk = smoothstep(0.5, 1.0, df); vec3 o1 = h3(vec2(di, 3.0), 4.0); vec3 o2 = h3(vec2(di + 1.0, 3.0), 4.0); off = o1.xy; vec2 off2 = o2.xy; if (dk > 0.5) { vec2 tt = off; off = off2; off2 = tt; dk = 1.0 - dk; }' : ''}
  ${march}
  ${body}
  ${v.tile === 'hex' ? '' : 'vec2 nn = B.xy * 2.00787 - 1.00787; slo = -nn / max(sqrt(max(1.0 - dot(nn, nn), 0.0)), 0.2);'}
  ${v.tile === 'cell' ? 'slo = slo * ck.xy; if (ck.z > 0.5) { slo = slo.yx; }' : ''}
  return mat4(A, vec4(slo, B.z, B.w), vec4(cu, dep, cell), vec4(lod, U0 / g1.xy, 0.0));
}`;
  const tri = v.proj !== 'uv';
  const P2 = k => /* glsl */`vec2 q${k} = vec2(dot(P, tu${k}), dot(P, tv${k})) + g8.xy + inst.xy; vec2 dx${k} = vec2(dot(dPx, tu${k}), dot(dPx, tv${k})); vec2 dy${k} = vec2(dot(dPy, tu${k}), dot(dPy, tv${k}));`;
  const TB = k => v.proj === 'world' ? `vec3 T${k} = normalize(tu${k} - N * dot(N, tu${k})); vec3 B${k} = normalize(tv${k} - N * dot(N, tv${k}));` : `vec3 T${k} = gradAxis(r1, r2, sg, dx${k}.x, dy${k}.x); vec3 B${k} = gradAxis(r1, r2, sg, dx${k}.y, dy${k}.y);`;
  const rot = k => `vec3 tu${k} = a${k}[0] * g6.x + a${k}[1] * g6.y; vec3 tv${k} = a${k}[1] * g6.x - a${k}[0] * g6.y;`;
  const weatherCode = !v.weather ? '' : /* glsl */`
  float wt = sat(max(g7.x, gl.x * g7.y)); float up = N.y;
  if (wt > 0.002) {
    float flatness = smoothstep(0.86, 0.985, up); float basin = G1.w * 0.55 + G2.w * 0.17 + hgt * 0.28; float th = mix(0.20, 0.66, wt) * g7.w; pud = flatness * (1.0 - smoothstep(th - 0.055, th + 0.015, basin));
    vec2 wq = vec2(q0.x * 0.9, q0.y * 0.10); float run = TEXG(tG, wq + vec2(0.0, gl.z * 0.012 * gl.y), vec2(dx0.x * 0.9, dx0.y * 0.10), vec2(dy0.x * 0.9, dy0.y * 0.10)).w; float wall = smoothstep(0.62 - wt * 0.34, 0.74 - wt * 0.20, run * 0.75 + G1.x * 0.35);
    float film = wt * mix(wall, 0.45 + 0.55 * smoothstep(0.75 - wt * 0.5, 0.25, basin) + 0.25 * wt, smoothstep(0.1, 0.6, up)) * smoothstep(-0.75, -0.1, up); wetm = sat(max(film, pud)); wetm = max(wetm, flatness * sat((th + 0.12 - basin) * 6.0) * wt);
    float po = g7.z; float l0 = lum(col); col = mix(vec3(l0), col, 1.0 + 0.30 * po * wetm); col = max(col, vec3(0.0)) * mix(1.0, mix(0.92, 0.42, po), wetm); rgh = mix(rgh, min(rgh, mix(0.34, 0.15, wetm)), wetm); rgh = mix(rgh, 0.03, pud); sg3 = sg3 * (1.0 - pud * 0.985) * (1.0 - 0.35 * film * smoothstep(0.7, 1.0, up)); mtl = mtl * (1.0 - pud * 0.8); ao = mix(ao, 1.0, pud * 0.9); varr *= 1.0 - pud;
    if (gl.y > 0.01 && flatness > 0.05) { float near = 1.0 - smoothstep(6.0, 26.0, dist); if (near > 0.0) { vec2 rp = ripples(vec2(W.x, W.z), gl.z, gl.y) * near * max(pud, wetm * 0.30); sg3 = sg3 + vec3(rp.x, 0.0, rp.y); } }
  }
  float sn = gl.w * g7.y; if (sn > 0.002) { float sm = smoothstep(0.0, 0.22, sn * 1.25 - 0.45 + (G1.w - 0.5) * 0.7 + (G2.w - 0.5) * 0.28 + (0.5 - hgt) * 0.5) * smoothstep(0.35, 0.75, up + (G2.w - 0.5) * 0.3); col = mix(col, vec3(0.80, 0.83, 0.88), sm); rgh = mix(rgh, 0.70, sm); mtl *= 1.0 - sm; sg3 = sg3 * (1.0 - sm * 0.75); ao = mix(ao, 1.0, sm * 0.7); }`;
  const main = /* glsl */`
mat4 surf_${id}(tex2D tA, tex2D tB, tex2D tG, tex2D tM, vec3 P, vec3 Np, vec3 dPx, vec3 dPy, vec3 W, vec3 dWx, vec3 dWy, vec3 N, vec3 dNx, vec3 dNy, vec3 V, float dist, vec4 g0, vec4 g1, vec4 g2, vec4 g3, vec4 g4, vec4 g5, vec4 g6, vec4 g7, vec4 g8, vec4 g9, vec4 g10, vec4 g11, vec4 g14, vec4 gl, vec4 inst) {
  ${v.proj === 'world' ? '' : 'vec3 sx = dWx - N * dot(N, dWx); vec3 sy = dWy - N * dot(N, dWy); vec3 r1 = cross(sy, N); vec3 r2 = cross(N, sx); float sg = mix(-1.0, 1.0, step(0.0, dot(sx, r1)));'}
  ${tri ? /* glsl */`vec3 an = abs(Np); vec3 sn3 = vec3(mix(-1.0, 1.0, step(0.0, Np.x)), mix(-1.0, 1.0, step(0.0, Np.y)), mix(-1.0, 1.0, step(0.0, Np.z)));
  int ma = 2; int me = 1; if (an.x >= an.y && an.x >= an.z) { ma = 0; if (an.y >= an.z) { me = 1; } else { me = 2; } } else { if (an.y >= an.z) { ma = 1; if (an.x >= an.z) { me = 0; } else { me = 2; } } else { if (an.x >= an.y) { me = 0; } else { me = 1; } } }
  float mx = max(an.x, max(an.y, an.z)); float mn = min(an.x, min(an.y, an.z)); float md = an.x + an.y + an.z - mx - mn; float w1 = pow(sat((md - 0.5773) / 0.4227), 1.5); float w0 = pow(sat((mx - 0.5773) / 0.4227), 1.5) + 1e-3; w1 = w1 / (w0 + w1);
  mat3 a0 = axisFrame(ma, sn3);` : 'mat3 a0 = mat3(vec3(1.0, 0.0, 0.0), vec3(0.0, 1.0, 0.0), vec3(0.0, 0.0, 1.0));'}
  ${rot(0)} ${P2(0)} ${TB(0)}
  float fade = ${pom ? '(1.0 - smoothstep(g8.w * 0.55, g8.w, dist)) * step(1e-6, g1.z)' : '0.0'};
  mat4 R = plane_${id}(tA, tB, tG, q0, dx0, dy0, vec3(dot(V, T0), dot(V, B0), dot(V, N)), fade, g1, g6);
  vec4 A = R[0]; vec3 sg3 = (T0 * R[1].x + B0 * R[1].y); float rgh = R[1].z; float aux = R[1].w;
  ${tri ? /* glsl */`if (w1 > 0.02) { mat3 a1 = axisFrame(me, sn3); ${rot(1)} ${P2(1)} ${TB(1)}
    mat4 R1 = plane_${id}(tA, tB, tG, q1, dx1, dy1, vec3(dot(V, T1), dot(V, B1), dot(V, N)), fade, g1, g6);
    float k = sat(w1 + (R1[0].w - A.w) * w1 * (1.0 - w1) * 3.0); A = mix(A, R1[0], k); sg3 = mix(sg3, T1 * R1[1].x + B1 * R1[1].y, k); rgh = mix(rgh, R1[1].z, k); aux = mix(aux, R1[1].w, k); }` : ''}
  float hgt = A.w; sg3 = sg3 * g1.w; float cell = R[2].w; float lod = R[3].x;
  vec4 G1 = TEXG(tG, q0 * 0.071 + 0.13, dx0 * 0.071, dy0 * 0.071); vec4 G2 = TEXG(tG, q0 * 0.43, dx0 * 0.43, dy0 * 0.43);
  // g2.w says what aux holds: 0 occlusion, 1 metalness, 2 paint mask (tint stays on the paint, chips show the metal below)
  float mAux = step(0.5, g2.w) * (1.0 - step(1.5, g2.w)); float mTint = step(1.5, g2.w); float ao = mix(aux, ss(-0.05, 0.55, hgt), min(mAux + mTint, 1.0)); float mtl = g2.z * mix(mix(1.0, aux, mAux), 1.0 - aux, mTint);
  float tk = mix(1.0, aux, mTint); vec3 col = A.xyz * mix(vec3(1.0), g0.xyz, tk);
  col = col * (1.0 + g3.z * ((G1.w - 0.5) * 1.5 + (G2.w - 0.5) * 0.7)) * (1.0 + g3.w * (inst.z - 0.5) * 0.6) * (1.0 + g9.w * (cell - 0.5)); rgh = rgh * g2.x + g2.y + g3.z * (G2.w - 0.5) * 0.10;
  ${v.micro ? /* glsl */`float mf = (1.0 - smoothstep(1.2, 5.0, dist)) * g8.z; if (mf > 0.0) { vec4 mA = TEXG(tM, q0 * 5.7, dx0 * 5.7, dy0 * 5.7); vec2 mn2 = mA.xy * 2.00787 - 1.00787; sg3 = sg3 - (T0 * mn2.x + B0 * mn2.y) * mf * 0.75; col = col * (1.0 + (mA.z - 0.5) * 0.7 * mf); rgh = rgh + (mA.z - 0.5) * 0.18 * mf; }` : ''}
  ${v.wear ? /* glsl */`float curv = 0.5 * (dot(dNx, dWx) / (dot(dWx, dWx) + 1e-9) + dot(dNy, dWy) / (dot(dWy, dWy) + 1e-9)); float edge = sat(curv * 0.006 - 0.12) * (1.0 - smoothstep(9.0, 22.0, dist));
  ${v.traffic ? 'float tr = treadAt(W) * g11.z * step(0.5, N.y); float tk2 = sat(tr * (0.65 + 0.7 * G2.w)); col = mix(col, col * 1.5 + vec3(0.011, 0.010, 0.009), tk2 * 0.75); rgh = mix(rgh, rgh * 0.70, sat(tk2 * 1.6 - G2.y * 0.6));' : 'float tr = 0.0;'} float wr = sat(g3.x + tr * 0.46 + (inst.w - 0.5) * 0.35 * step(0.001, g3.x)); if (wr > 0.001) { mat2 r3 = mat2(1.31, 0.97, -0.97, 1.31); vec4 G3 = TEXG(tG, r3 * q0 + 0.21, r3 * dx0, r3 * dy0); float src = G3.w * 0.31 + G2.w * 0.30 + G1.w * 0.12 + G3.y * 0.12 + ss(0.35, 0.95, hgt) * 0.28 * g5.y + edge * (0.35 + wr); float wm = smoothstep(1.02 - wr * 0.74, 1.09 - wr * 0.74, src); col = mix(col, g4.xyz * (0.75 + 0.5 * G2.y) * mix(1.0, clamp(lum(A.xyz) * g0.w, 0.35, 1.7), 0.75), wm); mtl = mix(mtl, g4.w, wm); rgh = mix(rgh, g5.x + (G2.y - 0.5) * 0.2, wm); }
  float dm = g3.y; if (dm > 0.001) { float d = sat(dm * ((1.0 - ao) * 1.5 + G1.x * 0.35 + G2.x * 0.55 + (G2.w - 0.5) * 0.6)); col = mix(col, g9.xyz * (0.8 + 0.4 * G2.w), d * 0.85); rgh = mix(rgh, 0.92, d * 0.8); mtl = mtl * (1.0 - d * 0.85); }
  float du = g5.z * sat(N.y * 1.4 - 0.3) * (0.35 + 0.9 * G2.w) * mix(0.65, 1.0, 1.0 - hgt); if (du > 0.001) { du = sat(du); col = mix(col, vec3(0.30, 0.28, 0.25), du * 0.55); rgh = mix(rgh, 0.95, du * 0.75); mtl = mtl * (1.0 - du * 0.7); }` : ''}
  rgh = rgh + g5.w * ((G2.w - 0.5) * 0.34 + (G2.y - 0.45) * 0.09 + G2.z * 0.20);
  float pud = 0.0; float wetm = 0.0; float varr = g10.x * g1.w;
  ${weatherCode}
  vec3 Nw = N - sg3; Nw = normalize(Nw); float dv = dot(Nw, V); if (dv < 0.0) { Nw = normalize(Nw - V * (dv - 0.01)); }
  rgh = clamp(rgh, 0.02, 1.0); float lf = sat(lod / 6.0); rgh = sqrt(sat(rgh * rgh + varr * 0.20 * lf * (1.0 - pud)));
  ${pom ? 'lod = floor(lod * 64.0) + R[2].z * 0.999;' : ''} ${v.clip ? 'vec2 ed = R[3].yz - g8.xy - inst.xy; if (ed.x < g14.x || ed.y < g14.y || ed.x > g14.z || ed.y > g14.w) { lod = -1.0; }' : ''}
  return mat4(vec4(col, sat(ao)), vec4(Nw, rgh), vec4(sat(mtl), hgt, max(pud, wetm * 0.5), lod), vec4(R[2].xy, octEnc(T0)));
}`;
  const shade = !pom ? '' : /* glsl */`
float shad_${id}(tex2D tA, vec4 c3, float h0, float lod, vec3 N, vec3 L, float dist, vec4 g1, vec4 g8) {
  float f = 1.0 - smoothstep(g8.w * 0.35, g8.w * 0.8, dist); if (f <= 0.0) { return 1.0; }
  vec3 T = octDec(c3.zw); vec3 B = cross(N, T); vec3 l = vec3(dot(L, T), dot(L, B), dot(L, N)); if (l.z < 0.02) { return 1.0; }
  vec2 S = l.xy / max(l.z, 0.18) * g1.z * g1.xy; float o = 0.0; float span = 1.0 - h0;
  for (int i = 1; i <= ${Math.max(4, Math.round(pom / 4))}; i++) { float t = (float(i) - 0.35) / ${Math.max(4, Math.round(pom / 4)).toFixed(1)}; float hh = TEXL(tA, c3.xy + S * span * t, lod).w; o = max(o, (hh - (h0 + span * t)) * (1.0 - t * 0.5)); }
  return mix(1.0, 1.0 - smoothstep(0.012, 0.16, o), f);
}`;
  return { source: plane + main + shade, surf: 'surf_' + id, shad: pom ? 'shad_' + id : null };
}
