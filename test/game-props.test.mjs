import test from 'node:test'; import assert from 'node:assert/strict';
import { autoplay, randomChart, chartOf, n } from './game-lib.mjs';
import { fakeChart } from './lib/fakeChart.js';
import { GameSession, Rival, Battle, Coop, DuelScore, POOLS } from '../src/game/index.js';
import { rng } from '../src/core/rng.js';
import { DIFFICULTIES } from '../src/core/types.js';
const eq = assert.equal, ok = assert.ok, NUM = (k, v) => typeof v === 'number' ? +v.toPrecision(12) : v;
const flat = (e) => { const o = { ...e }; for (const k in o) if (o[k] && typeof o[k] === 'object') o[k] = o[k].t !== undefined ? 'note@' + o[k].t : JSON.stringify(o[k], (kk, v) => v && v.t !== undefined && v.lanes !== undefined ? 'note@' + v.t : v); return JSON.stringify(o, NUM); };

test('the perfect bot full-combos every difficulty of the demo chart', () => {
  for (const bpm of [70, 120, 185]) for (const d of DIFFICULTIES) for (const loot of ['solo', 'off']) { const { res } = autoplay(fakeChart({ bpm }), { difficulty: d, loot }); eq(res.fc, true, `${bpm} ${d}`); eq(res.overstrums, 0); eq(res.misses, 0); eq(res.percent, 100); eq(res.stars, 6); eq(res.sustains.held, res.sustains.total); }
});
test('the perfect bot full-combos 250 random charts, with powers and without', () => {
  for (let seed = 1; seed <= 250; seed++) { const { res } = autoplay(randomChart(seed, { duration: 30 }), { difficulty: DIFFICULTIES[seed % 5], loot: seed % 2 ? 'solo' : 'off', hz: 60 }); ok(res.fc && res.overstrums === 0 && res.misses === 0, `seed ${seed}: ${res.misses} missed, ${res.overstrums} overstrums`); eq(res.sustains.held, res.sustains.total, 'seed ' + seed); }
});

/** Plays with a bot and writes down every input. */
function record(chart, { skill = .75, seed = 1, ...o } = {}) {
  const s = new GameSession({ chart, seed, ...o }), tape = [], real = s.input.bind(s); s.input = (ev, t) => { tape.push([{ ...ev }, t]); real(ev, t); }; const r = new Rival({ session: s, skill, seed, personality: 'showboat' }), x = rng('noise' + seed);
  for (let i = 0; i < (chart.duration + 2) * 60; i++) { r.update(i / 60); s.update(i / 60); if (x() < .004) { const t = i / 60 + .001; s.input({ type: 'strum', dir: 1 }, t); } } return tape;
}
/** Replays a tape at a frame rate; `lag` delivers inputs that much after the frame that already covered them. */
function replay(chart, tape, hz, { lag = 0, ...o } = {}) {
  const s = new GameSession({ chart, ...o }), log = []; s.on('*', e => log.push(flat(e))); let i = 0;
  for (let f = -hz; f / hz < chart.duration + 3; f++) { const t = f / hz; while (i < tape.length && tape[i][1] + lag <= t) s.input(...tape[i++]); s.update(t); } while (i < tape.length) s.input(...tape[i++]);
  return { s, log, res: JSON.stringify(s.finish(), NUM) };
}
test('frame-rate independence: 30, 60, 174, 1000 Hz and wild jitter give the same events and results', () => {
  for (let seed = 1; seed <= 12; seed++) {
    const chart = seed % 2 ? randomChart(seed, { duration: 40 }) : fakeChart(), o = { difficulty: 'expert', seed, loadout: ['shadowClone', 'chainLightning', 'moshPit'], assist: { noFail: seed % 3 === 0 }, modifiers: seed % 4 === 0 ? ['vampire'] : [] }, tape = record(chart, o), a = replay(chart, tape, 60, o);
    ok(a.log.length > 150, 'something happened'); for (const [hz, lag] of [[30, 0], [174, 0], [1000, 0], [60, .004], [174, .004]]) { const b = replay(chart, tape, hz, { ...o, lag }); const at = a.log.findIndex((x, i) => x !== b.log[i]); eq(at, -1, `seed ${seed} ${hz} Hz lag ${lag}: ${a.log[at]} / ${b.log[at]}`); eq(a.log.length, b.log.length); eq(a.res, b.res); }
    const s = new GameSession({ chart, ...o }), r = rng(seed), log = []; s.on('*', e => log.push(flat(e))); let i = 0; for (let t = -1; t < chart.duration + 3; t += r() ** 4 * .5) { while (i < tape.length && tape[i][1] <= t) s.input(...tape[i++]); s.update(t); } eq(log.join('\n').slice(0, 1e6), a.log.slice(0, log.length).join('\n').slice(0, 1e6));
  }
});
test('determinism: same seed same song, other seed other loot', () => { const c = fakeChart(), go = (seed) => { const { log, res } = autoplay(c, { skill: .7, seed, rivalSeed: 3, difficulty: 'hard' }); return log.map(flat).join('\n') + JSON.stringify(res); }; eq(go(4), go(4)); assert.notEqual(go(4), go(5)); });
test('battle, duel and co-op do not depend on the frame rate either', () => {
  const c = fakeChart({ duration: 90 }), P = [{ difficulty: 'hard', rival: { skill: .85, personality: 'showboat' } }, { difficulty: 'expert', rival: { skill: .7, personality: 'clutch' } }];
  const run = (make, hz) => { const p = make(), log = []; p.on('*', e => log.push(flat(e))); p.sessions.forEach((s, i) => s.on('*', e => log.push(i + flat(e)))); for (let f = -hz; f / hz < 95; f++) p.update(f / hz); return log.join('\n') + JSON.stringify(p.finish(), NUM); };
  for (const make of [() => Battle.create({ chart: c, seed: 5, players: P }), () => Battle.create({ chart: c, seed: 6, players: P, boss: 'max' }), () => DuelScore.create({ chart: c, seed: 5, players: P }), () => Coop.create({ chart: c, seed: 5, players: P })]) { const a = run(make, 60); ok(a.length > 20000); eq(run(make, 30) === a, true); eq(run(make, 174) === a, true); }
});

