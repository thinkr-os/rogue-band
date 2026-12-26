// One person alone: every page, request and outcome of 48 whole Heists is what it was before there were crews. The fingerprints were taken from that code.
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { solo, FILE, RUNS } from './heist-crew-golden.mjs';
const was = JSON.parse(fs.readFileSync(FILE, 'utf8'));
test('a Heist for one has not changed by a comma', () => { assert.equal(was.length, RUNS); assert.ok(was.some(x => x.won) && was.some(x => !x.won), 'the runs end both ways'); for (let i = 0; i < RUNS; i++) assert.deepEqual(solo(i), was[i], `run ${i}`); });
