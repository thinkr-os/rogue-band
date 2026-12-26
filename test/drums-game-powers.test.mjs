// Every power, sabotage and contract on drums, and drums in two-player games. node --test test/drums-game-powers.test.mjs     Strikes are simulated.
import test from 'node:test'; import assert from 'node:assert/strict';
import { C, F, H, K, S, T, chartOf, d, drumChart, flat, play as play0, robot, session } from './drums-game-lib.mjs'; import { Battle, Coop, DuelScore, DRUM_MODIFIERS, DRUM_POWERS, GameSession, MODIFIER_LIST, POWER_LIST } from '../src/game/index.js'; import { DIFFICULTIES, NS } from '../src/core/types.js';
const eq = assert.equal, ok = assert.ok, near = (a, b, e = 1e-6, m) => ok(Math.abs(a - b) <= e, `${m || ''} ${a} vs ${b}`), L = { S, H, T, C, F, K };
const play = (notes, o = {}, c) => play0(notes, { ...o, assist: { noFail: true, ...o.assist } }, c);
/** row(80, 'SKHK', .25): one pad after the other. */
const row = (k, pads = 'S', gap = .5, t0 = 1, vel) => Array.from({ length: k }, (_, i) => d(L[pads[i % pads.length]], t0 + i * gap, vel));
/** Plays notes a..b as written, off seconds late. */
const beat = (p, a, b, off = .02, x) => { for (let i = a; i < b; i++) { const n = p.s.raw0[i]; p.hit(Math.log2(n.lanes), n.t + off, x); } return p; };
const armed = (id, notes = row(80), c, o = {}) => { const p = play(notes, { loadout: [id], ...o }, c); p.s.raw0 = notes; return p; }, plain = (notes = row(80), c, o) => { const p = play(notes, o, c); p.s.raw0 = notes; return p; };

