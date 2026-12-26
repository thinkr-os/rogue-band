// The machinery of a raid, piece by piece: hook runner, api, statuses, doors, vaults, drops, doors, deals, odd songs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { setup, drive, playRaid, song, referee, KIND, NS, DIFFICULTIES } from './raid-lib.mjs';
import { chartOf, n, mask } from './game-lib.mjs';
import { HookRunner, HOOKS, MOD_HOOKS, TUNE, DEALS, buildDungeon, raidRules, sizing, HERO_FOES } from '../src/dungeon/raid/index.js';
import { tidy, HANDS } from '../src/dungeon/raid/surgery.js';

const near = (a, b, e = .051) => assert.ok(Math.abs(a - b) <= e, `${a} is not ${b}`);
/** A plain line of quarter notes, one long room after another, and nobody in it unless asked for. */
const line = (sec = 40, bpm = 120) => { const out = []; for (let t = 2; t < sec; t += 60 / bpm) out.push(n('GRYB'[out.length % 4], t)); return chartOf(out, { bpm }); };
const arena = (o = {}) => { const g = setup(o.chart || line(), { difficulty: 'hard', skill: 1, choose: 'none', ...o, foes: o.foes || ['guard'], dungeon: null }); return g; };
const empty = (o = {}) => { const g = arena(o); for (const r of g.dungeon.rooms) r.foes = []; return g; };
const E = (hooks, x = {}) => ({ id: 'x', name: 'X', text: '', hooks, ...x });

test('hooks run in the documented order, modifiers chain, memory is private', () => {
  const log = [], h = new HookRunner({ clock: { t: 0, beat: 0 }, strict: true }); h.api = {}; for (const [id, order] of [['relic', 40], ['foe', -20], ['class', 0], ['rune', 10], ['late relic', 40]]) h.add(E({ hit(api, c, self) { self.n = (self.n || 0) + 1; log.push(id + self.n); }, modDamage: (api, c) => id === 'class' ? c.n * 2 : id === 'relic' ? c.n + 1 : undefined }, { id, order }));
  h.run('hit', {}); assert.deepEqual(log, ['foe1', 'class1', 'rune1', 'relic1', 'late relic1']); assert.equal(h.mod('modDamage', 10, {}), 21); assert.ok(HOOKS.length >= 29 && MOD_HOOKS.includes('modCombo'));
});
test('a build that triggers itself forever does not hang the song', () => {
  const g = arena({ strict: true, effects: [E({ hit(api) { api.damage('all', 1, { source: 'a' }); api.emit('reaction', { id: 'loop' }); }, reaction(api) { api.emit('reaction', { id: 'loop' }); api.heal(1); }, heal(api) { api.heal(1); }, modDamage(api, c) { if (c.source === 'a') api.damage(c.foe, 1, { source: 'a' }); } })] }); const a = performance.now(); drive(g); assert.ok(performance.now() - a < 6000); assert.ok(g.res.damageDealt > 0);
});
test('an effect that throws is reported and does not stop the music', (t) => { t.mock.method(console, 'error', () => {}); const g = drive(arena({ strict: false, effects: [E({ hit() { throw new Error('ouch'); } })] })); assert.ok(g.raid.hooks.errors.length >= 1); assert.ok(g.res.cleared); });

