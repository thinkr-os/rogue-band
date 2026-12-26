// Periodic noise toolkit in VSL. `per` is the lattice period in cells, so p = uv * per tiles seamlessly.
export const NOISE = /* glsl */`
const float PI = 3.14159265;
const float TAU = 6.2831853;
float sat(float x) { return clamp(x, 0.0, 1.0); }
vec3 sat3(vec3 x) { return clamp(x, vec3(0.0), vec3(1.0)); }
float lin(float a, float b, float x) { return clamp((x - a) / (b - a), 0.0, 1.0); }
float ss(float a, float b, float x) { return smoothstep(a, b, x); }
float fmod1(float x, float y) { return x - y * floor(x / y); }
vec2 fmod2(vec2 x, vec2 y) { return x - y * floor(x / y); }
vec2 rot2(vec2 p, float a) { float c = cos(a); float s = sin(a); return vec2(c * p.x - s * p.y, s * p.x + c * p.y); }
float smin(float a, float b, float k) { float h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * k * 0.25; }
float smax(float a, float b, float k) { return -smin(-a, -b, k); }
float lum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
uvec3 pcg3(uvec3 a) {
  uvec3 v = a * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v = v ^ (v >> uvec3(16u));
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return v;
}
vec3 h3(vec2 c, float sd) { uvec3 u = pcg3(uvec3(ivec3(int(floor(c.x)), int(floor(c.y)), int(sd * 7.0)))); return vec3(u >> uvec3(8u)) * (1.0 / 16777216.0); }
float h1(vec2 c, float sd) { return h3(c, sd).x; }
float vn(vec2 p, vec2 per, float sd) {
  vec2 i = floor(p); vec2 f = p - i; vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = h1(fmod2(i, per), sd); float b = h1(fmod2(i + vec2(1.0, 0.0), per), sd);
  float c = h1(fmod2(i + vec2(0.0, 1.0), per), sd); float d = h1(fmod2(i + vec2(1.0, 1.0), per), sd);
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float gdot(vec2 c, vec2 f, float sd) { float a = h1(c, sd) * TAU; return cos(a) * f.x + sin(a) * f.y; }
float gn(vec2 p, vec2 per, float sd) {
  vec2 i = floor(p); vec2 f = p - i; vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = gdot(fmod2(i, per), f, sd); float b = gdot(fmod2(i + vec2(1.0, 0.0), per), f - vec2(1.0, 0.0), sd);
  float c = gdot(fmod2(i + vec2(0.0, 1.0), per), f - vec2(0.0, 1.0), sd); float d = gdot(fmod2(i + vec2(1.0, 1.0), per), f - vec2(1.0, 1.0), sd);
  return 1.5 * mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float fbg(vec2 p, vec2 per, float sd, int oct, float gain) {
  float a = 1.0; float s = 0.0; float w = 0.0; vec2 q = p; vec2 r = per;
  for (int i = 0; i < oct; i++) { s += a * gn(q, r, sd + float(i) * 1.7); w += a; a *= gain; q = q * 2.0; r = r * 2.0; }
  return s / w * 1.35;
}
float fb(vec2 p, vec2 per, float sd, int oct) { return fbg(p, per, sd, oct, 0.5); }
float rdg(vec2 p, vec2 per, float sd, int oct) {
  float a = 1.0; float s = 0.0; float w = 0.0; float k = 1.0; vec2 q = p; vec2 r = per;
  for (int i = 0; i < oct; i++) { float n = 1.0 - abs(gn(q, r, sd + float(i) * 2.3)); n = n * n; s += a * n * k; w += a; k = clamp(n * 1.4, 0.0, 1.0); a *= 0.5; q = q * 2.0; r = r * 2.0; }
  return s / w;
}
vec2 wrp(vec2 p, vec2 per, float sd, float k) { return p + k * vec2(fb(p, per, sd + 11.0, 3), fb(p, per, sd + 23.0, 3)); }
// x: F1, y: F2, z: distance to the cell border, w: cell id 0..1
vec4 vor(vec2 p, vec2 per, float sd, float jit) {
  vec2 i = floor(p); vec2 f = p - i; float f1 = 9.0; float f2 = 9.0; vec2 mr = vec2(0.0); vec2 mg = vec2(0.0); float id = 0.0;
  for (int y = -1; y <= 1; y++) { for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(float(x), float(y)); vec3 h = h3(fmod2(i + g, per), sd); vec2 r = g + 0.5 + (h.xy - 0.5) * jit - f; float d = dot(r, r);
    if (d < f1) { f2 = f1; f1 = d; mr = r; mg = g; id = h.z; } else { if (d < f2) { f2 = d; } }
  } }
  float b = 9.0;
  for (int y = -2; y <= 2; y++) { for (int x = -2; x <= 2; x++) {
    vec2 g = mg + vec2(float(x), float(y)); vec3 h = h3(fmod2(i + g, per), sd); vec2 r = g + 0.5 + (h.xy - 0.5) * jit - f; vec2 e = r - mr;
    if (dot(e, e) > 0.0001) { b = min(b, dot(0.5 * (mr + r), normalize(e))); }
  } }
  return vec4(sqrt(f1), sqrt(f2), b, id);
}
// Cheap F1 + id
vec2 vor1(vec2 p, vec2 per, float sd, float jit) {
  vec2 i = floor(p); vec2 f = p - i; float f1 = 9.0; float id = 0.0;
  for (int y = -1; y <= 1; y++) { for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(float(x), float(y)); vec3 h = h3(fmod2(i + g, per), sd); vec2 r = g + 0.5 + (h.xy - 0.5) * jit - f; float d = dot(r, r);
    if (d < f1) { f1 = d; id = h.z; }
  } }
  return vec2(sqrt(f1), id);
}
// Broken planes: every cell is a facet with its own level and tilt. x: height -1..1, y: distance to the border, z: cell id
vec3 facet(vec2 p, vec2 per, float sd, float tilt) {
  vec2 i = floor(p); vec2 f = p - i; float f1 = 9.0; float f2 = 9.0; vec2 mr = vec2(0.0); vec3 mh = vec3(0.0); vec2 mc = vec2(0.0);
  for (int y = -1; y <= 1; y++) { for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(float(x), float(y)); vec2 c = fmod2(i + g, per); vec3 h = h3(c, sd); vec2 r = g + 0.5 + (h.xy - 0.5) * 0.95 - f; float d = max(abs(r.x), abs(r.y)) * 0.6 + length(r) * 0.4;
    if (d < f1) { f2 = f1; f1 = d; mr = r; mh = h; mc = c; } else { if (d < f2) { f2 = d; } }
  } }
  vec3 k = h3(mc, sd + 7.0); return vec3((k.x - 0.5) * 1.1 - dot(mr, k.yz - 0.5) * tilt, f2 - f1, mh.z);
}
float seg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a; vec2 ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * h); }
// Scattered hairline scratches, one per lattice cell. len in cells (< 1.4), w = half width in cells, dir/spread in radians.
float scr(vec2 p, vec2 per, float sd, float len, float w, float dir, float spread) {
  vec2 i = floor(p); vec2 f = p - i; float m = 0.0;
  for (int y = -1; y <= 1; y++) { for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(float(x), float(y)); vec2 c = fmod2(i + g, per); vec3 h = h3(c, sd); vec3 k = h3(c, sd + 5.0);
    float a = dir + (h.z - 0.5) * spread; vec2 d = vec2(cos(a), sin(a)) * len * 0.5 * (0.3 + 0.7 * k.x); vec2 o = g + h.xy - f;
    vec2 q = o + vec2(-d.y, d.x) * (k.z - 0.5) * 0.3;
    float ds = min(seg(vec2(0.0), o - d, q), seg(vec2(0.0), q, o + d)); float along = length(o) / (len * 0.5);
    m = max(m, (1.0 - smoothstep(w * 0.3, w, ds)) * k.y * (1.0 - 0.6 * sat(along)));
  } }
  return m;
}
float rbox(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, vec2(0.0))) + min(max(q.x, q.y), 0.0) - r; }
// Net of cracks: warped voronoi borders, thinned where the noise says so. Returns 0..1
float crk(vec2 p, vec2 per, float sd, float w, float keep) {
  vec2 q = wrp(p, per, sd, 0.30) + vec2(gn(p * 9.0, per * 9.0, sd + 50.0), gn(p * 9.0, per * 9.0, sd + 51.0)) * 0.045 + vec2(gn(p * 31.0, per * 31.0, sd + 52.0), gn(p * 31.0, per * 31.0, sd + 53.0)) * 0.012; vec4 v = vor(q, per, sd, 0.95); float k = ss(keep, keep + 0.25, 0.5 + 0.5 * fb(p, per, sd + 40.0, 2));
  return (1.0 - ss(w * 0.25, w * (0.6 + k), v.z)) * k;
}
`;