test('texts: every contract and power has drum words or keeps its own, ids and prices never change', () => {
  for (const m of MODIFIER_LIST) { const x = DRUM_MODIFIERS[m.id]; if (['noHopo', 'openSeason', 'heldHostage'].includes(m.id)) eq(x, undefined); else { eq(x.mult, m.mult); eq(x.icon, m.icon); ok(!/strum|finger|fret|lane|string/i.test(x.blurb), m.id + ': ' + x.blurb); } }
  for (const p of POWER_LIST) { const x = DRUM_POWERS[p.id]; eq(x.duration, p.duration); ok(!/strum|finger|fret|whammy|hammer|string|sustain/i.test(x.rules + (x.counter || '') + x.blurb), `${p.id}: ${x.blurb} ${x.rules} ${x.counter}`); }
});
test('Chain Lightning plays the next two notes; hitting them yourself is free', () => {
  const p = armed('chainLightning'); p.send('power', .9); beat(p, 0, 1).at(1.5); eq(p.st.hits, 3); eq(p.of('arc').length, 2); beat(p, 1, 3).at(2.4); eq(p.st.strays, 0); eq(p.st.overstrums, 0); beat(p, 3, 30).at(15.8); eq(p.st.misses, 0); eq(p.of('powerOff')[0].why, 'spent'); eq(p.st.autos, 12);
});
test('Bloodsucker refills the meter about three times as fast', () => { const gain = (id) => { const p = armed(id || 'headsman', row(40), {}, { tuning: { rockStart: .3 } }); if (id) p.send('power', .9); beat(p, 0, 7).at(4.4); return p.st.rock - .3; }, k = gain('bloodsucker') / gain(null); ok(k > 2.4 && k < 4, String(k)); });
test('Shadow Clone catches what the hands (and the camera) drop, at half pay, but not the full combo', () => { const p = armed('shadowClone'); beat(p, 0, 12).send('power', 6.6).at(13.5); eq(p.st.misses, 0); eq(p.st.streak, 12); eq(p.st.mult, 2); const c = p.of('hit').find(e => e.auto === 'clone'); eq(c.points, 50); p.at(15); ok(p.st.misses > 0); eq(p.end().fc, false); });
test('Iron Streak absorbs four misses', () => { const p = armed('ironStreak'); beat(p, 0, 12).send('power', 6.6).at(6.85); const r = p.st.rock; p.at(8.9); eq(p.st.streak, 12); near(p.st.rock, r); eq(p.of('shield').length, 4); eq(p.of('powerOff')[0].why, 'spent'); p.at(9.4); eq(p.st.streak, 0); });
test('Magnet: any pad counts for hands, the foot stays the foot, wide window, free strays', () => {
  const p = armed('magnet', row(60, 'SHTK', .25)); p.send('power', .9); for (let i = 0; i < 30; i++) p.hit(i % 4 === 3 ? K : F, 1 + i * .25 + (i === 5 ? .13 : 0)); p.hit(C, 3.1).hit(C, 3.15).at(8.6); eq(p.st.hits, 30); eq(p.st.misses, 0); eq(p.st.strays, 0); p.at(9.5); eq(p.s.win, .095);
  const q = armed('magnet', row(8, 'K')); q.send('power', .9).hit(S, 1).at(1.5); eq(q.st.hits, 0);
});
test('Overload plays the whole highway, counts for phrases and is not wasted on an empty one', () => {
  const p = armed('overload', row(80), { phrases: [{ t: 2, end: 3.2 }] }); beat(p, 0, 1).send('power', 1.55).at(1.6); p.at(2); eq(p.of('overload')[0].count, 4); eq(p.st.hits, 5); eq(p.st.streak, 1); eq(p.of('phrase')[0].ok, true); beat(p, 1, 7).at(4.5); eq(p.st.strays, 0); eq(p.st.misses, 0);
  const q = armed('overload', row(10, 'S', .5, 20)); q.send('power', 1).at(1.5); eq(q.of('powerDenied').length, 1); eq(q.st.powers[0].id, 'overload');
});
test('Double or Nothing: win, one slip forgiven, lose', () => {
  const base = beat(plain(), 0, 24).at(13.5).st.score, win = armed('doubleOrNothing'); win.send('power', .5); beat(win, 0, 24).at(13.5); const g = win.of('gamble')[0]; eq(g.won, true); eq(win.st.score, base + g.points);
  const slip = armed('doubleOrNothing'); slip.send('power', .5); beat(slip, 0, 9); beat(slip, 10, 24).at(13.3); eq(slip.of('gamble')[0].won, true); eq(slip.of('shield').length, 1); eq(slip.st.misses, 1);
  const lose = armed('doubleOrNothing'); beat(lose, 0, 10).at(5.8); const before = lose.st.score; lose.send('power', 5.9); beat(lose, 10, 15).at(9.5); eq(lose.of('gamble')[0].lost, true); eq(lose.st.score, before);
});
test('Mosh Pit, Headsman, Venom Drip and Time Heist work as on guitar', () => {
  const a = armed('moshPit'); a.send('power', .9); beat(a, 0, 5).at(3.5); eq(a.st.streak, 10); eq(a.st.mult, 2); const pay = (off) => { const p = armed('headsman'); p.send('power', .5); beat(p, 0, 1, off).at(1.5); return p.of('hit')[0].points / 1; }; eq(pay(0), 120); eq(pay(.08), 25);
  const v = armed('venomDrip'); v.send('power', .5); beat(v, 0, 10, 0).at(6); near(v.st.starMeter, .15); const t = armed('timeHeist'); t.send('power', 2).at(12); near(t.of('timeWarp')[0].rate, .78); near(t.of('timeWarp')[1].rate, 1);
});
test('Pad Swap: notes trade pads, the kick stays, a run of eighteen puts the kit back', () => {
  const N = row(80, 'SKHKTKFK', .25), p = plain(N); p.s.sabotage('laneSwap', {}, 1); const on = p.s.notes.filter(n => n.t >= 2 && n.t < 10); ok(on.some(n => n.lanes !== n.lanes0)); ok(p.s.notes.every(n => (n.lanes0 === 32) === (n.lanes === 32))); const map = {}; for (const n of on) { map[n.lanes0] ??= n.lanes; eq(map[n.lanes0], n.lanes); } eq(new Set(Object.values(map)).size, Object.keys(map).length); eq(p.of('notesChanged').length, 1);
  p.at(1.8); for (const n of p.s.notes) { if (n.t > 9.5) break; if (n.t > 1.9) p.hit(Math.log2(n.lanes), n.t).at(n.t); } p.at(9.4); eq(p.st.misses, 4); eq(p.of('sabotageOff')[0].why, 'fixed'); ok(p.of('sabotageOff')[0].t < 7); ok(p.s.notes.filter(n => n.t > 7).every(n => n.lanes === n.lanes0));
});
test('Torn Skin: the notes of one hand pad move until it has been hit five times', () => {
  const N = row(80, 'KSKH', .25), p = plain(N); p.s.sabotage('brokenString', {}, .5); const lane = p.st.active[0].lane; ok(lane === S || lane === H, 'never the kick'); eq(p.st.active[0].hpMax, 5); for (const n of p.s.notes) if (n.t >= 1.5 && n.t < 9.5) ok(n.lanes !== 1 << lane, 'nothing on the torn pad'); eq(p.s.notes.length, 80); p.at(2.2); for (let i = 0; i < 5; i++) p.hit(lane, 2.3 + i * .06, { limb: i & 1 ? 'L' : 'R' }); p.at(2.9); eq(p.of('mash').length, 5); ok(p.s.notes.every(n => n.t < 3.9 || n.lanes === n.lanes0)); eq(p.of('sabotageOff')[0].why, 'fixed'); const h = p.st.hits; eq(p.st.strays, 0, 'mending is not flailing'); beat(p, 20, 40).at(11.3); eq(p.st.hits - h, 20);
});
test('Kick Bomb: ten kicks defuse it, otherwise the multiplier is gone', () => {
  const p = plain(row(80, 'SK', .25)); p.s.sabotage('whammyBomb', {}, .5); beat(p, 0, 22).at(6.6); eq(p.of('pump').length, 10); eq(p.of('sabotageOff')[0].why, 'fixed'); eq(p.of('boom').length, 0);
  const q = plain(row(80, 'S', .25)); beat(q, 0, 31).at(8.7); ok(q.st.mult >= 4); q.s.sabotage('whammyBomb', {}, q.s.now); beat(q, 31, 60); q.at(15.9); eq(q.of('boom').length, 1); ok(q.st.mult <= 2, 'x' + q.st.mult); eq(q.st.misses, 0);
});
test('Amp Fire, Stage Fright and Villainy as the cure', () => {
  const p = plain(row(80, 'SHK', .25)); p.s.sabotage('ampFire', {}, .5); beat(p, 0, 10, 0).at(3.9); eq(p.of('sabotageOff')[0].why, 'fixed', 'twenty hits, Perfects count twice'); const q = plain(row(80, 'SHK', .25)); q.s.sabotage('stageFright', {}, .5); beat(q, 0, 19).at(5.7); ok(q.st.mult <= 2); beat(q, 19, 22).at(6.7); eq(q.of('sabotageOff')[0].why, 'fixed');
  const v = plain(row(80, 'S', .5), {}, { starStart: .6 }); v.s.sabotage('blackout', {}, .5); v.s.villainy.setMeter(.6, .5); v.send('star', 1.2).at(1.6); eq(v.of('sabotageOff')[0].why, 'purged');
});
test('Rusty Hinges: exact aim, tighter window, half extra pay', () => {
  const where = [.45, .55, 0, 0, 0], cam = { where, source: 'camera' }, p = plain(row(80, 'S'), {}, { assist: { aim: 'loose' } }); p.hit(H, 1, cam).at(1.5); eq(p.st.hits, 1, 'loose aim rescues it'); p.s.sabotage('rustyStrings', {}, 1.5); ok(p.s.notes.filter(n => n.rusted).length >= 17); p.at(2.6).hit(H, 3, cam).hit(S, 3.5).hit(S, 4.08).at(4.6); eq(p.st.hits, 2); eq(p.of('hit').at(-1).points, 90); eq(p.of('hit').at(-1).note.t, 3.5); eq(p.of('sabotage').length, 1);
});
test('Harder!: experts get both hands full, everybody else the next chart up', () => {
  const c = drumChart(), s = session(c, { difficulty: 'medium' }); const n0 = s.notes.length; s.sabotage('difficultyUp', {}, 10); ok(s.notes.length > n0); ok(s.notes.every((n, i) => !i || n.t >= s.notes[i - 1].t)); for (const pads of ['S', 'SH']) { const e = plain(row(80, pads), {}, { difficulty: 'expert' }); e.s.sabotage('difficultyUp', {}, 5); eq(e.s.notes.length, 80 + 16); const at = e.s.notes.filter(n => Math.abs(n.t - 8) < .01); eq(at.length, 2); ok(at[0].lanes !== at[1].lanes); ok(at.every(n => n.lanes !== 32)); }
});
test('Earthquake: a clean hit on the downbeat keeps you standing', () => { const p = plain(row(80), {}, {}); p.s.sabotage('earthquake', {}, 1.5); beat(p, 0, 80).at(14); ok(p.of('aftershock').length >= 3); ok(p.of('aftershock').every(e => e.stood)); const q = plain(row(80)); q.s.sabotage('earthquake', {}, 1.5); q.at(14); ok(q.of('aftershock').every(e => e.slip)); });
test('Pickpocket, Venom Leak, Tinnitus, Blackout run and end cleanly', () => { const p = armed('moshPit'); p.s.sabotage('pickpocket', {}, 1); eq(p.of('stolen')[0].power, 'moshPit'); for (const id of ['venomLeak', 'tinnitus', 'blackout']) p.s.sabotage(id, {}, 1); eq(p.st.active.length, 3); beat(p, 0, 40).at(21); eq(p.st.active.length, 0); });