test('damage: base, lanes, accuracy, combo, Villainy', () => {
  const g = arena({ foes: ['guard'], effects: [E({ foeSpawn(api, c) { c.foe.hp = c.foe.max = 1e6; } })] }); const seen = []; g.raid.on('foeHurt', e => { if (e.source === 'note') seen.push(e); }); drive(g, { until: 12 }); assert.ok(seen.length > 8); near(seen[0].n, 15); assert.ok(seen[0].crit); const mult = 1 + (g.session.state.combo - 1) * TUNE.combo; assert.ok(mult > 1); near(seen.at(-1).n / 15, mult, .4);
});
test('api: damage, splash, status, heal, guard, prices, swag, alarm, charge, combo', () => {
  let api; const g = arena({ foes: ['guard', 'stagehand', 'click'], run: { cover: 50, swag: 10 }, effects: [E({ raidStart(a) { api = a; } })] }); drive(g, { until: 6 }); const { raid } = g, s = raid.state, [a, b] = api.foes; assert.equal(api.foes.length, 3); assert.equal(api.target, a);
  let hp = a.hp; assert.equal(api.damage(a, 20, { source: 'zap', element: 'volt' }), 20); near(a.hp, hp - 20); hp = b.hp; api.splash(7); near(b.hp, hp - 7); assert.equal(api.damage(999, 5), 0);
  assert.equal(api.status(b, 'burn', 5), 5); assert.equal(api.status(b, 'burn', -2), 3); assert.equal(b.status.burn, 3);
  assert.equal(api.heal(10), 10); assert.equal(s.cover, 60); assert.equal(api.heal(1000), 40); assert.equal(s.cover, 100); api.heal(-30); assert.equal(s.cover, 70); api.hurt(500, 'greed'); assert.equal(s.cover, 1); assert.ok(!raid.busted);
  api.guard(500); assert.equal(s.guard, 50); assert.equal(raid.wound(4, a), 0); assert.equal(s.guard, 46); api.swag(5.5); assert.equal(s.swag, 15); api.swag(-99); assert.equal(s.swag, 0); api.alarm(2); assert.ok(s.alarm >= 2 && s.alarm < 2.6); const st = g.session.state.streak; api.combo(10); assert.equal(g.session.state.streak, st + 10); assert.ok(g.session.state.combo >= 2);
  api.charge(1); assert.equal(s.amp, null); const order = []; api.after(2, () => order.push('two')); api.after(1, () => order.push('one')); const t0 = api.beat; drive(g, { until: g.T + 1.2 }); assert.deepEqual(order, ['one', 'two']); assert.ok(api.beat > t0); assert.ok(api.rand() < 1); drive(g); const p = g.res.damageTaken.filter(x => x.price); assert.equal(p.length, 2); assert.equal(p[1].by, 'greed');
});
test('api: tune comes and goes, autoplay plays the frets it was given, rewrite keeps its distance', () => {
  let api; const g = empty({ bot: false, effects: [E({ raidStart(a) { api = a; } })] }); drive(g, { until: 3 }); const win = g.session.win; const undo = api.tune({ window: 1.5 }, api.beat + 4); near(g.session.win, win * 1.5, .001); drive(g, { until: 6 }); near(g.session.win, win, .001); undo(); near(g.session.win, win, .001);
  api.autoplay(mask('G'), api.beat + 12); drive(g, { until: 13 }); const l = g.session.notes.filter(x => x.t > 6.2 && x.t < 11.5); assert.ok(l.filter(x => x.mask === 1).every(x => x.state === NS.HIT)); assert.ok(l.filter(x => x.mask !== 1).every(x => x.state === NS.MISSED));
  const before = g.session.notes.filter(x => x.t > 13 && x.t < 14.2); api.rewrite(0, 1e4, (notes, r) => { assert.ok(notes.every(x => x.t >= api.t + TUNE.near - .01)); assert.ok(r() < 1); return notes.map(x => ({ ...x, lanes: 16 })); }); drive(g, { until: 13.1 }); for (const x of before) assert.ok(g.session.notes.includes(x)); assert.ok(g.session.notes.filter(x => x.t > 14.7 && x.t < 15.9).every(x => x.mask === 16), 'to the end of the room, the next one is not laid out yet');
});
test('burn, rot and frost do what their sentences say', () => {
  let api; const g = arena({ bot: false, foes: ['stack'], run: { cover: 1e4, coverMax: 1e4 }, effects: [E({ raidStart(a) { api = a; } })] }); drive(g, { until: 4.1 }); const f = api.target, hp = f.hp; api.status(f, 'burn', 10); drive(g, { until: 4.7 }); near(f.hp, hp - 40, .5); assert.equal(f.status.burn, 8);
  api.status(f, 'burn', -99); api.status(f, 'rot', 10); near(g.raid.bite(f, 10) / g.raid.bite({ status: {} }, 10), .7, .001); drive(g, { until: 9 }); assert.ok(f.status.rot >= 12); api.status(f, 'rot', 100); assert.equal(f.status.rot, 30); near(g.raid.bite(f, 10) / g.raid.bite({ status: {} }, 10), .4, .001);
  api.status(f, 'frost', 10); assert.ok(f.status.frozen); assert.ok(!g.raid.acts.some(a => a.foe === f)); assert.equal(f.status.frost, 0); drive(g, { until: 14 }); assert.ok(!f.status.frozen); api.status(f, 'frost', 12); assert.ok(!f.status.frozen, 'an elite needs five more the second time'); api.status(f, 'frost', 3); assert.ok(f.status.frozen);
});
test('a parry hurts the foe who threw the claw, a missed claw hurts you, and pride costs extra', () => {
  const good = drive(arena({ foes: ['guard'] })), par = good.events.filter(e => e.type === 'threatParried'); assert.ok(par.length > 5); assert.ok(good.events.some(e => e.type === 'foeHurt' && e.source === 'riposte')); assert.equal(good.res.coverLeft, 100);
  const bad = drive(arena({ foes: ['guard'], bot: false, run: { cover: 14 } })); assert.ok(bad.res.busted); assert.ok(bad.res.damageTaken.every(d => d.amount > 0 && d.by && d.t > 0)); assert.equal(bad.res.killer.id, 'guard'); assert.equal(bad.raid.state.cover, 0);
  const r = good.raid; r.pride = 1; const a = r.bite({ status: {} }, 10); r.pride = 4; near(r.bite({ status: {} }, 10) / a, 3, .01);
});
test('a foe that dies before its attack begins takes the claws with it, an attack that has begun is played out', () => {
  let api; const g = arena({ bot: false, foes: ['guard'], run: { cover: 1e4, coverMax: 1e4 }, effects: [E({ raidStart(a) { api = a; } })] }); drive(g, { until: 3 }); while (!g.raid.acts.length) drive(g, { until: g.T + .1 }); const act = g.raid.acts[0], claws = () => g.session.notes.filter(x => x.tag?.act === act && x.state === NS.PENDING).length; assert.ok(claws() > 0 && !act.started); api.damage(act.foe, 1e9); assert.equal(claws(), 0);
  while (!g.raid.acts.some(a => a.started && a.left > 1)) drive(g, { until: g.T + .05 }); const b = g.raid.acts.find(a => a.started && a.left > 1), left = b.left, landed = g.events.filter(e => e.type === 'threatLanded').length; api.damage(b.foe, 1e9); assert.equal(b.left, left); drive(g, { until: g.T + 4 }); assert.ok(g.events.filter(e => e.type === 'threatLanded').length >= landed + left);
});