test('paired sessions share one clock however the app drives them', () => {
  const chart = fakeChart({ duration: 90, seed: 5 }), make = (M, late) => { const mode = M === Battle ? 'battle' : 'duel', a = new GameSession({ chart, difficulty: 'expert', mode, seed: 3 }), b = new GameSession({ chart, difficulty: 'hard', mode, seed: 4, player: 1 }); let r = late ? null : new Rival({ session: b, seed: 9, id: 'dex' }); const g = M === DuelScore ? new DuelScore(a, b, chart) : new M(a, b, { seed: 3 }); r ??= new Rival({ session: b, seed: 9, id: 'dex' }); return { a, b, r, g }; };
  const tape = record(chart, { difficulty: 'expert', skill: .8 });
  const run = (M, hz, how, late) => { const { a, b, r, g } = make(M, late), log = []; for (const x of [a, b, g]) x.on('*', e => log.push(flat(e))); let i = 0; for (let f = -hz; f / hz < 92; f++) { const t = f / hz; while (i < tape.length && tape[i][1] <= t) how === 'pair' ? g.input({ ...tape[i][0], player: 0 }, tape[i++][1]) : a.input(...tape[i++]); if (how === 'pair') g.update(t); else { r.update(t + .05); a.update(t); b.update(t); g.update(t); } } return log.join('\n') + JSON.stringify(how === 'pair' ? [g.finish(), a.finish(), b.finish()] : [a.finish(), b.finish(), g.finish()].map((x, i, l) => l[(i + 2) % 3]), NUM); };
  for (const M of [Battle, DuelScore, Coop]) { const x = run(M, 60, 'pair'); ok(x.length > 20000); for (const [hz, how] of [[60, 'app'], [144, 'app'], [30, 'app'], [240, 'pair']]) eq(run(M, hz, how) === x, true, M.name + ' ' + hz + ' ' + how); }
  ok(run(Battle, 60, 'app', true).length > 20000, 'a rival that joins after the battle was made still plays');
  const { a, g } = make(Battle); let threw = 0; const off = a.on('miss', () => { off?.(); throw new Error('bad listener'); }); for (let f = 0; f < 60 * 20; f++) try { g.update(f / 60); } catch { threw++; } ok(a.state.misses > 5 && g.now > 19, 'survives a throwing listener (' + threw + ')');
});
test('nobody fails out of a duel, unless they signed No Net', () => {
  const chart = fakeChart({ duration: 90 }), go = (modifiers) => { const g = DuelScore.create({ chart, seed: 2, players: [{ difficulty: 'expert', modifiers }, { difficulty: 'expert', rival: { skill: .6 } }] }); for (let f = 0; f < 60 * 93; f++) g.update(f / 60); return g.finish(); };
  const x = go([]); eq(x.winner, 1); eq(x.reason, 'score'); eq(x.players[0].failed, false); eq(x.players[0].assisted, false); const y = go(['noNet']); eq(y.winner, 1); eq(y.reason, 'fail'); eq(y.players[0].failed, true);
});