test('contracts: pads move but the kick never does, doubles use a second hand, left out ones say so', () => {
  const c = drumChart(), base = session(c).notes; for (const id of ['mirror', 'shuffle', 'chaos']) { const n = session(c, { modifiers: [id], seed: 3 }).notes; eq(n.length, base.length); ok(n.some((x, i) => x.lanes !== base[i].lanes), id); const kicks = (a) => a.filter(x => x.lanes === 32).map(x => x.t).join(); eq(kicks(n), kicks(base)); }
  const two = session(c, { modifiers: ['doubleNotes'] }); ok(two.notes.length > base.length * 1.15); for (let i = 0; i < two.notes.length;) { let j = i, hands = 0; while (j < two.notes.length && two.notes[j].t === two.notes[i].t) hands += two.notes[j++].lanes !== 32; ok(hands <= 2, 'never three hands'); i = j; }
  for (const id of ['noHopo', 'openSeason', 'heldHostage']) { const s = session(c, { modifiers: [id, 'vampire'] }); eq(s.notes.length, base.length); eq(s.mods.dropped[0].because, 'drums'); eq(s.mods.ids.join(), 'vampire'); eq(s.state.modMult ?? s.mods.mult, 1.35); }
});
test('every contract can be signed on every difficulty and played to the end by the robot', () => {
  for (const m of Object.keys(DRUM_MODIFIERS)) for (const difficulty of DIFFICULTIES) { const { res } = robot(drumChart({ duration: 40 }), { difficulty, modifiers: [m], seed: 2 }); ok(!res.failed && res.percent === 100, `${m} ${difficulty} ${res.percent}`); }
});
test('Ghost Foot and the foot assist play the kick; only the assist costs score', () => {
  const N = row(40, 'SK', .25), a = plain(N, {}, { modifiers: ['allTaps'] }), b = plain(N, {}, { assist: { autoKick: true } }); for (const p of [a, b]) { for (let i = 0; i < 40; i += 2) p.hit(S, N[i].t); p.at(12); eq(p.st.misses, 0); eq(p.of('hit').filter(e => e.how === 'assist').length, 20); } ok(b.st.score < a.st.score / .85 + 1); ok(b.st.score > 0); const c = plain(N, {}, { assist: { autoKick: true } }); c.hit(K, 1.25).at(1.7); eq(c.st.strays, 0, 'kicking along is fine');
});
test('No Net gives three lives, Surgical and No Sloppy Seconds narrow the window, Vampire bleeds, Heavy Hands bill strays', () => {
  const p = play0(row(20), { modifiers: ['noNet'] }); p.at(1.95); eq(p.s.failedAt, -1); eq(p.st.misses, 2); p.at(2.4); eq(p.st.failed, true); const v = plain(row(20, 'S', 2), {}, { modifiers: ['vampire'] }); beat(v, 0, 1).at(1.4); const r = v.st.rock; v.at(2.9); ok(v.st.rock < r); const h = plain(row(20), {}, { modifiers: ['heavyHands'] }); h.hit(H, 1.2).at(1.6); eq(h.st.overstrums, 1);
});
test('phrases forgive one slip in ten, loot runs one in seven', () => {
  const N = row(60, 'SHK', .25), c = { phrases: [{ t: 1, end: 3.9 }, { t: 5, end: 6 }] }, p = plain(N, c); for (let i = 0; i < 40; i++) if (i !== 4 && i !== 17) p.hit([S, H, K][i % 3], N[i].t); p.at(12); assert.deepEqual(p.of('phrase').map(e => e.ok), [true, false]); ok(p.st.starMeter > 0);
  let banked = 0, runs = 0; for (let seed = 1; seed <= 6; seed++) { const ch = drumChart({ duration: 120, seed }), { log, s } = robot(ch, { seed, loot: 'solo', skill: 1 }); banked += log.filter(e => e.type === 'loot').length; runs += s.lootRuns.runs.length; } ok(runs >= 18, String(runs)); eq(banked, runs);
});

