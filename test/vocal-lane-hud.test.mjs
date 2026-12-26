// The band HUD's own placement on the exact outlines of the boards bandLayout proposes (not an estimate of them): nothing may cover a neck, the lane or another box.
// Boxes narrower than 8 rem are only checked for 16:9 and wider at normal text size: on 16:10, and on 16:9 with enlarged text, `call` and `score` get narrow and should use `strip`.
import test from 'node:test';
import assert from 'node:assert/strict';
import { bandLayout } from '../src/render/vocals/layout.js';
import { overBoard, overlap, place } from '../src/ui/band/place.js';
test('HUD boxes around the original neck', () => {
  const bad = []; for (const aspect of [3440 / 1440, 32 / 9, 16 / 9, 1.6]) for (const rem of [60, 60 / 1.1, 60 / .85]) for (let n = 1; n <= 3; n++) for (let v = 0; v <= Math.min(3, 4 - n); v++) for (const upper of [false, true]) {
    const { keepOut } = bandLayout({ aspect, boards: n, vocals: v > 0, upper }), P = place({ aspect, rem, necks: n, singers: v, upper, keepOut }), id = `${aspect.toFixed(2)} rem ${rem.toFixed(1)} necks ${n} voices ${v}${upper ? ' two rows' : ''}`, all = [['score', P.score], ['crowd', P.crowd], ['call', P.call], ...P.cards.map((c, i) => ['card' + i, c]), ...P.voices.map((c, i) => ['voice' + i, c])];
    for (const [k, b] of all) { if (b.x < 0 || b.x + b.w > aspect * rem + .01 || b.y < 0 || b.y + b.h > rem + .01) bad.push(`${id}: ${k} leaves the screen`); if (!k.startsWith('voice') && rem === 60 && aspect > 1.7 && !(b.w > 8 && b.h > 3)) bad.push(`${id}: ${k} is ${b.w.toFixed(1)} x ${b.h.toFixed(1)}`); for (const t of keepOut) if (overBoard(b, t, aspect, rem)) bad.push(`${id}: ${k} over a neck`); }
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) if (overlap(all[i][1], all[j][1], .05)) bad.push(`${id}: ${all[i][0]} on ${all[j][0]}`);
  } assert.deepEqual(bad.slice(0, 20), [], bad.length + ' problems');
});
