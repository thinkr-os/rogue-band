// A real song, the real Raid and a bot, with any guitar. Used by armoury-*.test.mjs and by the balance table (node test/armoury-table.mjs).
import { GameSession, Rival } from '../src/game/index.js';
import { buildDungeon, Raid } from '../src/dungeon/raid/index.js';
import { helpRaidBot } from '../src/dungeon/raid/bot.js';
import { SONGS } from '../src/library/demo/songs/index.js';
import { buildFrom } from '../src/dungeon/armoury/index.js';
import { spec } from './armoury-lib.mjs';
let songs = null; export const demoCharts = () => songs ||= SONGS.map(s => s.build().toChart(s.meta.id));
/** Bends every held note and now and then slams the free bar, which is what a class wants from a person. */
export function whammyHand(session, raid, build) {
  let next = -9, on = false; return (t) => { const held = session.judge.holds.length, v = held ? (Math.floor(t * 6) % 2 ? .9 : .1) : 0; if (held) { session.input({ type: 'whammy', value: v, player: 0, time: t * 1e3 }, t); on = true; return; } if (on) { session.input({ type: 'whammy', value: 0, player: 0, time: t * 1e3 }, t); on = false; return; }
    if (t < next || !wantsSlam(raid, build)) return; session.input({ type: 'whammy', value: 0, player: 0, time: t * 1e3 }, t); session.input({ type: 'whammy', value: 1, player: 0, time: t * 1e3 + 10 }, t + .01); on = true; next = t + 1.5; };
}
function wantsSlam(raid, b) { const g = b.gauge?.value ?? 0; if (!raid.foes.some(f => !f.gone && !f.untouchable)) return false; if (b.classId === 'vane') return g >= 12; if (b.classId === 'stitch') return g === 21 || g >= 17; if (b.classId === 'boiler') return g >= 80; return b.parts.whammy?.id === 'dive_bomb'; }
/** @returns {{raid, session, build, res, perSec:number, hooks}} */
export function song(items, { chart = demoCharts()[0], difficulty = 'hard', skill = .8, seed = 1, act = 1, heat = 0, node = 'gig', cover = 100, swag = 40, immortal = true, strict = true, hz = 60, track = 'guitar', choose = 'sensible', effects = [], personality, hp = 1, bend = true } = {}) {
  const session = new GameSession({ chart, difficulty, track, noFail: true, loot: 'off', seed: String(seed) }), dungeon = buildDungeon({ chart, difficulty, seed, act, heat, node, track }), list = items.map(spec), build = buildFrom(list, { difficulty }), coverMax = Math.max(1, 100 + build.rules.coverMax);
  const spy = { healed: 0, deaths: 0 }; dungeon.scale.hp *= hp; const raid = new Raid({ session, dungeon, run: { cover: Math.min(cover, coverMax), coverMax, swag, act, build }, strict, effects: [...effects, { id: 'spy', name: 'x', text: '', order: 95, hooks: { coverLost: (api, c) => { if (c.lethal && immortal) { api.raid.setCover(45); spy.deaths++; } }, heal: (api, c) => { spy.healed += c.amount; } } }] });
  const r = new Rival({ session, skill, personality, seed }); helpRaidBot(r, raid, { choose, seed }); const hand = bend ? whammyHand(session, raid, build) : () => { }, end = chart.duration + 2;
  for (let i = -hz; i / hz < end && !raid.busted; i++) { const t = i / hz; r.update(t); hand(t); session.update(t); raid.update(t); if (raid.ended) break; }
  session.finish?.(); const res = raid.finish(); return { raid, session, build, items: list, res, hooks: raid.hooks, ...spy };
}