test('doors: play the gem you want, play none and the worst one opens, and neither is a mistake', () => {
  const c = song('doors', { bpm: 116, duration: 150 }); let chosen = 0, silent = 0, mids = 0; for (let s = 1; s <= 6; s++) for (const choose of [(x) => x.options.length - 1, 'none']) {
    const g = playRaid(c, { seed: s, skill: 1, choose, difficulty: s % 2 ? 'medium' : 'hard', run: { cover: 1000, coverMax: 1000 } }), doors = g.events.filter(e => e.type === 'doorChosen'); assert.equal(g.session.state.misses, 0); assert.equal(g.session.state.overstrums, 0); assert.equal(g.res.ghost.accuracy, 100);
    for (const e of doors) { const i = g.events.indexOf(e), enter = g.events.slice(i).find(x => x.type === 'roomEnter'); assert.equal(enter.room, e.room, 'the room behind the door is the one on the sign'); assert.ok(enter.t - e.t > 1.2, 'there is time to see what comes'); if (e.chosen) chosen++; else silent++; if (!e.chosen) { const shown = [...g.events.slice(0, i)].reverse().find(x => x.type === 'doors'); assert.equal(e.danger, Math.max(...g.dungeon.rooms.flatMap(r => r.doors || []).filter(d => shown.doors.some(k => k.sign === d.sign)).map(d => d.to.danger))); } if (e.lane === 1) mids++; }
    for (const x of g.session.notes.filter(x => x.gem && !x.passed && x.tag.door !== undefined)) assert.equal(x.state, NS.HIT);
  } assert.ok(chosen > 25 && silent > 25, `${chosen} ${silent}`);
});
test('doors: a hand on the wrong fret, a stray strum near them and auto-strum', () => {
  const c = song('doors', { bpm: 116, duration: 60 }); for (let s = 1; s < 9; s++) { const g = setup(c, { seed: s, bot: false, assist: { autoStrum: s % 2 === 0 }, run: { cover: 1e5, coverMax: 1e5 } }); drive(g, { until: 5 }); const door = g.raid.choices.open.find(x => x.kind === 'door'); if (!door) continue; const lane = 2, k0 = g.session.state.overstrums; drive(g, { until: door.t - .05 }); g.session.input({ type: 'fret', lane, down: true, mask: 1 << lane, player: 0, time: 0 }, door.t - .03); if (s % 2) g.session.input({ type: 'strum', dir: 1, player: 0, time: 0 }, door.t + .01); drive(g, { until: door.t + .5 }); assert.ok(door.over); assert.equal(g.session.state.overstrums, k0); if (s % 2) assert.ok(door.picked >= 0, 'the nearest door takes a sloppy strum'); }
});
test('no power decides for you, and a door does not swallow the notes behind it', () => {
  const c = song('doors', { bpm: 116, duration: 90 }), g = setup(c, { seed: 3, skill: 1, choose: 'none', run: { cover: 1000, coverMax: 1000 }, effects: [E({ bar(api) { api.autoplay(31, api.beat + 4); } })] }); drive(g); assert.ok(g.events.filter(e => e.type === 'doorChosen').every(e => !e.chosen)); assert.equal(g.session.state.misses, 0);
});

