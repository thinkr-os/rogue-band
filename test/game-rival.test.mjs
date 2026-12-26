import test from 'node:test'; import assert from 'node:assert/strict';
import { n, chartOf, autoplay, randomChart } from './game-lib.mjs';
import { fakeChart } from './lib/fakeChart.js';
import { GameSession, Rival, PERSONALITIES, BOSSES, bossById, POWERS, Battle, DuelScore, Coop, planTurns } from '../src/game/index.js';
import { NS } from '../src/core/types.js';
const eq = assert.equal, ok = assert.ok, near = (a, b, e = 1e-6, m) => ok(Math.abs(a - b) <= e, `${m || ''} ${a} vs ${b}`);
const long = { ...fakeChart({ duration: 160 }), phrases: Array.from({ length: 12 }, (_, i) => ({ t: 6 + i * 12.5, end: 9 + i * 12.5 })) }, drive = (p, hz = 60, end = 164) => { const log = []; p.on('*', e => log.push(e)); for (let i = -hz; i / hz < end; i++) p.update(i / hz); return log; };
const ai = (skill, difficulty = 'hard', o = {}) => ({ difficulty, rival: { skill, ...o } });

test('skill is monotonic and lands where a person would', () => {
  const pct = (skill) => { let a = 0; for (let i = 1; i <= 6; i++) a += autoplay(long, { skill, difficulty: 'hard', rivalSeed: i, assist: { noFail: true }, hz: 30 }).res.percent; return a / 6; }, r = [0, .25, .5, .75, .9, 1].map(pct); for (let i = 1; i < r.length; i++) ok(r[i] > r[i - 1], r.join()); ok(r[0] > 35 && r[0] < 65, String(r[0])); ok(r[2] > 75 && r[2] < 90, String(r[2])); eq(r[5], 100);
});
test('timing noise looks human: spread shrinks with skill, never machine-exact', () => { const sd = (skill) => autoplay(long, { skill, difficulty: 'expert', assist: { noFail: true } }).res.timing.sd; const a = sd(.3), b = sd(.9); ok(a > 16 && a < 36, String(a)); ok(b > 4 && b < 12, String(b)); eq(sd(1) < 1e-6, true); });
test('personalities show', () => {
  const run = (personality, skill = .7) => { const acc = {}; let mean = 0; for (let i = 1; i <= 8; i++) { const { res } = autoplay(long, { personality, skill, difficulty: 'hard', rivalSeed: i, assist: { noFail: true }, hz: 30 }); mean += res.timing.mean / 8; for (const s of res.sections) { const a = acc[s.kind] ??= [0, 0]; a[0] += s.hits; a[1] += s.total; } } return { mean, pct: (k) => acc[k][0] / acc[k][1] }; };
  const c = run('choker'), s = run('steady'); ok(c.pct('solo') < s.pct('solo') - .08, `${c.pct('solo')} ${s.pct('solo')}`); ok(run('rusher').mean < -3); ok(run('dragger').mean > 2); ok(run('showboat').pct('chorus') < s.pct('chorus')); for (const id in PERSONALITIES) ok(PERSONALITIES[id].name && PERSONALITIES[id].blurb);
});
test('hoarders hoard, showboats do not', () => { const fired = (personality) => { let c = 0; for (let i = 1; i <= 5; i++) c += autoplay(long, { personality, skill: .9, difficulty: 'hard', seed: i }).res.powersUsed.length; return c; }; ok(fired('showboat') > fired('hoarder')); });
test('rivals fight back against sabotage', () => { const s = new GameSession({ chart: long, difficulty: 'hard', assist: { noFail: true } }), r = new Rival({ session: s, skill: .9 }), log = []; s.on('sabotageOff', e => log.push(e)); r.update(20); s.sabotage('whammyBomb'); s.sabotage('brokenString'); r.update(30); eq(log.length, 2); ok(log.every(e => e.why === 'fixed' || e.why === 'purged'), JSON.stringify(log)); });
test('a rival can be built from a Hero id', () => { const s = new GameSession({ chart: long }), r = new Rival({ session: s, id: 'dex' }); eq(r.skill, bossById('dex').skill); eq(r.p, PERSONALITIES.machine); eq(new Rival({ session: s, id: 'nobody' }).skill, .7); eq(new Rival({ session: s, id: 'dex', skill: .3 }).skill, .3); });

