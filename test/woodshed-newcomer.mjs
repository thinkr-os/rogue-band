import { GameSession } from '../src/game/session.js';
import { Trainer } from '../src/training/trainer.js';
import { memoryStorage, SaveStore } from '../src/modes/storage.js';
import { FLAG } from '../src/training/brain/log.js';
import { evening, room } from './brain-road.mjs';
import { SimPlayer, arraysOf, demoCharts, drive, handsFor, perform } from './brain-sim.mjs';
import { run } from './training-sound-lib.mjs';

const cs = demoCharts(), lib = { getChart: async (id) => cs.find(c => c.songId === id) || null, get: (id) => ({ title: 'Title of ' + id }) };
const player = (o = {}) => new SimPlayer({ seed: 4, cap: 9, problems: [{ gram: 'G B', v90: 3.2 }, { gram: 'RY YB', v90: 2.2, how: 1 }], ...o });
/** A room whose player has already been playing songs for a while. */
const lived = (hands, { seed = 3, laps = 2, difficulty = 'hard', store } = {}) => { const R = room({ seed, library: lib, store }), { memory } = R.trainer; for (const c of cs) for (let k = 0; k < laps; k++) perform(hands, arraysOf(c, difficulty), { log: memory.log, features: memory.features, onNote: i => memory.onNote.forEach(f => f(i, null)), songId: c.songId, day: memory.today }); return R; };
const judged = (o) => o.results.reduce((a, r) => a + r.notes, 0);

// Three sets of five minutes in a row by players without any planted weakness, only a limit of speed: every accusation is a false one, or at best the same limit under another name.
const difficulty = process.argv[2], extra = { beginner: 0, easy: 1, medium: 2 }[difficulty], t0 = Date.now(), after = [0, 0, 0], shown = [0, 0, 0]; let players = 0;
for (let seed = 1; seed <= 12 && process.cpuUsage().user < 50e6; seed++) {
  const hands = new SimPlayer({ seed, cap: 3.4 + extra, floor: .05, sd: 34 }), R = room({ seed: seed + 3, library: lib }); let line = `${difficulty} ${seed}:`;
  for (let k = 0; k < 3; k++) { const o = await evening(R, hands, { kind: 'set', minutes: 5, difficulty }, { max: 200 }), n = R.trainer.nemeses(5), e = R.trainer.combos.evidence; if (n.length) after[k]++; shown[k] += n.length; line += ` [${e.notes} notes, ${o.summary.percent.toFixed(0)}%${n.map(c => `; ${c.name}: "${c.text || c.line || ''}" sure ${c.sure.toFixed(2)}`).join('')}]`; }
  players++; console.log(line);
}
console.log(`${difficulty}: ${players} players; accused after set 1/2/3: ${after.join('/')}; combinations listed: ${shown.join('/')}; ${((Date.now() - t0) / 1000).toFixed(0)} s`); process.exit(0);
