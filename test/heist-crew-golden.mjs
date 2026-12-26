// What a Heist for ONE person was before there were crews: every page, every request and every outcome of whole runs, as fingerprints.
//   node test/heist-crew-golden.mjs write     records them again. Only right when the game for one person was changed on purpose.
import { createHash } from 'node:crypto'; import fs from 'node:fs';
import { rng } from '../src/core/rng.js';
import { makeLibrary, newGame } from './modes-lib.mjs';
import { playHeist } from './modes-lib-heist.mjs';
import { UPGRADES, PACKS } from '../src/modes/heist/meta.js';
import { ITEM } from '../src/modes/catalog.js'; import { isWear } from '../src/modes/closet.js';
/** Clothes came later and are earned by whatever was played, a Heist too: they are the one thing left out of the fingerprint. */
const bare = (k, x) => k === 'unlocks' && Array.isArray(x) ? x.filter(u => u?.id !== 'wardrobe' && !isWear(ITEM[u?.id])) : x;
export const FILE = new URL('./heist-crew-golden.json', import.meta.url);
/** One whole run. `print` changes with anything a single player could see or play. */
export function solo(i) { const clock = Date.now; Date.now = () => NOON; try { return run(i); } finally { Date.now = clock; } } // score boards say "3 hours ago" by the real clock
const NOON = new Date(2026, 11, 26, 12).getTime();
function run(i) {
  const lib = makeLibrary([90, 300, 12][i % 3], { seed: 1 + i % 5, analyzed: i % 4 ? 1 : .3, plain: i % 3 === 2 }), g = newGame({ lib, skill: [.4, .55, .7, .9][i % 4], seed: 900 + i }), H = g.profile.v.heist, r = rng(77 + i), sum = createHash('sha1'), put = (x) => sum.update(JSON.stringify(x, bare)); H.heat = 10;
  if (i % 2) { H.packs = PACKS.map(p => p.id); H.wins = 2; H.bosses = 4; for (const u of UPGRADES) H.upgrades[u.id] = r.int(0, u.max); } for (let k = 0; k < i % 6; k++) g.play({ songId: lib.songs[k * 7 % lib.songs.length].id, difficulty: 'medium', mode: 'quickplay' });
  const ask = g.heist.request.bind(g.heist); g.heist.request = (...a) => { const q = ask(...a); put(q); return q; }; const play = g.play.bind(g); g.play = (...a) => { const o = play(...a); put(o); return o; };
  put(g.heist.hub()); const x = playHeist(g, { seed: 'golden' + i, heat: [0, 0, 3, 5, 8, 10][i % 6], length: i % 5 ? 'full' : 'quick', difficulty: ['easy', 'medium', 'hard', 'medium'][i % 4], wit: [1, .5, 1, 0][i % 4], onStep: v => put(v) }); put(g.heist.hub()); g.profile.flush();
  const { created, updated, ...save } = g.profile.v; put(save.heist); return { print: sum.digest('hex').slice(0, 20), won: x.won, act: x.act, songs: x.songs, cash: x.cash, favours: x.favours };
}
export const RUNS = 48;
if (process.argv[2] === 'write') { const t = Date.now(), L = Array.from({ length: RUNS }, (_, i) => solo(i)); fs.writeFileSync(FILE, '[\n' + L.map(x => JSON.stringify(x)).join(',\n') + '\n]\n'); console.log(L.length, 'runs', L.filter(x => x.won).length, 'won', Date.now() - t, 'ms'); }
