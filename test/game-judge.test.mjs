import test from 'node:test'; import assert from 'node:assert/strict';
import { play, n, chartOf } from './game-lib.mjs';
import { NS, KIND } from '../src/core/types.js';
const { HOPO, TAP, ROLL } = KIND, eq = assert.equal, ok = assert.ok;
const clean = (p, hits) => { eq(p.st.hits, hits, 'hits'); eq(p.st.misses, 0, 'misses'); eq(p.st.overstrums, 0, 'overstrums'); };

test('strum window and accuracy grades', () => {
  for (const [ms, acc] of [[0, 'perfect'], [22, 'perfect'], [-22, 'perfect'], [23, 'great'], [-45, 'great'], [46, 'good'], [70, 'good'], [-70, 'good'], [71, null], [-71, null]]) {
    const p = play([n('R', 2), n('Y', 6)]); p.fret('R', 1.5).strum(2 + ms / 1000).to(3); eq(p.s.notes[0].acc, acc, ms + ' ms'); eq(p.st.hits, acc ? 1 : 0);
    if (acc) ok(Math.abs(p.of('hit')[0].offsetMs - ms) < 1e-6);
  }
});
test('window widens for easier difficulties and follows the song rate', () => {
  const at = (opts, ms) => { const p = play([n('R', 2), n('Y', 6)], opts); p.fret('R', 1.5).strum(2 + ms / 1000).to(3); return p.st.hits; };
  eq(at({ difficulty: 'beginner' }, 84), 1); eq(at({ difficulty: 'medium' }, 76), 0); eq(at({ difficulty: 'expert' }, 67), 0);
  eq(at({ rate: 1.25 }, 87), 1); eq(at({ rate: .5 }, 36), 0); eq(at({ rate: .5 }, 34), 1);
  const p = play([n('R', 2)], { rate: 1.25 }); p.fret('R', 1.5).strum(2.025); eq(p.of('hit')[0].acc, 'perfect'); ok(Math.abs(p.of('hit')[0].offsetMs - 20) < 1e-6, 'offset is reported in real ms');
});
test('a note nobody plays is missed once, after its window', () => {
  const p = play([n('R', 2), n('Y', 6)]); p.to(2.065); eq(p.st.misses, 0); p.to(2.08); eq(p.st.misses, 1); eq(p.s.notes[0].state, NS.MISSED); p.to(3); eq(p.st.misses, 1); eq(p.of('miss').length, 1);
});
test('anchoring: lower frets are free on singles, higher ones are not, chords are exact', () => {
  const hit = (note, hand) => { const p = play([n(note, 2), n('G', 6)]); p.fret(hand, 1.5).strum(2).to(3); return p.st.hits === 1; };
  ok(hit('Y', 'GRY')); ok(hit('Y', 'RY')); ok(hit('Y', 'GY')); ok(!hit('Y', 'YB')); ok(!hit('G', 'GR')); ok(!hit('Y', 'GR'));
  ok(hit('RB', 'RB')); ok(!hit('RB', 'GRB')); ok(!hit('RB', 'RBO')); ok(!hit('RB', 'B')); ok(!hit('GRY', 'GY')); ok(hit('open', '')); ok(!hit('open', 'G'));
});
test('strum first, frets up to 50 ms later', () => {
  const run = (d) => { const p = play([n('G', 1), n('R', 2), n('Y', 6)]); p.hit('G', 1).strum(1.99).fret('R', 1.99 + d).to(3); return p; };
  const good = run(.045); clean(good, 2); eq(good.of('hit')[1].acc, 'perfect', 'judged at the strum, not at the fret'); eq(good.st.streak, 2);
  const bad = run(.055); eq(bad.st.overstrums, 1); eq(bad.st.misses, 1);
});
test('a strum in time still counts when its frets land after the window has closed', () => {
  const p = play([n('G', 1), n('R', 2), n('Y', 6)]); p.hit('G', 1).strum(2.06).fret('R', 2.1).to(3); clean(p, 2);
});
test('frets first, strum up to 50 ms after they have moved on', () => {
  const run = (d, next = 'Y') => { const p = play([n('R', 2), n('Y', 6)]); p.fret('R', 1.8).fret(next, 2).strum(2 + d).to(3); return p; };
  clean(run(.045), 1); clean(run(.03, ''), 1); eq(run(.058).st.hits, 0);
  const p = play([n('R', 2), n('Y', 6)]); p.fret('B', 1.9).fret('R', 1.985).fret('Y', 2).strum(2.02).to(3); eq(p.st.hits, 0, 'a finger passing through is not a grip');
});
test('hammer-ons need no strum while the chain is alive', () => {
  const p = play([n('G', 1), n('R', 1.1, { kind: HOPO }), n('Y', 1.2, { kind: HOPO }), n('R', 1.3, { kind: HOPO }), n('G', 1.4, { kind: HOPO }), n('B', 5)]);
  p.fret('G', .9).strum(1).fret('GR', 1.1).fret('GRY', 1.2).fret('GR', 1.3).fret('G', 1.4).to(2); clean(p, 5); eq(p.st.streak, 5); ok(p.of('hit').slice(1).every(e => e.how === 'tap' && e.acc === 'perfect'), 'pull-offs are as good as hammer-ons');
});
test('hammer-ons can always be strummed, and strumming along is never punished', () => {
  const notes = [n('G', 1), n('R', 1.12, { kind: HOPO }), n('Y', 1.24, { kind: HOPO }), n('B', 1.36, { kind: HOPO }), n('G', 5)];
  const all = play(notes); all.hit('G', 1).fret('R', 1.1).strum(1.12).fret('Y', 1.235).strum(1.25).fret('B', 1.36).strum(1.36).to(2); clean(all, 4); eq(all.of('hit').length, 4, 'no double count');
  const late = play(notes); late.hit('G', 1); for (const [f, t] of [['R', 1.12], ['Y', 1.24], ['B', 1.36]]) late.fret(f, t - .03).strum(t + .02); late.to(2); clean(late, 4);
});
test('forgiveness after a hammer-on is good for one strum', () => {
  const p = play([n('G', 1), n('R', 1.2, { kind: HOPO }), n('Y', 3)]); p.hit('G', 1).fret('R', 1.2).strum(1.22).strum(1.27).to(2); eq(p.st.overstrums, 1); eq(p.st.hits, 2);
  const q = play([n('G', 1), n('R', 1.2, { kind: HOPO }), n('Y', 3)]); q.hit('G', 1).fret('R', 1.2).strum(1.31).to(2); eq(q.st.overstrums, 1, 'too late to belong to it');
});
test('the strum after a hammer-on that is meant for the next note hits the next note', () => {
  const p = play([n('G', 1), n('R', 1.2, { kind: HOPO }), n('R', 1.28), n('Y', 3)]); p.hit('G', 1).fret('R', 1.2).strum(1.28).to(2); clean(p, 3);
  const early = play([n('G', 1), n('R', 1.2, { kind: HOPO }), n('Y', 1.29), n('Y', 3)]); early.hit('G', 1).fret('R', 1.2).strum(1.275).fret('Y', 1.285).to(2); clean(early, 3);
});
test('a hammer-on after a miss, or without a streak, has to be strummed', () => {
  const notes = [n('G', 1), n('R', 1.2), n('Y', 1.4, { kind: HOPO }), n('B', 1.6, { kind: HOPO }), n('G', 5)];
  const p = play(notes); p.hit('G', 1).fret('', 1.1).fret('Y', 1.4).to(1.5); eq(p.st.misses, 2); p.fret('B', 1.6).to(2); eq(p.st.misses, 3);
  const q = play(notes); q.hit('G', 1).fret('Y', 1.4).strum(1.4).fret('B', 1.6).to(2); eq(q.st.hits, 3); eq(q.st.misses, 1); eq(q.st.streak, 2, 'one strum restarts the chain');
  const o = play([n('G', 1), n('R', 2, { kind: HOPO }), n('G', 5)]); o.hit('G', 1).strum(1.5).to(1.9).fret('R', 2).to(3); eq(o.st.overstrums, 1); eq(o.st.hits, 1, 'overstrum killed the streak');
});
test('taps never need a strum, not even after a miss', () => {
  const p = play([n('G', 1), n('R', 1.3, { kind: TAP }), n('R', 1.5, { kind: TAP }), n('open', 1.7, { kind: TAP }), n('G', 5)]);
  p.to(1.2).fret('R', 1.3).fret('', 1.4).fret('R', 1.5).fret('', 1.7).to(2); eq(p.st.misses, 1); eq(p.st.hits, 3); eq(p.st.overstrums, 0);
});
test('one fret action sounds one note', () => {
  const p = play([n('G', 1), n('R', 1.1, { kind: TAP }), n('R', 1.16, { kind: TAP }), n('G', 5)]); p.hit('G', 1).fret('R', 1.1).to(2); eq(p.st.hits, 2); eq(p.st.misses, 1);
  const q = play([n('Y', 1), n('Y', 1.2, { kind: TAP }), n('G', 5)]); q.hit('Y', 1).fret('GY', 1.2).to(2); eq(q.st.hits, 1, 'adding an anchor finger is not a tap');
});
test('pre-fretted hammer-ons sound on time, or when the finger leaves', () => {
  const notes = [n('G', 1), n('R', 1.3, { kind: HOPO }), n('G', 5)];
  const p = play(notes); p.hit('G', 1).fret('R', 1.1).to(1.29); eq(p.st.hits, 1); p.to(1.34); clean(p, 2); eq(p.of('hit')[1].acc, 'good', 'early fingers are not perfect timing');
  const q = play(notes); q.hit('G', 1).fret('R', 1.1).fret('Y', 1.28).to(2); eq(q.st.hits, 2);
  const s = play(notes); s.hit('G', 1).fret('R', 1.1).strum(1.301).to(2); clean(s, 2); eq(s.of('hit')[1].acc, 'perfect', 'the strum decides the timing');
  const far = play([n('G', 1), n('R', 2.5, { kind: HOPO }), n('G', 5)]); far.hit('G', 1).fret('R', 1.5).to(3); eq(far.st.hits, 1, 'resting on the next fret for a second is not playing');
});
test('strumming a hammer-on you fretted early: the strum decides the grade', () => {
  const notes = [n('G', 1), n('R', 1.3, { kind: HOPO }), n('G', 5)];
  const p = play(notes); p.hit('G', 1).fret('R', 1.27).strum(1.305).to(2); clean(p, 2); eq(p.s.notes[1].acc, 'perfect'); eq(p.of('regrade').length, 1); eq(p.st.score, 120); eq(p.st.perfects, 2); eq(p.st.greats, 0); eq(p.s.offsets.length, 2);
  const q = play(notes); q.hit('G', 1).fret('R', 1.245).to(1.28); eq(q.st.hits, 1, 'too early to be a tap: it waits'); q.strum(1.302).to(2); clean(q, 2); eq(q.of('hit')[1].acc, 'perfect');
  const r = play(notes); r.hit('G', 1).fret('R', 1.3).strum(1.34).to(2); eq(r.s.notes[1].acc, 'perfect', 'never a downgrade');
});
test('ghost taps are forgiven up to a point', () => {
  const run = (wrong) => { const p = play([n('G', 1), n('R', 1.3, { kind: HOPO }), n('G', 5)]); p.hit('G', 1); let t = 1.235; for (let i = 0; i < wrong; i++) { p.fret('GB', t); p.fret('G', t + .006); t += .012; } p.fret('R', 1.35).to(2); return p; };
  eq(run(2).st.hits, 2); eq(run(2).st.streak, 2); eq(run(5).st.hits, 1);
});
test('overstrums break the streak, cost rock and drop held notes', () => {
  const p = play([n('G', 1), n('R', 2, { dur: 2 }), n('Y', 6)]); p.hit('G', 1).hit('R', 2).to(2.5); eq(p.s.notes[1].state, NS.HOLDING); const rock = p.st.rock;
  p.strum(3).to(3.1); eq(p.st.overstrums, 1); eq(p.st.streak, 0); ok(p.st.rock < rock); eq(p.s.notes[1].state, NS.DROPPED); eq(p.of('sustainEnd')[0].complete, false);
});
test('strumming far away from any note is free', () => {
  const p = play([n('G', 5), n('R', 5.5), n('Y', 12)]); p.strum(1).strum(1.2).strum(3).hit('G', 5).hit('R', 5.5).strum(8).to(9); eq(p.st.overstrums, 0); eq(p.st.noodles, 4); eq(p.st.streak, 2); p.strum(11.2).to(11.4); eq(p.st.overstrums, 1); eq(p.st.streak, 0);
});
test('switch bounce is one strum', () => { const p = play([n('G', 1), n('R', 2)]); p.hit('G', 1).strum(1.008).strum(1.015).to(1.5); clean(p, 1); });
test('two strums for one note: the second is a mistake', () => { const p = play([n('G', 1), n('R', 3)]); p.hit('G', 1).strum(1.06).to(1.5); eq(p.st.overstrums, 1); });
test('front to back: a late player on a fast stream never slips by one', () => {
  for (const [gap, late] of [[.1, .045], [.075, .04], [.06, .03], [.06, -.03], [.09, .06]]) {
    const notes = Array.from({ length: 40 }, (_, i) => n('R', 1 + i * gap)); const p = play([...notes, n('G', 20)]); p.fret('R', .5); let l = 0; notes.forEach((x, i) => { l += (late - l) * .4; p.strum(x.t + l); }); p.to(8); clean(p, 40);
  }
});
test('a dropped note in a fast stream costs that note only', () => {
  for (const gap of [.06, .07, .1]) { const notes = Array.from({ length: 30 }, (_, i) => n('R', 1 + i * gap)); const p = play([...notes, n('G', 20)]); p.fret('R', .5); notes.forEach((x, i) => { if (i !== 12) p.strum(x.t); }); p.to(8); eq(p.st.misses, 1, 'gap ' + gap); eq(p.st.overstrums, 0); eq(p.st.hits, 29); ok(p.of('hit').every(e => e.acc === 'perfect')); }
});
test('alternating stream at 16 notes a second', () => {
  const notes = Array.from({ length: 32 }, (_, i) => n(i % 2 ? 'Y' : 'R', 1 + i / 16)); const p = play([...notes, n('G', 20)]); notes.forEach((x, i) => p.fret(i % 2 ? 'Y' : 'R', x.t - .02).strum(x.t + (i % 3 - 1) * .012)); p.to(5); clean(p, 32);
});
test('a wrong-fret strum for this note does not steal the next one', () => {
  const p = play([n('G', 1), n('R', 2), n('Y', 2.065), n('G', 5)]); p.hit('G', 1).fret('Y', 1.9).strum(2.0).strum(2.07).to(3); eq(p.s.notes[1].state, NS.MISSED); eq(p.s.notes[2].state, NS.HIT); eq(p.s.notes[2].acc, 'perfect');
});
test('open strums, and leaving them', () => { const p = play([n('G', 1), n('open', 1.3), n('R', 1.6), n('open', 2, { dur: 1 }), n('G', 5)]); p.hit('G', 1).hit('', 1.3).hit('R', 1.6).hit('', 2).to(4); clean(p, 4); eq(p.s.notes[3].state, NS.HIT); });

