// node --test test/characters.skin.test.mjs   Skins the real figures in Node while they play: helper bones follow their joints, and nobody is torn (crotch edges reach .15 m, a dead helper bone .6 m and more).
import test from 'node:test'; import assert from 'node:assert/strict'; import { makeBand, torn } from './characters.lab.mjs';
for (const v of ['vane', 'gorehorn', 'static', 'stitch', 'hollow', 'boiler', 'vesper']) test(`${v} and the band stay in one piece`, async () => {
  const { worst, where, pivot } = torn(await makeBand({ villain: v }));
  assert.ok(pivot < 1e-4, `helper bones are off their joints by ${pivot} m`); assert.ok(worst < .2, `an edge stretched by ${worst.toFixed(3)} m: ${where}`); console.log(v, 'longest stretch', (worst * 1000).toFixed(1), 'mm at', where);
});