test('a vault opens for the marked notes and jams for good if too many go by', () => {
  const c = song('vault', { bpm: 110, duration: 160 }); let open = 0, jammed = 0; for (let s = 1; s <= 8; s++) { const a = playRaid(c, { seed: s, skill: 1, choose: 'none', run: { cover: 1000, coverMax: 1000 } }), b = drive(setup(c, { seed: s, bot: false, run: { cover: 1e5, coverMax: 1e5 } })); const v = a.events.filter(e => e.type === 'vaultOpen'); open += v.length; assert.ok(v.every(e => e.perfect && e.hit === e.total)); assert.equal(a.events.filter(e => e.type === 'vaultLost').length, 0); jammed += b.events.filter(e => e.type === 'vaultLost').length; assert.equal(b.events.filter(e => e.type === 'vaultOpen').length, 0); } assert.ok(open >= 4 && jammed >= 3, `${open} ${jammed}`);
});
test('drops hang on the notes right ahead: hit them and it is yours, miss one and it is gone', () => {
  let api; const fx = E({ raidStart(a) { api = a; } }), item = { kind: 'part', id: 'thing', name: 'A Thing', text: '', icon: 'x', rarity: 'rare', item: { id: 'thing' } }; const a = empty({ effects: [fx] }); drive(a, { until: 4 }); api.drop(item); const run = a.session.notes.filter(x => x.tag?.drop); assert.equal(run.length, 5); assert.ok(run[0].t > 5.2); assert.equal(a.raid.state.drops.length, 1); drive(a); assert.equal(a.res.drops[0].id, 'thing'); assert.deepEqual(a.raid.state.drops, []);
  const b = empty({ effects: [fx], bot: false }); drive(b, { until: 4 }); api.drop(item); drive(b); assert.equal(b.res.drops.length, 0); assert.ok(b.events.some(e => e.type === 'drop' && !e.grabbed)); assert.ok(b.session.notes.every(x => x.state !== NS.PENDING || x.tag?.drop !== 1));
});
test('every deal can be signed, says what it gives and takes, and is only offered once', () => {
  assert.ok(DEALS.length >= 8); for (const d of DEALS) { assert.ok(d.gift && d.price && d.name, d.id); const g = drive(setup(song('deal', { duration: 60 }), { seed: 2, skill: .9, effects: [E({ roomEnter(api, c, self) { if (c.i === 1) api.raid.sign(d.id); } })] })); assert.deepEqual(g.res.deals, [d.id]); assert.equal(g.raid.hooks.errors.length, 0); assert.ok(g.res.coverMax > 0); }
});
test('the amp waits for the button', () => {
  let fired = 0; const build = { runes: ['ember', null, null, null, null], amp: { id: 'boom', name: 'Boom' }, gauge: { name: 'Rage', value: 1, max: 5 }, effects: [E({ hit(api) { api.charge(.1); }, ampFire(api) { fired++; api.damage('all', 50); } })] }, g = empty({ run: { build }, bot: false }); assert.equal(g.raid.state.gauge.name, 'Rage'); assert.equal(g.raid.build.runes[0], 'ember'); drive(g, { until: 3 }); g.raid.charge(.95); assert.ok(!g.raid.state.amp.ready); g.raid.charge(.2); assert.ok(g.raid.state.amp.ready); assert.equal(g.raid.state.amp.charge, 1); g.session.input({ type: 'power', player: 0, time: 0 }, 3.1); assert.equal(fired, 1); assert.equal(g.raid.state.amp.charge, 0);
});
test('walking out is neither winning nor losing', () => { const g = arena(); drive(g, { until: 15 }); g.session.finish(); const r = g.raid.finish(); assert.ok(r.walked && !r.cleared && !r.busted); });
test('a Hero who is still standing means the job is not done', () => { const c = song('hero', { duration: 100 }), a = playRaid(c, { node: 'boss', hero: 'max', act: 3, heat: 20, skill: .8, difficulty: 'easy', run: { cover: 1e4, coverMax: 1e4 } }), b = playRaid(c, { node: 'boss', hero: 'wade', act: 1, skill: 1, run: { cover: 1e4, coverMax: 1e4 }, effects: [E({ hit(api) { api.damage('all', 80); } })] }); assert.equal(a.res.boss.id, 'max'); assert.equal(a.res.cleared, a.res.boss.down); assert.ok(b.res.cleared && b.res.boss.down); });

