import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { CATALOG, ALIASES, SKIN_TONES, resolve } from '../src/render/materials/catalog.js';
import { SURFACES } from '../src/render/materials/surfaces/index.js';
import { AVERAGES } from '../src/render/materials/averages.js';
import { QUALITY, LODS } from '../src/render/materials/quality.js';
import { VSL } from '../src/render/materials/vsl.js';
import { NOISE } from '../src/render/materials/noise.js';
import { COMMON, surfaceSource } from '../src/render/materials/surface.vsl.js';
const special = [...fs.readFileSync(new URL('../src/render/materials/special/index.js', import.meta.url), 'utf8').matchAll(/\b([a-z_]+)(?=\s*[:,}])/g)].map(m => m[1]);
test('every row names a baked set with a measured average', () => { for (const [k, r] of Object.entries(CATALOG)) { assert.ok(SURFACES[r.set], `${k} -> ${r.set}`); assert.ok(AVERAGES[r.set], 'average of ' + r.set); } });
test('every alias ends at a real material', () => { for (const a in ALIASES) { const { name } = resolve(a); assert.ok(CATALOG[name] || special.includes(name), `${a} -> ${name}`); } });
test('every material the venues ask for exists', () => {
  const src = fs.readFileSync(new URL('../src/render/venues/mats.js', import.meta.url), 'utf8'), names = [...src.slice(src.indexOf('const F ='), src.indexOf('};')).matchAll(/\b([a-z_]+): \[/g)].map(m => m[1]); assert.ok(names.length > 30);
  for (const n of names) { const { name } = resolve(n); assert.ok(CATALOG[name] || special.includes(name), n); }
});
test('dielectrics and metals keep to measured reflectance', () => {
  for (const [k, a] of Object.entries(AVERAGES)) if (k !== 'grunge') { const l = a.rgb[0] * .2126 + a.rgb[1] * .7152 + a.rgb[2] * .0722; assert.ok(l > .006 && (a.metal > .5 || l < .9), `${k} ${l.toFixed(3)}`); assert.ok(a.rough > .04 && a.rough < 1, k); }
  assert.equal(SKIN_TONES.length, 7);
});
test('surface programs translate for both backends', () => {
  const lib = new VSL(NOISE, COMMON); let n = 0;
  for (const proj of ['uv', 'tri', 'world']) for (const tile of ['none', 'hex', 'rows', 'drift', 'cell']) for (const pom of [0, 18]) for (const on of [false, true]) {
    const s = surfaceSource({ id: `t${n++}`, proj, tile, pom, weather: on, wear: on, micro: on, lobe: 'std', clip: on && pom > 0 }); lib.add(s.source);
    const w = lib.source(s.surf, 'wgsl'), g = lib.source(s.surf, 'glsl'); assert.ok(!/undefined|NaN/.test(w), 'hole in template'); assert.ok(!/\b\w*__\w*\b/.test(g), 'GLSL ES reserves __'); assert.ok(!/\b(vec[234]|float|mat4)\s+\w+\s*[=;]/.test(w), 'untranslated declaration'); assert.equal((w.match(/{/g) || []).length, (w.match(/}/g) || []).length);
  }
});
test('tiers only ever get cheaper', () => { const t = ['ultra', 'high', 'medium', 'low'].map(k => QUALITY[k]); for (let i = 1; i < t.length; i++) { assert.ok(t[i].res[1] <= t[i - 1].res[1]); assert.ok(t[i].pom <= t[i - 1].pom); assert.ok(t[i].aniso <= t[i - 1].aniso); } assert.deepEqual(Object.keys(LODS), ['hero', 'near', 'mid', 'far']); });