test('Hero data is complete', () => {
  ok(BOSSES.length >= 4); let last = 0; for (const b of BOSSES) { ok(b.skill > last); last = b.skill; ok(b.name && b.title && b.bio && PERSONALITIES[b.personality]); for (const k of ['intro', 'attack', 'playerStreak', 'playerMiss', 'hurt', 'phase', 'win', 'lose']) ok(b.taunts[k]?.length, b.id + ' ' + k); ok(b.attacks.length >= 2); for (const a of b.attacks) { eq(POWERS[a.use].kind, 'battle'); ok(a.tell >= 1.4 && a.cooldown >= 20 && a.line && Object.keys(a.when).length === 1); } ok(b.weak.hint && b.weak.push > 1 && b.weak.skill < 0); ok(b.phases.length); }
});

test('battle: the better player wins, equals go the distance', () => {
  let w = 0, ko = 0; for (let seed = 1; seed <= 10; seed++) { const p = Battle.create({ chart: long, seed, players: [ai(.9), ai(.65)] }); p.advance(170); const r = p.finish(); if (r.winner === 0) w++; if (r.reason === 'ko') ko++; } ok(w >= 9, String(w)); ok(ko >= 3);
  let far = 0; for (let seed = 1; seed <= 10; seed++) { const p = Battle.create({ chart: long, seed, players: [ai(.8), ai(.8)] }); p.advance(170); if (p.finish().reason !== 'ko') far++; } ok(far >= 6, String(far));
});
test('battle: one rope, seen from both sides', () => { const p = Battle.create({ chart: long, seed: 3, players: [ai(.95), ai(.6)] }); for (let t = 0; t < 60; t += 1) { p.update(t); near(p.sessions[0].state.rock + p.sessions[1].state.rock, 1, 1e-9); near(p.sessions[0].state.rock, p.state.tug, 1e-9); } ok(p.state.tug > .6); ok(!p.sessions[1].state.failed, 'nobody fails on their own in a battle'); });
test('battle: a sabotage flies for 1.2 s, warns the victim, and lands on the other side', () => {
  const p = Battle.create({ chart: long, seed: 1, players: [{ difficulty: 'hard', loadout: ['blackout', 'magnet'] }, ai(1)] }), log = []; p.on('*', e => log.push(e)); const v = []; p.sessions[1].on('*', e => { if (/incoming|sabotage/.test(e.type)) v.push(e); });
  p.update(3); p.input({ type: 'power', player: 0 }, 3); eq(p.sessions[0].state.powers[0].id, 'magnet'); eq(p.state.incoming.length, 1); p.update(4); eq(p.sessions[1].state.active.length, 0); p.update(4.3); eq(p.sessions[1].state.active[0].id, 'blackout'); eq(v[0].type, 'incoming'); eq(v[1].type, 'sabotage'); near(v[1].t - v[0].t, 1.2, .011); eq(log.filter(e => e.type === 'sabotageLanded')[0].blocked, false);
  p.input({ type: 'power', player: 0 }, 4.5); eq(p.sessions[0].state.active[0].id, 'magnet', 'solo powers stay home');
});
test('battle: a thief brings the loot home', () => { const p = Battle.create({ chart: long, seed: 1, players: [{ difficulty: 'hard', loadout: ['pickpocket'] }, { difficulty: 'hard', loadout: ['ampFire'] }] }); p.update(2); p.input({ type: 'power', player: 0 }, 2); p.update(7); eq(p.sessions[0].state.powers[0].id, 'ampFire'); eq(p.sessions[1].state.powers[0], null); });
test('battle: no knock-out in the opening, sudden death at the end, a decision always', () => {
  const p = Battle.create({ chart: long, seed: 1, players: [{ difficulty: 'expert' }, ai(1, 'expert')] }), log = drive(p); const ko = log.find(e => e.type === 'ko'); ok(ko && ko.t >= 26, String(ko?.t)); eq(p.finish().winner, 1); const q = Battle.create({ chart: long, seed: 2, players: [ai(.8), ai(.8)] }), l2 = drive(q); const sd = l2.find(e => e.type === 'suddenDeath'); ok(sd.left > 12 && sd.left < 41); eq(l2.filter(e => e.type === 'end').length, 1); ok(q.state.over);
  const even = Battle.create({ chart: chartOf(Array.from({ length: 40 }, (_, i) => n('R', 1 + i * .5))), seed: 1, players: [{ ...ai(1), modifiers: ['emptyPockets', 'cleanHands'] }, { ...ai(1), modifiers: ['emptyPockets', 'cleanHands'] }] }); drive(even, 60, 30); eq(even.state.winner, -1, 'two perfect runs are a draw');
});
test('battle: Heroes telegraph, attack, taunt, and open up in their weak sections', () => {
  for (const b of BOSSES) { let sent = 0; for (let seed = 1; seed <= 2; seed++) { const p = Battle.create({ chart: long, seed, boss: b.id, players: [ai(.88)] }), log = drive(p, 30); eq(p.boss.id, b.id); const tells = log.filter(e => e.type === 'bossTell'); sent += tells.length; for (const t of tells) { const s = log.find(e => e.type === 'sabotageSent' && e.free && e.t >= t.t); if (s) { near(s.t - t.t, t.in, .14); eq(s.id, t.use); } ok(t.line); } for (let i = 1; i < tells.length; i++) ok(tells[i].t - tells[i - 1].t > 5, b.id + ' spams'); ok(log.some(e => e.type === 'exposed' && e.on), b.id); ok(log.some(e => e.type === 'taunt')); ok(log.some(e => e.type === 'end')); } ok(sent >= 1, b.id + ' never attacked'); }
});
test('battle: Heroes go for the lane you miss most', () => {
  const notes = Array.from({ length: 300 }, (_, i) => n(['G', 'R', 'Y', 'B'][i % 4], 1 + i * .25)), p = Battle.create({ chart: chartOf(notes), seed: 1, boss: 'dex', players: [{ difficulty: 'hard' }] }); let lane = -1; p.sessions[0].on('sabotage', e => { if (e.id === 'brokenString') lane = e.lane; });
  let held = 0; for (const x of notes) { p.update(x.t - .03); const l = Math.log2(x.lanes); if (l === 2) continue; p.input({ type: 'fret', lane: l, down: true, mask: x.lanes, player: 0 }, x.t - .02); p.input({ type: 'strum', player: 0 }, x.t); held = x.lanes; } eq(lane, 2); ok(held);
});
test('battle: works on sessions the app made itself, in the plain app loop', () => {
  const a = new GameSession({ chart: long, difficulty: 'hard', player: 0, seed: 1 }), b = new GameSession({ chart: long, difficulty: 'hard', player: 1, seed: 2, assist: { noFail: true } }), hero = new Rival({ session: b, id: 'max', seed: 9 }), me = new Rival({ session: a, skill: .9 }), p = new Battle(a, b, { seed: 1 });
  eq(p.boss.id, 'max'); eq(a.lootOpts.kind, 'battle'); for (let i = -60; i < 164 * 60; i++) { const t = i / 60; hero.update(t); me.update(t); a.update(t); b.update(t); p.update(t); } ok(p.state.over); ok(p.state.landed[0] + p.state.landed[1] > 2); const r = p.finish(); eq(r.players.length, 2); JSON.stringify(r);
});

