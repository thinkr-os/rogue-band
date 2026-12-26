// How often does a crew get away with it? Made-up people, whole runs through the public API. node test/heist-crew-sim.mjs [part of 4] [runs]
//   Every line is measured against one person of average skill at the same Heat. With a part number (0..3) only that quarter is played, so four can run side by side.
import { makeLibrary, newGame } from './modes-lib.mjs'; import { playHeist, crewOf, giveParts } from './modes-lib-heist.mjs'; import { UPGRADES, PACKS } from '../src/modes/heist/meta.js'; import { CREW } from '../src/modes/heist/crew.js';
if (process.env.CREW) Object.assign(CREW, JSON.parse(process.env.CREW)); // to try numbers
export const CREWS = {
  'one, average': null,
  'two alike': [['guitar', .55], ['bass', .55]], 'two, far apart': [['guitar', .75, 'hard'], ['drums', .35, 'easy']], 'two, one new': [['guitar', .6], ['vocals', .25]],
  'three alike': [['guitar', .55], ['bass', .55], ['drums', .55]], 'three, mixed': [['guitar', .75, 'hard'], ['drums', .55], ['vocals', .35, 'easy']],
  'four alike': [['guitar', .55], ['bass', .55], ['drums', .55], ['vocals', .55]], 'four, mixed': [['guitar', .8, 'hard'], ['bass', .4, 'easy'], ['drums', .6], ['vocals', .4]],
};
export const HEATS = [0, 4, 8];
/** @returns {{runs, won, act, songs, cover: Cover lost per song, x: {kind: [stops, lost]}}} */
export function measure(name, heat, runs, from = 0, step = 1) {
  const o = { runs: 0, won: 0, act: 0, songs: 0, kinds: {} };
  for (let i = from; i < runs; i += step) {
    const lib = giveParts(makeLibrary(160, { seed: 1 + i % 7, analyzed: 1 })), g = newGame({ lib, skill: .55, seed: 5000 + i }), H = g.profile.v.heist; H.heat = 10; H.packs = PACKS.map(p => p.id); H.wins = 2; H.bosses = 4; for (const u of UPGRADES) H.upgrades[u.id] = Math.floor(u.max / 2);
    // Everybody has played before: a few songs of their own, so that the game knows them.
    const crew = CREWS[name] && crewOf(CREWS[name]); for (let k = 0; k < 8; k++) g.play({ songId: lib.songs[(k * 7 + i) % 160].id, difficulty: 'medium', mode: 'quickplay' });
    let last = null; const x = playHeist(g, { heat, crew, seed: `sim${i}`, difficulty: 'medium', onStep: v => { last = v; } }); o.runs++; o.won += x.won; o.act += x.act; o.songs += x.songs;
    for (const l of g.log) { const m = l.out?.mode; if (m?.kind !== 'heist') continue; const k = m.crew?.kind || m.title; const c = o.kinds[m.crew ? k : 'other'] ??= [0, 0, 0]; c[0]++; c[1] += m.hurt; c[2] += m.good; }
  } return o;
}
if (process.argv[1]?.endsWith('heist-crew-sim.mjs')) { const part = process.argv[2] === undefined || process.argv[2] === '-' ? null : +process.argv[2], runs = +process.argv[3] || 200, only = process.argv[4]; for (const name of Object.keys(CREWS)) if (!only || name.includes(only)) for (const heat of HEATS) { const o = measure(name, heat, runs, part ?? 0, part === null ? 1 : +process.env.PARTS || 4); console.log(JSON.stringify({ name, heat, ...o })); } }