const flatAll = (log) => log.map(e => flat({ ...e, struck: 0 }));
const pair = (Kind, tracks, hz, { seed = 3, human = [], skills = [.8, .7] } = {}) => {
  const chart = drumChart({ duration: 60 }), players = tracks.map((track, i) => ({ track, difficulty: 'hard', assist: { noFail: true }, rival: human.includes(i) ? undefined : { skill: skills[i] }, tuning: human.includes(i) ? { grace: .2 } : undefined })), g = new Kind(Kind.build ? Kind.build({ chart, players, seed }) : {}), log = []; for (const s of g.sessions) s.on('*', e => { if (e.type !== 'strike') log.push(e); }); g.on('*', e => log.push(e));
  const notes = human.length ? g.sessions[human[0]].notes.map(n => [n.t, Math.log2(n.lanes)]) : []; let k = 0; const ev = notes.filter((_, i) => i % 9 !== 4).map(([t, l], i) => [t + ((i * 37) % 21 - 10) / 500, t + .05 + (i * 13 % 10) / 100, l, i]).sort((a, b) => a[1] - b[1]);
  for (let t = -1; t < 63; t += 1 / hz) { while (k < ev.length && ev[k][1] <= t) { const [at, , lane, i] = ev[k++]; g.sessions[human[0]].input({ type: 'hit', player: human[0], lane, limb: lane === K ? 'kick' : i & 1 ? 'L' : 'R', velocity: .7, source: 'keys' }, at); } g.update(t); } const res = g.finish ? g.finish() : null; return { g, log, res };
};
test('two drummers, or a drummer against a guitar: same game at every frame rate', () => {
  for (const Kind of [Battle, DuelScore, Coop]) for (const tracks of [['drums', 'drums'], ['drums', 'guitar'], ['guitar', 'drums']]) for (const human of [[], [tracks.indexOf('drums')]]) {
    const what = `${Kind.name} ${tracks} human ${human}`, a = pair(Kind, tracks, 60, { human }), A = flatAll(a.log); ok(A.length > 200, what); a.g.sessions.forEach((s, i) => { eq(s.track, tracks[i]); const r = s.finish(); ok(r.percent > 55, `${what} ${i}: ${r.percent}`); }); for (const hz of [30, 144]) { const B = flatAll(pair(Kind, tracks, hz, { human }).log), at = A.findIndex((x, i) => x !== B[i]); eq(at, -1, `${what} ${hz} Hz: ${A[at]} / ${B[at]}`); eq(A.length, B.length); }
  }
});
test('in a battle drummers bank sabotage, throw it, and get hit by it', () => { let thrown = 0, got = 0; for (let seed = 1; seed <= 4; seed++) { const { log } = pair(Battle, ['drums', 'drums'], 60, { seed, skills: [.95, .95] }); thrown += log.filter(e => e.type === 'powerOn').length; got += log.filter(e => e.type === 'sabotage').length; } ok(thrown > 4 && got > 2, `${thrown} ${got}`); });