test('duel: turns alternate, follow bars, share the notes, end together', () => {
  for (let seed = 0; seed < 12; seed++) for (const chart of [long, randomChart(seed + 1, { duration: 90 }), fakeChart()]) {
    const t = planTurns(chart, { seed, difficulty: 'hard' }), load = [0, 0]; eq(t[0].t, 0); for (let i = 1; i < t.length; i++) { near(t[i].t, t[i - 1].end); assert.notEqual(t[i].player, t[i - 1].player); } for (const x of t) if (x.player < 2) load[x.player] += x.notes; eq(t.at(-1).player, 2); const all = load[0] + load[1]; ok(Math.abs(load[0] - load[1]) / all < .45, `${load} seed ${seed} ${chart.songId}`); eq(all + t.at(-1).notes, chart.tracks.guitar.hard.length);
  }
  const first = new Set(Array.from({ length: 20 }, (_, i) => planTurns(long, { seed: i })[0].player)); eq(first.size, 2, 'the coin is fair');
});
test('duel: each player only gets their own notes, and the fairer share wins', () => {
  const p = DuelScore.create({ chart: long, seed: 4, players: [ai(.95, 'expert'), ai(.75, 'easy')] }); for (const [i, s] of p.sessions.entries()) for (const x of s.notes) { const t = p.turns.findLast(q => q.t <= x.t + .02); ok(t.player === 2 || t.player === i); } const log = drive(p); eq(p.state.over, true); ok(p.finish().winner >= 0); ok(log.filter(e => e.type === 'turn').length === p.turns.length); ok(log.some(e => e.type === 'turnSoon')); ok(p.sessions.every(s => s.state.done));
  let hard = 0; for (let seed = 1; seed <= 9; seed++) { const q = DuelScore.create({ chart: long, seed, players: [ai(.95, 'expert'), ai(.7, 'easy')] }); q.advance(170); if (q.finish().winner === 0) hard++; } ok(hard >= 6, String(hard));
  let easy = 0; for (let seed = 1; seed <= 8; seed++) { const q = DuelScore.create({ chart: long, seed, players: [ai(.55, 'expert'), ai(.95, 'easy')] }); q.advance(170); if (q.finish().winner === 1) easy++; } ok(easy >= 7, 'a good beginner beats a sloppy expert');
});
test('duel: works on ready-made sessions', () => { const a = new GameSession({ chart: long, difficulty: 'hard', player: 0 }), b = new GameSession({ chart: long, difficulty: 'hard', player: 1 }), before = a.state.total, d = new DuelScore(a, b, long); ok(a.state.total < before); ok(a.state.total + b.state.total >= before); ok(d.turns.length > 2); });