test('mashing never scores well', () => {
  const styles = {
    strumOnly: (r, st) => ({ strum: 12, fret: 0 }), wild: () => ({ strum: 10, fret: 10 }), frantic: () => ({ strum: 18, fret: 25 }), tapper: () => ({ strum: 0, fret: 30 }), slow: () => ({ strum: 4, fret: 4 }),
  }; const worst = {};
  for (const [name, f] of Object.entries(styles)) for (const d of DIFFICULTIES) for (const mods of [[], ['allTaps']]) for (let seed = 1; seed <= 4; seed++) {
    const r = rng(name + seed), c = fakeChart({ seed: seed + 20 }), s = new GameSession({ chart: c, difficulty: d, seed, modifiers: mods, assist: { noFail: true } }), w = f(), ev = []; let mask = 0;
    if (w.strum) for (let t = 0; t < 64; t += 1 / w.strum * r.range(.6, 1.4)) ev.push([t, 0]); if (w.fret) for (let t = 0; t < 64; t += 1 / w.fret * r.range(.5, 1.5)) ev.push([t, 1]); ev.sort((a, b) => a[0] - b[0]);
    if (!w.fret) { mask = 1; s.input({ type: 'fret', lane: 0, down: true, mask }, 0); }
    for (const [t, k] of ev) if (k) { const lane = r.int(0, d === 'beginner' || d === 'easy' ? 2 : 4); mask ^= 1 << lane; s.input({ type: 'fret', lane, down: !!(mask >> lane & 1), mask }, t); } else s.input({ type: 'strum', dir: 1 }, t);
    const res = s.finish(), key = `${name} ${mods}`; worst[key] = Math.max(worst[key] || 0, res.percent); ok(res.stars <= 2, `${key} ${d} ${res.stars} stars ${res.percent}%`); ok(res.score / s.modMult < s.par.total * .2, `${key} ${d} ${res.score / s.par.total}`); if (d === 'easy' || d === 'beginner' ? mods.length : !mods.length) { const q = new GameSession({ chart: c, difficulty: d, seed, modifiers: mods }); mask = 0; if (!w.fret) q.input({ type: 'fret', lane: 0, down: true, mask: 1 }, 0); const r2 = rng(name + seed); for (const [t, k] of ev) if (k) { const lane = r2.int(0, d === 'beginner' || d === 'easy' ? 2 : 4); mask ^= 1 << lane; q.input({ type: 'fret', lane, down: !!(mask >> lane & 1), mask }, t); } else q.input({ type: 'strum' }, t); if (d !== 'beginner' || !mods.length) ok(q.state.failed, `${key} ${d} survived`); }
  }
  console.log('best accuracy by mashing:', JSON.stringify(worst, (k, v) => typeof v === 'number' ? Math.round(v) : v));
});
test('flailing: a flood of strays halves the pay, a few do not, and honest bad players never trip it', () => {
  const c = chartOf(Array.from({ length: 60 }, (_, i) => n(2, 2 + i * .5))), pay = (strays) => { const s = new GameSession({ chart: c, difficulty: 'expert', loot: 'off', assist: { noFail: true } }), hits = []; let flails = 0; s.on('hit', e => hits.push(e.points)); s.on('flail', () => flails++); const press = (m, l, d, t) => s.input({ type: 'fret', lane: l, down: d, mask: m }, t);
    press(2, 1, true, 0); for (let i = 0; i < 40; i++) { const t = 2 + i * .5; s.input({ type: 'strum' }, t); if (i < 20) for (let k = 0; k < strays; k++) s.input({ type: 'strum' }, t + .1 + k * .3 / strays); } return { hits, flails }; };
  const calm = pay(1), wild = pay(6); eq(calm.flails, 0); ok(wild.flails >= 1); eq(calm.hits[10], 60); eq(wild.hits[10], 25); eq(wild.hits[23], 60);
  let honest = 0; for (const d of DIFFICULTIES) for (const skill of [.2, .4, .6, .8]) for (let seed = 1; seed <= 3; seed++) for (const modifiers of [[], ['allTaps']]) { const s = new GameSession({ chart: fakeChart({ seed }), difficulty: d, seed, modifiers, assist: { noFail: true } }), r = new Rival({ session: s, skill, seed }); s.on('flail', () => honest++); for (let i = 0; i < 64 * 60; i++) { r.update(i / 60); s.update(i / 60); } } eq(honest, 0);
});
test('holding every fret and strumming in time does not beat a chart', () => { const c = fakeChart(), s = new GameSession({ chart: c, difficulty: 'expert', assist: { noFail: true } }); s.input({ type: 'fret', lane: 0, down: true, mask: 31 }, 0); for (const x of s.notes) s.input({ type: 'strum' }, x.t); ok(s.finish().percent < 40); });
test('invariants hold under random input of every kind', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const r = rng('fuzz' + seed), s = new GameSession({ chart: randomChart(seed), difficulty: r.pick(DIFFICULTIES), seed, loadout: r.shuffle(POOLS.solo).slice(0, 3), assist: { noFail: r() < .5, autoStrum: r() < .2 } }); let t = -2, mask = 0;
    while (t < 45) { t += r() * .06; const k = r(); if (k < .3) s.input({ type: 'strum' }, t); else if (k < .7) { const l = r.int(0, 4); mask ^= 1 << l; s.input({ type: 'fret', lane: l, down: !!(mask >> l & 1), mask }, t); } else if (k < .85) s.input({ type: 'whammy', value: r() }, t); else if (k < .87) s.input({ type: 'star' }, t); else if (k < .89) s.input({ type: 'power', slot: r.int(0, 2) }, t); else if (k < .9) s.input({ type: 'tilt', value: 1, active: r() < .5 }, t); else s.update(t); const st = s.state; ok(st.hits + st.misses <= st.total && st.rock >= 0 && st.rock <= 1 && st.score >= 0 && st.combo >= 1 && st.combo <= 4 && st.percent <= 100); }
    const res = s.finish(); ok(Math.abs(Object.values(res.breakdown).reduce((a, b) => a + b, 0) - res.score) < 1e-6); if (!res.failed) eq(res.hits + res.misses, res.total);
  }
});

