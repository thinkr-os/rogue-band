// Proof that guitar play is bit-identical before and after drums moved in. Plays the same songs on an untouched copy of src and on the current one and compares every
// event, every result and the public state. node test/drums-game.guitar.mjs [folder of the old src, default test/out/drums-game/base]
import { createHash } from 'node:crypto'; import { pathToFileURL } from 'node:url'; import path from 'node:path';
import { randomChart } from './game-lib.mjs'; import { fakeChart } from './lib/fakeChart.js'; import { rng } from '../src/core/rng.js'; import { DIFFICULTIES } from '../src/core/types.js';
const base = path.resolve(process.argv[2] || 'test/out/drums-game/base'), load = (p) => import(pathToFileURL(path.join(p, 'src/game/index.js')).href), A = await load(base), B = await load('.');
const hashOf = (f) => { const h = createHash('sha256'); f((s) => h.update(s + '\n')); return h.digest('hex'); };
const flat = (e) => JSON.stringify(e, (k, v) => v && typeof v === 'object' && v.t !== undefined && v.lanes !== undefined && k !== '' ? `note@${v.t}/${v.lanes}/${v.state}/${v.acc}` : v);
const songs = [fakeChart(), fakeChart({ bpm: 170, seed: 3 }), ...Array.from({ length: 14 }, (_, i) => randomChart(500 + i, { duration: 40 }))], mods = Object.keys(A.MODIFIERS), solo = A.POOLS.solo;
const solos = (G, put) => {
  songs.forEach((chart, i) => { for (let k = 0; k < 10; k++) {
    const r = rng(`${i}:${k}`), s = new G.GameSession({ chart, difficulty: DIFFICULTIES[(i + k) % 5], seed: k + 1, modifiers: r.shuffle(mods).slice(0, k % 4), loadout: r.shuffle(solo).slice(0, 3), assist: { noFail: k % 2 === 0, autoStrum: k === 7 }, track: k === 3 ? 'bass' : 'guitar', tuning: k === 5 ? { shields: 2, streakStep: -2, multCap: 1, window: 1.1 } : {} });
    s.on('*', e => put(flat(e))); const v = new G.Rival({ session: s, skill: [.3, .55, .75, .9, 1][k % 5], seed: k, personality: ['showboat', 'steady', 'choker'][k % 3] }), hz = [30, 60, 144][k % 3];
    for (let f = -hz; f / hz < chart.duration + 2; f++) { v.update(f / hz); if (r() < .01) s.input(r() < .5 ? { type: 'strum' } : { type: 'whammy', value: r() }, f / hz); s.update(f / hz); if (r() < .002) s.sabotage(r.pick(A.POOLS.battle), {}, f / hz); if (f % 97 === 0) put(JSON.stringify({ ...s.state, active: 0 })); }
    put(JSON.stringify(s.finish()));
  } });
};
const pairs = (G, put) => { const P = [{ difficulty: 'hard', rival: { skill: .85, personality: 'showboat' } }, { difficulty: 'expert', rival: { skill: .7, personality: 'clutch' } }]; for (const chart of songs.slice(0, 6)) for (const make of [() => G.Battle.create({ chart, seed: 5, players: P }), () => G.Battle.create({ chart, seed: 6, players: P, boss: 'max' }), () => G.DuelScore.create({ chart, seed: 5, players: P }), () => G.Coop.create({ chart, seed: 5, players: P })]) { const p = make(); p.on('*', e => put(flat(e))); p.sessions.forEach((s) => s.on('*', e => put(flat(e)))); for (let f = -60; f / 60 < chart.duration + 3; f++) p.update(f / 60); put(JSON.stringify(p.finish())); } };
// Fields that are new since the old copy are taken out before comparing: two that only drums use, and the list of difficulties played (one, unless somebody changes it in the middle of a song)
const clean = (put) => { let n = 0; const f = (s) => { n++; put(s.replace(/"strays":0,"accents":0,/g, '').replace(/"difficulties":\["\w+"\],/g, '')); }; return [f, () => n]; };
let bad = 0; for (const [name, run] of [['160 solo runs', solos], ['24 two-player games', pairs]]) { let n = [0, 0]; const h = [A, B].map((G, i) => hashOf(put => { const [f, c] = clean(put); run(G, f); n[i] = c(); })); const same = h[0] === h[1]; bad += !same; console.log(name, same ? 'IDENTICAL' : 'DIFFERENT', n[0], 'records', h[0].slice(0, 16), h[1].slice(0, 16)); }
process.exit(bad ? 1 : 0);