test('songs that hardly are any', () => {
  const beats = Array.from({ length: 40 }, (_, i) => i * .5), bare = (notes, x = {}) => ({ version: 1, songId: 'bare', duration: 12, tempo: { bpm: 120, beats, beatsPerBar: 4, firstDownbeat: 0 }, tracks: { guitar: Object.fromEntries(DIFFICULTIES.map(d => [d, notes])) }, ...x });
  for (const [name, c] of Object.entries({ silence: bare([]), 'one note': bare([n('G', 3)]), 'three notes': bare([n('G', 3), n('R', 5), n('Y', 9)]), 'one roll': bare([n('G', 3, { kind: KIND.ROLL, dur: 4 })]), 'no beats': bare([n('G', 3), n('R', 5)], { tempo: { bpm: 90, beats: [], beatsPerBar: 4, firstDownbeat: 0 } }), 'open strums': bare(Array.from({ length: 14 }, (_, i) => n('open', 1 + i * .5))) })) for (const difficulty of ['easy', 'expert']) for (const node of ['gig', 'boss']) {
    const g = drive(referee(setup(c, { difficulty, node, hero: 'skip', skill: 1 }))); assert.ok(!g.res.busted, name); assert.equal(g.res.damageTaken.length, 0, name); assert.equal(g.ref.clumsy.length + g.ref.late.length, 0, name); assert.equal(g.dungeon.total, g.dungeon.rooms.length); JSON.stringify(g.res);
  }
});
test('dungeons: rooms tile the song on bar lines, every kind turns up, signs tell the truth, nothing breaks JSON', () => {
  const kinds = new Set(), notes = new Set(); for (let s = 1; s <= 60; s++) {
    const bpm = 70 + (s * 37) % 100, c = song(`d${s % 12}`, { bpm: 70 + (s % 12) * 9, duration: 90 + (s % 5) * 45, sections: 1 + s % 11 }), node = ['gig', 'elite', 'boss'][s % 3], d = buildDungeon({ chart: c, difficulty: DIFFICULTIES[s % 5], seed: s, act: 1 + s % 3, heat: s % 21, node, hero: node === 'boss' ? HERO_FOES[s % 7].id : null }); assert.deepEqual(JSON.parse(JSON.stringify(d)), d); assert.deepEqual(buildDungeon({ chart: c, difficulty: DIFFICULTIES[s % 5], seed: s, act: 1 + s % 3, heat: s % 21, node, hero: node === 'boss' ? HERO_FOES[s % 7].id : null }), d);
    d.rooms.forEach((r, i) => { kinds.add(r.type); assert.equal(r.i, i); if (i) assert.equal(r.beat, d.rooms[i - 1].endBeat); const len = r.endBeat - r.beat; assert.ok(len <= 32 && (len >= 8 || d.total < 3), `${len} beats`); assert.equal((r.beat - d.rooms[0].beat) % 4, 0); for (const x of r.doors || []) { notes.add(x.to.notes); assert.equal(x.to.i, i + 1); assert.ok(x.t < r.end - 1.5 && x.t > r.t + 1); if (x.sign.type !== 'unknown') { assert.equal(x.sign.type, x.to.type); assert.equal(x.sign.danger, x.to.danger); assert.equal(x.sign.reward, x.to.reward); } } if (r.doors) { assert.ok(r.doors.length >= 2 && r.doors.length <= 3); assert.equal(new Set(r.doors.map(x => x.lane)).size, r.doors.length); assert.ok(r.doors.some(x => x.to.id === d.rooms[i + 1].id)); } });
    if (d.total >= 6) { assert.equal(d.rooms[0].type, 'corridor'); if (node === 'gig') { assert.equal(d.rooms.at(-1).type, 'getaway'); assert.ok(d.rooms.every(r => !r.boss && !r.duel && r.type !== 'showdown'), 'nobody owns an ordinary riff'); } else { assert.equal(d.rooms.at(-1).type, 'showdown'); assert.ok(d.rooms[1].boss, 'whoever owns the song is there from the second room'); assert.ok(d.rooms.slice(1).every(r => r.duel), 'and stays'); } }
  } for (const k of ['corridor', 'ambush', 'vault', 'trap', 'breather', 'showdown', 'getaway', 'shrine']) assert.ok(kinds.has(k), k); for (const k of ['same', 'denser', 'sparser', 'bass']) assert.ok(notes.has(k), k);
});
test('rules: Heat only ever makes it harder, par sizes foes to the person', () => { for (let h = 1; h <= 20; h++) { const a = raidRules(h - 1, 2), b = raidRules(h, 2); for (const k of ['hp', 'dmg', 'traits', 'eliteTraits', 'traps', 'ambushes']) assert.ok(b[k] >= a[k], `${k} at ${h}`); } assert.deepEqual(sizing(null), { hp: 1, dmg: 1 }); let last = sizing(.7); for (const p of [.8, .9, .95, .98, .99]) { const x = sizing(p); assert.ok(x.dmg > last.dmg && x.hp >= last.hp); last = x; } near(sizing(.95).dmg, 1, .001); });
test('what the dungeon writes is legal: gaps, frets, hammer-ons', () => {
  const h = HANDS.medium, l = tidy([{ t: 1, dur: 0, lanes: 1, kind: 0 }, { t: 1.1, dur: 0, lanes: 2, kind: 0, fresh: true }, { t: 1.5, dur: 0, lanes: 16, kind: 0, fresh: true }, { t: 1.9, dur: 0, lanes: 8, kind: KIND.HOPO, moved: true }], h); assert.equal(l.length, 3); assert.equal(l[1].lanes, 8); assert.equal(l[2].kind, KIND.STRUM, 'a hammer-on needs another fret before it'); assert.equal(tidy([{ t: 2, dur: 0, lanes: 1, kind: 0, fresh: true }], h, { t: 1.9, dur: 0, lanes: 2 }).length, 0);
});
test('what the HUD reads every frame is not made anew every frame, and a shield says what breaks it', () => {
  const g = setup(song('still', { bpm: 118, duration: 120 }), { node: 'elite', hero: 'lollipop', seed: 2, act: 2, run: { cover: 5000, coverMax: 5000 } }); let same = 0, told = 0; drive(g, { each: () => { const s = g.raid.state, c = s.choice, d = s.room.duel; g.raid.present(g.session.time ?? g.raid.t); if (c && s.choice) { assert.equal(s.choice, c); same++; } if (d && s.room.duel) assert.equal(s.room.duel, d); for (const f of g.raid.foes) if (f.shield > 0) { assert.match(f.shieldText, /break/); told++; } } }); assert.ok(same > 20 && told > 20, `${same} ${told}`);
});
