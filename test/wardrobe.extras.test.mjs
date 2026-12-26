// node --test test/wardrobe.extras.test.mjs   What anybody can wear instead of their own extra, on every body there is (the rest of them in extras2 and extras3). Whether it holds together while they play: test/wardrobe.extras-play.test.mjs
import test from 'node:test'; import assert from 'node:assert/strict'; import { everything } from './wardrobe.extras.lab.mjs';
import { EXTRAS } from '../src/render/characters/wardrobe/index.js'; import { EXTRAS as MADE } from '../src/render/characters/cast/extras/index.js';
test('every extra has a short name, a dry line and somebody who makes it', () => { assert.deepEqual(Object.keys(MADE).sort(), Object.keys(EXTRAS).sort()); for (const k in EXTRAS) { const { name, text } = EXTRAS[k]; assert.ok(name && name.length <= 26, k); assert.ok(text && text.length <= 100, k); assert.ok(!/[\u2013\u2014]/.test(name + text), k); } });
for (const who of ['vane', 'hollow', 'boiler']) everything(who);