test('sustains: full hold, early release tolerance, drop', () => {
  const run = (rel) => { const p = play([n('R', 1, { dur: 2 }), n('G', 9)]); p.hit('R', 1).fret('', rel).to(5); return p.s.notes[0]; };
  eq(run(3.2).state, NS.HIT); eq(run(2.9).state, NS.HIT, 'letting go 100 ms early is fine'); const d = run(2.5); eq(d.state, NS.DROPPED); ok(Math.abs(d.heldTo - 2.5) < .01);
});
test('sustains: re-fretting within 120 ms keeps them alive and pays the gap', () => {
  const run = (gap) => { const p = play([n('R', 1, { dur: 3 }), n('G', 9)]); p.hit('R', 1).fret('', 2).fret('R', 2 + gap).to(6); return p; };
  const good = run(.1), full = play([n('R', 1, { dur: 3 }), n('G', 9)]); full.hit('R', 1).to(6); eq(good.s.notes[0].state, NS.HIT); eq(good.st.score, full.st.score); eq(run(.14).s.notes[0].state, NS.DROPPED);
});
test('sustains: other fingers may move, the held one may not', () => {
  const p = play([n('R', 1, { dur: 2 }), n('G', 9)]); p.hit('R', 1).fret('RB', 1.5).fret('GR', 2).to(5); eq(p.s.notes[0].state, NS.HIT);
});
test('extended sustains keep ringing under other notes', () => {
  const p = play([n('G', 1, { dur: 3 }), n('Y', 1.5), n('RB', 2), n('O', 2.5, { dur: .5 }), n('R', 9)]); p.hit('G', 1).hit('GY', 1.5).hit('GRB', 2).hit('GO', 2.5).to(6); clean(p, 4); eq(p.s.notes[0].state, NS.HIT); eq(p.of('sustainEnd').filter(e => e.complete).length, 2);
  const q = play([n('O', 1, { dur: 3 }), n('G', 1.5), n('R', 2), n('R', 9)]); q.hit('O', 1).hit('GO', 1.5).hit('RO', 2).to(6); clean(q, 3); eq(q.s.notes[0].state, NS.HIT, 'even a high one, which would normally cover the lower frets');
});
test('disjoint chords: one strum, separate tails', () => {
  const p = play([n('G', 1, { dur: 2 }), n('Y', 1, { dur: .5 }), n('R', 9)]); eq(p.st.total, 2); p.hit('GY', 1).fret('G', 1.6).to(5); clean(p, 1); eq(p.of('hit')[0].lanes, 5); ok(p.s.notes.slice(0, 2).every(x => x.state === NS.HIT)); eq(p.st.streak, 1);
  const q = play([n('G', 1, { dur: 2 }), n('Y', 1, { dur: .5 }), n('R', 9)]); q.fret('G', .9).strum(1).to(3); eq(q.st.hits, 0); ok(q.s.notes.slice(0, 2).every(x => x.state === NS.MISSED), 'the whole shape is needed');
});
test('impossible sustains are shortened when the session is built', () => {
  const p = play([n('G', 1, { dur: 3 }), n('G', 2), n('R', 3, { dur: 2 }), n('open', 4), n('Y', 5, { dur: 2 }), n('B', 6, { kind: ROLL, dur: 1 })]); const e = p.s.notes.map(x => x.holdEnd); ok(e[0] < 2 && e[0] > 1.8); ok(e[2] < 4); ok(e[4] < 6);
});
test('messy charts: unsorted, duplicated, garbage lanes', () => {
  const p = play(chartOf([n('Y', 2), n('G', 1), n('Y', 2), { t: NaN, dur: 0, lanes: 1, kind: 0 }, { t: 3, dur: -1, lanes: 1 | 64, kind: 9 }])); eq(p.s.notes.length, 3); eq(p.s.notes[2].lanes, 1); eq(p.s.notes[2].dur, 0); eq(p.s.notes[2].kind, 0);
});

