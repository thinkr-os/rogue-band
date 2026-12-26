// node --test test/wardrobe.dyes.test.mjs   Colours and patterns: words, far enough apart under any lamp, and the usual clothes left exactly as they were.
import test from 'node:test'; import assert from 'node:assert/strict'; import { sew } from './wardrobe.lab.mjs';
import { DYES, PATTERNS } from '../src/render/characters/wardrobe/dyes.js'; import { lin } from '../src/render/characters/build/mats.js';
import { dyed, sheened } from '../src/render/characters/build/dye.js'; import { patternFor, DRAWN } from '../src/render/characters/pattern.js'; import { ROLES } from '../src/render/characters/build/mats.js';
const WHO = ['vane', 'gorehorn', 'static', 'stitch', 'hollow', 'boiler', 'vesper'];
const f = t => t > .008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116, lab = ([r, g, b]) => { const X = f((.4124 * r + .3576 * g + .1805 * b) / .9505), Y = f(.2126 * r + .7152 * g + .0722 * b), Z = f((.0193 * r + .1192 * g + .9505 * b) / 1.089); return [116 * Y - 16, 500 * (X - Y), 200 * (Y - Z)]; }, far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

test('every dye and every pattern has a short name and a dry line, no two the same, and no long dashes', () => {
  const seen = new Set(); for (const L of [DYES, PATTERNS]) for (const k in L) { const { name, text } = L[k]; assert.ok(name && name.length <= 26, k); assert.ok(text && text.length <= 100, k); assert.ok(!/[\u2013\u2014]/.test(name + text), k); for (const s of [name, text]) { assert.ok(!seen.has(s), s); seen.add(s); } }
  assert.deepEqual(DRAWN.slice().sort(), Object.keys(PATTERNS).filter(k => k !== 'plain').sort(), 'every pattern is drawn'); for (const k in DYES) if (k !== 'own') for (const r of ['main', 'second', 'leather', 'metal']) assert.match(DYES[k][r], /^#[0-9a-f]{6}$/, k + ' ' + r);
});
test('no two dyes look alike, not even under a red or a blue lamp', () => {
  const K = Object.keys(DYES).filter(k => k !== 'own'); for (const [lamp, L, least] of [['white', [1, .95, .87], 14], ['red', [1.6, .55, .45], 9], ['blue', [.55, .75, 1.6], 9]]) { const C = K.map(k => lab(lin(DYES[k].main).map((v, t) => v * 1.8 * L[t]))); let worst = 1e9, who = ''; for (let i = 0; i < K.length; i++) for (let j = 0; j < i; j++) { const d = far(C[i], C[j]); if (d < worst) { worst = d; who = K[i] + ' and ' + K[j]; } } console.log(`${lamp} lamp: ${who} are closest, ${worst.toFixed(1)}`); assert.ok(worst > least, `${who}: ${worst.toFixed(1)} under a ${lamp} lamp`); }
});
for (const who of WHO) test(`${who}: undyed is untouched, every dye changes the clothes and nothing but the clothes`, () => {
  const d = sew(who), n = d.role.length, col = d.col.slice(); assert.equal(dyed(d, DYES.own), d.col); assert.equal(dyed(d, undefined), d.col); assert.equal(sheened(d, DYES.own), d.mt); assert.equal(patternFor(d, d.col, d.mt, { dye: 'own', pattern: 'plain' }), null);
  for (const k in DYES) { if (k === 'own') continue; const c = dyed(d, DYES[k]); let moved = 0, worn = 0; for (let i = 0; i < n; i++) { let e = 0; for (let t = 0; t < 3; t++) e = Math.max(e, Math.abs(c[i * 4 + t] - col[i * 4 + t])); assert.equal(c[i * 4 + 3], col[i * 4 + 3], 'the shade in the folds stays'); if (!d.role[i]) assert.equal(e, 0, `${k} spills onto what is no cloth`); else { worn++; if (e > 6) moved++; } } assert.ok(moved > worn * .5, `${k} is hardly to be seen: ${moved} of ${worn}`); }
  assert.deepEqual(d.col, col, 'the figure itself was painted over'); assert.ok(ROLES.length > 4);
});
for (const who of WHO) test(`${who}: every pattern finds the clothes`, () => {
  const d = sew(who), col = d.col.slice(), mt = d.mt.slice(), n = d.role.length; for (const p of DRAWN) for (const dye of ['own', 'royal']) { const c = dyed(d, DYES[dye]), P = patternFor(d, c, sheened(d, DYES[dye]), { dye, pattern: p }); assert.ok(P && P.color, p); let on = 0; for (let i = 0; i < n; i++) if (P.tan[i * 4 + 3] !== -127) on++; assert.ok(on > n * .08, `${p}: only ${on} of ${n}`); }
  assert.deepEqual(d.col, col); assert.deepEqual(d.mt, mt);
});