test('coop: one tank, both light up', () => {
  const p = Coop.create({ chart: long, seed: 1, players: [ai(1), ai(1)] }), log = drive(p), on = log.filter(e => e.type === 'starOn'); ok(on.length >= 2); ok(p.sessions.every(s => s.villainy.deployed === on.length)); const r = p.finish(); eq(r.stars, 6); eq(r.failed, false); ok(r.bonus > 0); near(r.score, r.players[0].score + r.players[1].score + r.bonus, 2); ok(log.some(e => e.type === 'lockedIn')); eq(log.filter(e => e.type === 'end').length, 1);
});
test('coop: a fallen player is pulled up by Villainy, twice; two down is the end', () => {
  const p = Coop.create({ chart: long, seed: 1, players: [ai(1, 'expert'), { difficulty: 'expert' }] }), log = drive(p); const down = log.filter(e => e.type === 'down'), up = log.filter(e => e.type === 'revived'); ok(down.length >= 2 && down.every(e => e.player === 1)); ok(up.length >= 1 && up.length <= 2); ok(up[0].t > down[0].t); const f = p.finish(); eq(f.players[1].hits, 0); ok(f.players[1].misses > 0, 'notes keep passing while you are down');
  const q = Coop.create({ chart: long, seed: 1, players: [{ difficulty: 'expert' }, { difficulty: 'expert' }] }), l2 = drive(q); eq(l2.filter(e => e.type === 'fail').length, 1); eq(q.finish().failed, true); ok(q.sessions.every(s => s.state.failed));
});
test('coop: while someone is down the crowd leaves', () => { const p = Coop.create({ chart: long, seed: 1, players: [{ ...ai(1, 'expert'), modifiers: ['cleanHands', 'emptyPockets'] }, { difficulty: 'expert' }] }), log = drive(p); const d = log.find(e => e.type === 'down'); ok(d); ok(p.sessions[0].rock.low < .95); });
test('a rival plays on after being lane-swapped mid-sustain', () => { const c = randomChart(5, { duration: 60 }), s = new GameSession({ chart: c, difficulty: 'expert', loot: 'off', assist: { noFail: true } }), r = new Rival({ session: s, skill: 1 }); for (let t = 5; t < 55; t += 5) { r.update(t); s.sabotage('laneSwap'); } r.update(65); s.update(66); eq(s.state.misses, 0); eq(s.state.overstrums, 0); ok(s.notes.every(x => x.state === NS.HIT)); });
