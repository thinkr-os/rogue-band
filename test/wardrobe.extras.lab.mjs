// What everybody can wear, on one body after another. Used by test/wardrobe.extras*.test.mjs, in three files so that they run side by side.
import test from 'node:test'; import assert from 'node:assert/strict'; import { sew, sound, differs, LIMIT, DETAIL } from './wardrobe.lab.mjs';
import { EXTRAS } from '../src/render/characters/wardrobe/index.js';
const KEYS = Object.keys(EXTRAS).filter(k => k !== 'none'), BACK = ['lifebuoy', 'lobsterpot', 'amp'], MOST = 5000;
export const everything = (who) => test(`${who} in everything that fits everybody`, () => {
  const bare = sew(who, { extra: 'none' }), nb = bare.pos.length / 3, sh = bare.rig.prop.shoulder, line = [];
  for (const key of KEYS) {
    const { d } = sound(who, { extra: key }, { spare: MOST }), name = `${who} ${key}`, tris = (d.idx.length - bare.idx.length) / 3, x = differs(d, bare); line.push(`${key} ${tris} (${(x * 100).toFixed(1)}%)`);
    assert.ok(tris > 0 && tris <= MOST, `${name}: ${tris} triangles`); assert.ok(d.bones - bare.bones <= 10, `${name}: ${d.bones - bare.bones} bones`); assert.ok(x >= LIMIT.extra, `${name}: cannot be seen from the back of the hall, ${(x * 100).toFixed(1)}%`);
    // the clothes underneath are the same clothes, and the guitar hangs where it always hangs
    for (let i = 0; i < nb * 3; i++) if (d.pos[i] !== bare.pos[i]) assert.fail(name + ': the body itself was changed'); assert.ok(Math.abs(d.extra.front - bare.extra.front) < .012, `${name}: the guitar moved by ${(d.extra.front - bare.extra.front).toFixed(3)} m`);
    assert.equal(d.extra.strap.length, bare.extra.strap.length); d.extra.strap.forEach((s, i) => { const off = Math.hypot(...s.p.map((v, t) => v - bare.extra.strap[i].p[t])); assert.ok(off < (BACK.includes(key) ? .08 : .17), `${name}: the strap makes a detour of ${off.toFixed(3)} m at ${i}`); });
    if (!BACK.includes(key)) continue; // clear of the back, clear of the strap, above the seat
    const n = d.pos.length / 3; let far = 0, low = 9; for (let i = nb; i < n; i++) { let own = 1; for (let k = 0; k < 4; k++) if (d.sw[i * 4 + k] && d.si[i * 4 + k] >= bare.half) own = 0; if (!own || d.pos[i * 3 + 2] > -.05) continue; far = Math.max(far, -d.pos[i * 3 + 2]); low = Math.min(low, d.pos[i * 3 + 1]); } assert.ok(low > bare.rig.J.hips[1] - .06, `${name}: a drummer would sit on it, ${low.toFixed(2)} against hips at ${bare.rig.J.hips[1]}`); assert.ok(far < .62, `${name}: sticks out ${far.toFixed(2)} m`); assert.ok(sh > 0);
  }
  console.log(`${who} at ${DETAIL}: ${line.join(', ')}`);
});