test('speed: a frame costs far less than 0.05 ms', () => {
  const chart = fakeChart({ duration: 240 }), bench = (label, make, hz) => { let best = Infinity; for (let k = 0; k < 4; k++) { const f = make(), t0 = performance.now(); let c = 0; for (let i = 0; i / hz < 240; i++, c++) f(i / hz); best = Math.min(best, (performance.now() - t0) / c); } console.log(`${label}: ${(best * 1000).toFixed(2)} us per frame`); ok(best < .05, label + ' ' + best); };
  const tape = record(chart, { difficulty: 'expert', skill: .9 }); bench('session with a player, 60 Hz', () => { const s = new GameSession({ chart, difficulty: 'expert' }); let i = 0; return t => { while (i < tape.length && tape[i][1] <= t) s.input(...tape[i++]); s.update(t); s.drainEvents(); }; }, 60);
  bench('session + rival, 174 Hz', () => { const s = new GameSession({ chart, difficulty: 'expert' }), r = new Rival({ session: s, skill: .9 }); return t => { r.update(t); s.update(t); s.drainEvents(); }; }, 174);
  bench('boss battle, two rivals, 60 Hz', () => { const p = Battle.create({ chart, boss: 'max', players: [{ difficulty: 'expert', rival: { skill: .9 } }] }); return t => { p.update(t); p.drainEvents(); }; }, 60);
  const mix = chartOf(Array.from({ length: 30000 }, (_, i) => n(1 << (i * 7 % 5), 1 + i * .15)), { duration: 4600 }), t0 = performance.now(), s = new GameSession({ chart: mix, difficulty: 'expert' }), t1 = performance.now() - t0; let worst = 0; const u0 = performance.now(); for (let i = 0; i < 60 * 600; i++) s.update(i / 60); worst = (performance.now() - u0) / 36000; console.log(`79 min mix: ${s.notes.length} notes built in ${t1.toFixed(0)} ms, ${(worst * 1000).toFixed(2)} us per frame`); ok(t1 < 400);
});