test('rolls: every strum pays, less each time, and none is a mistake', () => {
  const p = play([n('G', 1), n('R', 2, { kind: ROLL, dur: 1 }), n('Y', 3.4), n('G', 9)]); p.hit('G', 1).fret('R', 1.9); for (let t = 1.86; t < 3.1; t += .08) p.strum(t); p.hit('Y', 3.4).to(5);
  eq(p.st.overstrums, 0); eq(p.st.misses, 0); eq(p.st.hits, 3); eq(p.st.streak, 3, 'a roll is one note'); const pts = p.of('rollTick').map(e => e.points); ok(pts.length >= 11); ok(pts[0] > pts.at(-1) && pts.every((x, i) => !i || x <= pts[i - 1])); eq(p.of('sustainEnd').at(-1).strums, pts.length);
});
test('rolls: wrong frets earn nothing and cost nothing, ignoring one is a miss', () => {
  const p = play([n('G', 1), n('R', 2, { kind: ROLL, dur: 1 }), n('G', 9)]); p.hit('G', 1).hit('R', 2).fret('Y', 2.2).strum(2.3).strum(2.4).to(2.9); eq(p.of('rollTick').length, 1); eq(p.st.overstrums, 0);
  const q = play([n('G', 1), n('R', 2, { kind: ROLL, dur: 1 }), n('G', 9)]); q.hit('G', 1).to(2.9); eq(q.st.misses, 0); q.to(3.2); eq(q.st.misses, 1);
  const late = play([n('G', 1), n('R', 2, { kind: ROLL, dur: 1 }), n('G', 9)]); late.hit('G', 1).fret('R', 2.4).strum(2.5).to(4); eq(late.st.hits, 2); eq(late.of('hit')[1].acc, 'good');
});
test('rolls: rolling into the next note hits it', () => { const p = play([n('R', 1, { kind: ROLL, dur: 1 }), n('R', 2.05), n('G', 9)]); p.fret('R', .9); for (let i = 0; i < 12; i++) p.strum(1 + i * .0955); p.to(3); eq(p.st.overstrums, 0); eq(p.st.misses, 0); eq(p.st.hits, 2); });

