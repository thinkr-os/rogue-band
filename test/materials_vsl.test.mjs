import test from 'node:test'; import assert from 'node:assert/strict';
import { toWGSL, toGLSL } from '../src/render/materials/vsl.js';
test('VSL to WGSL', () => {
  const w = toWGSL('vec3 f(vec2 p, tex2D t) { float a; float b = 1.0; for (int i = 0; i < 3; i++) { a += float(i); vec3 c = vec3(p, a > float(b * 2.0)); } return TEXG(t, p * vec2(1.0, b), dpdx(p), vec2(0.0)).xyz; }');
  assert.match(w, /fn f\(p: vec2f, t: texture_2d<f32>, t_s: sampler\) -> vec3f/); assert.match(w, /var a: f32 ;/); assert.match(w, /var b: f32 =/); assert.match(w, /for \(var i: i32 = 0/); assert.match(w, /textureSampleGrad\(t, t_s, p \* vec2f\(1\.0, b\), dpdx\(p\), vec2f\(0\.0\)\)/); assert.match(w, /a > f32\(b/);
});
test('VSL to GLSL', () => { assert.match(toGLSL('float g(tex2D t, vec2 u) { return atan2(TEXL(t, u, 0.0).x, 1.0); }'), /sampler2D t, vec2 u\) \{ return atan\(textureLod\(t, u, 0\.0\)\.x/); });