test('auto-strum assist: frets are enough, strums are harmless', () => {
  const p = play([n('G', 1), n('R', 1.5), n('R', 2), n('YB', 2.5), n('open', 3), n('R', 4, { kind: ROLL, dur: 1 }), n('G', 9)], { assist: { autoStrum: true } }); p.fret('G', .8).fret('R', 1.45).strum(1.7).fret('YB', 2.4).fret('', 2.8).fret('R', 3.9).to(6); eq(p.st.hits, 6); eq(p.st.misses, 0); eq(p.st.overstrums, 0); ok(p.st.rollStrums > 4); ok(p.st.modMult < 1);
});
test('late inputs: an event that reaches us after a newer frame is still judged at its own time', () => {
  const p = play([n('R', 2), n('G', 9)]); p.fret('R', 1.5); p.s.update(2.075); p.strum(2.069); eq(p.st.hits, 1);
});
test('nav and pause events are ignored, masks are optional', () => { const p = play([n('R', 2)]); p.send('nav', 1, { dir: 'up' }); p.send('pause', 1); p.s.input({ type: 'fret', lane: 1, down: true }, 1.9); p.strum(2); eq(p.st.hits, 1); });

test('a strum that waits for its frets is forgiven when a power plays the note meanwhile', () => {
  const at = (power) => { const p = play([n('G', 2), n('G', 2.6)], { loadout: ['overload'] }); p.fret('R', 1).strum(1.97); if (power) p.send('power', 1.98, { slot: 0 }); p.to(2.1); return p.st.overstrums; };
  assert.equal(at(false), 1); assert.equal(at(true), 0);
});
test('a sustain let go a hair early is drawn and paid to its end', () => {
  const p = play([n('G', 2, { dur: 1 })]); p.hit('G', 2).to(2.9); p.fret('', 2.95).to(3.2); const h = p.s.notes[0];
  assert.equal(h.heldTo, h.holdEnd); assert.equal(p.of('sustainEnd')[0].complete, true);
  const q = play([n('G', 2, { dur: 1 })]); q.hit('G', 2); q.fret('', 2.5).to(3.2); assert.ok(Math.abs(q.s.notes[0].heldTo - 2.5) < 1e-9);
});
