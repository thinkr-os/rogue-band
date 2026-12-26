// The app shell without a window: real rules, modes, dungeon and trainer around a silent clock and a paper stage. Asks whether the modules really meet in src/app.js.
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { install } from './ui-dom.mjs';
const real = { setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout, setInterval: globalThis.setInterval, clearInterval: globalThis.clearInterval, performance: globalThis.performance, setImmediate: globalThis.setImmediate };
install(); Object.assign(globalThis, { setTimeout: real.setTimeout, clearTimeout: real.clearTimeout, setInterval: real.setInterval, clearInterval: real.clearInterval }); Object.defineProperty(globalThis, 'performance', { value: real.performance, configurable: true, writable: true });
let frameFns = []; globalThis.requestAnimationFrame = (f) => { frameFns.push(f); return frameFns.length; };
const { App } = await import('../src/app.js'), game = await import('../src/game/index.js'), modes = await import('../src/modes/index.js'), { Run, wire } = await import('../src/dungeon/index.js');
const { Emitter } = await import('../src/core/events.js'), { SaveStore, memoryStorage } = await import('../src/modes/storage.js'), { fakeChart } = await import('./lib/fakeChart.js'), { settings } = await import('../src/core/settings.js');

/** A clock that only moves when told to, with the audio engine's transport. */
class Clock extends Emitter {
  t = 0; rate = 1; calls = []; bands = { bass: 0, mid: 0, high: 0, rms: 0 }; range = null; state = 'idle';
  async init() { } async load(b, o) { this.calls.push(['load', o.analysis]); return { analysis: o.analysis === false ? null : { channels: [], sampleRate: 44100 } }; }
  setChart(c) { this.calls.push(['setChart', c]); } play({ at, leadIn, rate }) { this.t = at - leadIn; this.rate = rate; this.state = 'playing'; } stop() { this.rate = 1; this.state = 'idle'; } pause() { this.state = 'paused'; } resume() { this.state = 'playing'; }
  loop(a, b) { this.range = a == null ? null : [a, b]; } seek(t) { this.t = t; this.calls.push(['seek', t]); } setRate(r) { this.rate = r; } get songTime() { return this.t; } songTimeAt() { return this.t; }
  sfx() { } crowd() { } starFx() { } whammy() { } setGuitarMuted() { } setAcoustics() { } menuMusic() { }
  step(d) { this.t += d; if (this.range && this.t >= this.range[1]) { this.t -= this.range[1] - this.range[0]; this.emit('loop', 1); } }
}
class Lib extends Emitter {
  constructor(n = 24) { super(); this.log = []; this.charts = new Map(); this.songs = Array.from({ length: n }, (_, i) => ({ id: 's' + i, title: 'Song ' + i, artist: 'A' + i % 5, duration: 64, kind: 'file', analyzed: true, available: true, bpm: 120, rating: 3 })); }
  get(id) { return this.songs.find(s => s.id === id) || null; } async getAudio() { return new ArrayBuffer(8); } async getChart(id) { if (!this.charts.has(id)) this.charts.set(id, { ...fakeChart({ seed: +id.slice(1) + 1 }), songId: id }); return this.charts.get(id); } async putChart() { } async updateMeta() { } suspend() { this.log.push('suspend'); } resume() { this.log.push('resume'); }
}
class Trainer extends Emitter { attached = []; attach(s, o) { this.attached.push(o); return { detach() { } }; } save() { } stop() { this.stopped = (this.stopped || 0) + 1; } tick() { this.ticks = (this.ticks || 0) + 1; } async start(plan) { if (plan.fail) throw new Error('Nothing to play.'); this.clock = new Clock(); this.clock.state = 'playing'; return { clock: this.clock, chart: fakeChart({ seed: 3 }), difficulty: 'medium' }; } }
function setup() {
  const mem = memoryStorage(), open = (key) => new SaveStore({ key, local: mem, backup: null }), library = new Lib(), audio = new Clock(), input = Object.assign(new Emitter(), { devices: [], start() { }, setMode(m) { this.mode = m; } }), profile = modes.createProfile({ store: open('p') });
  const heist = new Run({ profile, library, open }), trainer = new Trainer(), app = new App({ library, input, audio, profile, trainer, ear: new Emitter(), modes, game, heist, career: new modes.Career({ profile, library }), practice: new modes.Practice({ profile, library }), analyzeSong: async () => fakeChart() });
  wire(app, heist, { auto: true }); app.audioLocked = false; app.setState('menu'); const toasts = []; app.on('toast', t => toasts.push(t)); return { app, library, audio, input, profile, heist, trainer, toasts };
}
const run = (app, seconds, step = 1 / 60) => { for (let i = 0; i < seconds / step && app.state === 'playing'; i++) { app.clock.step ? app.clock.step(step * (app.clock.rate || 1)) : app.audio.step(step); app.tick(step, 0); } };

/** Walks the map until there is a song to play. */
function toJob(heist) { for (let i = 0; i < 60; i++) { const v = heist.view(); if (v.phase === 'plan') heist.choosePlan(0); else if (v.phase === 'map') heist.choose(v.map.nodes.find(n => n.state === 'open').id); else if (v.phase === 'offer') return heist.request(0); else if (v.phase === 'reward') heist.take(v.reward.picks[0].id); else if (v.phase === 'shop') heist.leave(); else if (v.phase === 'event') heist.decide((v.event.choices.find(c => c.can) || v.event.choices[0]).index); else if (v.phase === 'rest') heist.rest(v.rest.options.find(o => o.can !== false).id); else heist.next(); } return null; }

test('a normal song: tuning and perks arrive, the trainer listens, jobs on the disk rest', async () => {
  const { app, audio, library, trainer, input } = setup(); await app.play({ songId: 's1', difficulty: 'medium', tuning: { multCap: 2 } });
  assert.equal(app.state, 'playing'); assert.equal(app.sessions[0].tuning.multCap, 2); assert.ok(modes.logOf(app.sessions[0]), 'modes.attach ran'); assert.deepEqual(trainer.attached.map(a => a.songId), ['s1']);
  assert.ok(audio.calls.some(([k]) => k === 'setChart')); assert.deepEqual(audio.calls[0], ['load', false], 'a known song is not taken apart again'); assert.equal(library.log.at(-1), 'suspend'); assert.equal(input.mode, 'play'); assert.ok(app.sessions[0].lookahead > .5);
  app.quit(); assert.equal(library.log.at(-1), 'resume'); assert.equal(input.mode, 'menu');
});
test('medium on five frets: the setting reaches the song, the chart everybody reads and the records; the stored chart stays as it was', async () => {
  const { app, profile, library } = setup(), top = (l) => 32 - Math.clz32(l.reduce((m, n) => m | n.lanes, 0)); settings.v.frets = 5;
  try { await app.play({ songId: 's1', difficulty: 'medium' }); const s = app.sessions[0]; assert.equal(top(s.notes), 5); assert.equal(app.chart, s.chart); assert.equal(top(library.charts.get('s1').tracks.guitar.medium), 4); let done = null; app.on('results', r => { done = r; }); const bot = new game.Rival({ session: s, skill: 1, seed: 2 }); for (let i = 0; i < 60 * 80 && app.state === 'playing'; i++) { app.audio.step(1 / 60); bot.update(app.audio.t); app.tick(1 / 60, 0); } for (let i = 0; i < 40 && !done; i++) await new Promise(r => real.setTimeout(r, 100)); assert.ok(done); assert.deepEqual(Object.keys(profile.v.scores.s1), ['medium|solo|guitar|5']); settings.v.frets = 0; assert.equal(profile.best('s1', 'medium'), null); assert.equal(profile.v.songs.s1.plays, 1); } finally { settings.v.frets = 0; }
  await app.play({ songId: 's2', difficulty: 'hard', frets: 4 }); assert.equal(top(app.sessions[0].notes), 4); app.quit();
});
test('easier or harder in the middle of a song: same spot, same score, booked as the easiest one played, and the next go starts where it ended', async () => {
  const { app, profile, audio } = setup(), old = settings.v.lastDifficulty; let done = null; app.on('results', r => { done = r; });
  try {
    await app.play({ songId: 's3', difficulty: 'hard' }); const s = app.sessions[0], bot = new game.Rival({ session: s, skill: 1, seed: 2 }), go = (sec) => { for (let i = 0; i < 60 * sec && app.state === 'playing'; i++) { app.audio.step(1 / 60); bot.update(app.audio.t); app.tick(1 / 60, 0); } };
    go(24); app.pause(); const at = audio.t, score = s.state.score, streak = s.state.streak; assert.ok(score > 0); assert.deepEqual(app.levels().map(l => [l.player, l.difficulty, l.options.length]), [[0, 'hard', 5]]);
    assert.equal(app.setDifficulty('easy'), 'easy'); assert.deepEqual([audio.t, s.state.score, s.state.streak, app.state, app.sessions[0] === s], [at, score, streak, 'paused', true]); assert.equal(app.levels()[0].countsAs, 'hard', 'nothing played on easy yet'); audio.t -= 1.5; app.resume(); go(80);
    for (let i = 0; i < 40 && !done; i++) await new Promise(r => real.setTimeout(r, 100)); assert.ok(done); const r = done.results[0]; assert.equal(r.misses, 0); assert.deepEqual(r.difficulties, ['hard', 'easy']); assert.equal(profile.v.history[0].difficulty, 'easy'); assert.deepEqual(Object.keys(profile.v.scores.s3 || {}), [], 'half a song on hard is no easy record');
    assert.equal(done.request.difficulty, 'easy'); assert.ok(done.rewards.next.filter(x => x.action?.type === 'replay').every(x => x.action.request === done.request)); assert.equal(settings.v.lastDifficulty, 'easy');
  } finally { settings.set('lastDifficulty', old); }
  await app.play({ songId: 's1', difficulty: 'medium', mode: 'battle', rival: { id: 'dex', skill: .5 } }); run(app, 12); app.setDifficulty('expert'); assert.deepEqual(app.sessions.map(x => x.difficulty), ['expert', 'expert'], 'the rival comes along'); run(app, 5); assert.deepEqual(app.levels().map(l => l.player), [0]); app.quit(); assert.deepEqual(app.levels(), []);
  await app.play({ songId: 's1', difficulty: 'medium', mode: 'band', players: [{ part: 'guitar', difficulty: 'medium', input: 0, name: 'Ana' }, { part: 'bass', difficulty: 'hard', input: 1, name: 'Bo' }], fill: 'robots' }); run(app, 12); const L = app.levels(); assert.deepEqual(L.map(l => [l.name, l.part, l.difficulty]), [['Ana', 'guitar', 'medium'], ['Bo', 'bass', 'hard']]);
  const b = app.battle, was = b.state.score; app.setDifficulty('beginner', 1); assert.equal(b.state.score, was); assert.deepEqual(b.seats.filter(x => !x.ai).map(x => x.difficulty), ['medium', 'beginner']); assert.equal(app.request.players[1].difficulty, 'beginner'); assert.equal(app.request.difficulty, 'medium'); assert.ok(Math.abs(b.seats[1].scale * b.seats[1].session.par.total - b.unit) < 1e-6); run(app, 6); app.quit();
});
test('modifiers that change the speed change the song too, and Time Heist returns to that speed', async () => {
  const id = game.MODIFIER_LIST.map(m => m.id ?? m).find(k => (game.MODIFIERS[k].rules?.rate || 1) !== 1); assert.ok(id); const { app, audio } = setup(); await app.play({ songId: 's2', difficulty: 'easy', modifiers: [id] }); const want = app.sessions[0].rate; assert.notEqual(want, 1); assert.equal(audio.rate, want);
  run(app, 5); app.sessions[0].emit('timeWarp', { rate: want * .6, dur: 2, realDur: 3 }); assert.ok(Math.abs(audio.rate - want * .6) < 1e-9); run(app, 6); assert.equal(audio.rate, want);
});
test('practice: a pass ends when the loop comes round, notes come back, and the speed follows', async () => {
  const { app, audio } = setup(); await app.play({ songId: 's3', difficulty: 'easy', mode: 'practice', practice: { start: 8, end: 14, rate: .5, loop: true } }); assert.equal(audio.rate, .5); assert.equal(app.sessions[0].rate, .5);
  const passes = []; app.on('practice', p => passes.push(p.pass)); run(app, 40); assert.ok(passes.length >= 2, `passes ${passes.length}`); assert.ok(passes.every(p => p.hits + p.misses > 0), 'every pass has notes to judge'); app.setPractice({ rate: .8 }); assert.equal(audio.rate, .8); assert.equal(app.sessions[0].rate, .8);
});
test('a Hero fight has its Hero, and a knock-out ends the song', async () => {
  const { app } = setup(), h = Object.values(modes.HEROES)[0], { rivalFor } = await import('../src/modes/career/heroes.js'); await app.play({ songId: 's4', difficulty: 'medium', mode: 'battle', rival: rivalFor(h.id, .98, 'medium') }); assert.equal(app.battle.boss?.id, h.id); assert.equal(modes.logOf(app.sessions[1]), null, 'the machine is nobody the modes should study');
  let done = null; app.on('results', r => { done = r; }); run(app, 70); for (let i = 0; i < 40 && !done; i++) await new Promise(r => real.setTimeout(r, 100)); assert.ok(done, 'results came'); assert.equal(done.winner.winner, 1);
});
test('a Heist job runs as a dungeon and hands its result to the run', async () => {
  const { app, heist, trainer } = setup(); heist.start({ difficulty: 'medium', length: 'quick', seed: 'app' }); let req = null;
  req = toJob(heist);
  assert.ok(req?.raid, 'an offer with a dungeon'); await app.play(req); const s = app.sessions[0]; assert.ok(s.raid, 'the raid is on the session, where the highway looks for it'); assert.equal(s.noFail, true); assert.equal(s.lootOff, true); assert.equal(trainer.attached.at(-1).mode, 'heist');
  let done = null; app.on('results', r => { done = r; }); run(app, 90); for (let i = 0; i < 40 && !done; i++) await new Promise(r => real.setTimeout(r, 100)); assert.ok(done, 'the song ended'); assert.notEqual(heist.run?.phase, 'playing', 'the run knows'); assert.notEqual(heist.run?.phase, 'offer');
});
test('walking out of a Heist job costs something, and says so', async () => {
  const { app, heist, toasts } = setup(); heist.start({ difficulty: 'easy', length: 'quick', seed: 'walk' }); const req = toJob(heist);
  assert.ok(req); await app.play(req); run(app, 6); app.quit(); assert.notEqual(heist.run?.phase, 'playing'); assert.ok(toasts.some(t => /walked out|never here/i.test(t.text)), JSON.stringify(toasts));
});
test('training: the riff player is the clock, the chart may outgrow its length, the summary ends it, and leaving puts everything back', async () => {
  const { app, audio, trainer } = setup(); await app.train({ kind: 'set', minutes: 5 }); assert.equal(app.state, 'playing'); assert.equal(app.clock, trainer.clock); assert.equal(app.request.mode, 'training'); run(app, 90); assert.equal(app.state, 'playing', 'no end of song here'); assert.ok(trainer.ticks > 100);
  let done = null; app.on('results', r => { done = r; }); trainer.emit('summary', { kind: 'set', items: [] }); assert.equal(app.state, 'results'); assert.equal(done.training.kind, 'set'); app.quit(); assert.equal(app.clock, audio); assert.ok(trainer.stopped);
  await assert.rejects(app.train({ fail: true }), /Nothing to play/); assert.equal(app.state, 'menu'); assert.equal(app.clock, audio);
});
test('two people on one guitar track each: a coop fail ends it once', async () => {
  const { app } = setup(); await app.play({ songId: 's5', difficulty: 'hard', mode: 'coop', players: [{ difficulty: 'hard' }, { difficulty: 'hard' }] }); const got = []; app.on('results', r => got.push(r)); run(app, 70); for (let i = 0; i < 40 && !got.length; i++) await new Promise(r => real.setTimeout(r, 100)); assert.equal(got.length, 1); assert.equal(got[0].failed, true);
});
test('a band evening through the app: necks for the people who hold one, microphones by player, somebody walks in, records are kept', async () => {
  const { app, library, trainer } = setup(), { song } = await import('./band-lib.mjs'), chart = { ...song(), songId: 's6' }; library.charts.set('s6', chart); const P = (part, k, input) => ({ part, track: part, input, difficulty: 'medium', name: 'P' + k, noFail: false }); await app.boot();
  await app.play({ songId: 's6', difficulty: 'medium', mode: 'band', track: 'drums', fill: 'robots', players: [P('drums', 0, -1), P('vocals', 1, -1), P('guitar', 2, 0)] }); assert.equal(app.state, 'playing'); assert.equal(app.sessions, app.battle.sessions); assert.equal(app.battle.seats.length, 4); assert.equal(trainer.attached.length, 1, 'only the guitarist is studied');
  run(app, 5); const got = [], band = app.battle; for (const [i, s] of app.sessions.entries()) { const f = s.input?.bind(s); s.input = (e, t) => { got.push(i + e.type); f?.(e, t); }; } app.input.emit('input', { type: 'strum', player: 0, dir: 1, time: 0 }); app.input.emit('input', { type: 'hit', player: 0, lane: 1, velocity: .8, limb: 'L', conf: 1, time: 0 }); assert.deepEqual(got.filter(x => x[0] !== '3'), ['2strum', '0hit'], 'the hired bass player plays by itself');
  const heard = []; band.frame = (f, t) => heard.push([f.player, t]); band.shout = (p) => heard.push(['shout', p]); app.ear.emit('frame', { player: 1, t: 0, midi: 60 }); app.ear.emit('shout', { player: 1, t: 0 }); assert.equal(heard[0][0], 1); assert.deepEqual(heard[1], ['shout', 1]); assert.ok(Number.isFinite(heard[0][1]));
  const n = trainer.attached.length, seat = band.join({ part: 'bass', difficulty: 'easy', name: 'Late', input: 1 }); assert.ok(seat >= 0); assert.equal(trainer.attached.length, n + 1, 'whoever walks in is listened to');
  let done = null; app.on('results', r => { done = r; }); band.lose(6); for (let i = 0; i < 40 && !done; i++) await new Promise(r => real.setTimeout(r, 100)); assert.equal(done.failed, true); assert.ok(done.winner.players); assert.ok(done.news);
});
test('karaoke: a voice alone gets its own session, its own records, and leaves the guitar\'s alone', async () => {
  const { app, library, profile } = setup(), { song } = await import('./band-lib.mjs'), { robotFor } = await import('../src/game/index.js'); library.charts.set('s7', { ...song(), songId: 's7' });
  await app.play({ songId: 's7', difficulty: 'medium', mode: 'karaoke', track: 'vocals', players: [{ part: 'vocals', track: 'vocals', difficulty: 'medium', name: 'You', voice: 'any', key: 0, noFail: true }] }); const s = app.sessions[0]; assert.ok(s.singer); const bot = robotFor(s, { skill: .97, seed: 3 }); let done = null; app.on('results', r => { done = r; });
  for (let i = 0; i < 60 * 300 && app.state === 'playing'; i++) { app.audio.step(1 / 60); bot.update(app.audio.t); app.tick(1 / 60, 0); } for (let i = 0; i < 40 && !done; i++) await new Promise(r => real.setTimeout(r, 100)); assert.ok(done.results[0].percent > 60, String(done.results[0].percent)); assert.ok(done.news.players[0].length, 'something new was booked');
  assert.equal(profile.v.songs.s7.bestPercent, 0, 'not a guitar score'); const { loadSave } = await import('../src/modes/save.js'), back = loadSave(JSON.parse(JSON.stringify(profile.v))); assert.deepEqual(back.save.band, JSON.parse(JSON.stringify(profile.v.band)), 'the save keeps the book'); assert.equal(back.repairs, 0);
});
test('the disk reads what the modes ask for first', async () => {
  const { app, library, heist } = setup(), seen = []; for (const s of library.songs) s.analyzed = false; library.songs[0].available = false; heist.wishlist = () => ['s7']; app.analyse = async (id) => { seen.push(id); library.get(id).analyzed = true; if (seen.length === 2) app.analyzeInBackground(false); return {}; }; app.analyzeInBackground(true); await new Promise(r => real.setTimeout(r, 700)); assert.equal(seen[0], 's7'); assert.notEqual(seen[1], 's0', 'a locked song is left alone');
});
test('main.js hands the app everything it asks for', () => { const m = fs.readFileSync(new URL('../src/main.js', import.meta.url), 'utf8'); for (const w of ['new Run(', 'createTrainer(', 'wire(app, heist, { auto: true })', 'modes,']) assert.ok(m.includes(w), w); assert.ok(settings.v.noteSpeed); });

// ---------- Heists made of clips
/** Decodes anything into 64 seconds of a tone that says which second it is. */
class FakeOffline { constructor() { } async decodeAudioData() { const sr = 44100, d = new Float32Array(64 * sr); for (let i = 0; i < d.length; i++) d[i] = (Math.floor(i / sr) + 1) / 100; return { sampleRate: sr, numberOfChannels: 1, length: d.length, getChannelData: () => d }; } }
const atStop = (heist, type, who) => { for (let k = 0; k < 60; k++) { let v = heist.start({ difficulty: 'medium', seed: 'clip' + k, who }); for (let i = 0; i < 30 && v.phase === 'map'; i++) { const n = v.map.nodes.find(x => x.state === 'open' && x.type === type); if (n) return heist.choose(n.id); break; } heist.abandon(); heist.close(); } throw new Error('no ' + type); };
test('a riff job: the app plays only a piece, asks for a score, and the run books it without touching the song\'s own records', async () => {
  globalThis.OfflineAudioContext = FakeOffline; const { app, profile, library, audio, trainer } = setup(), heist = app.heist = new modes.Heist({ profile, library }), loads = []; const load = audio.load; audio.load = (b, o) => { loads.push(b.byteLength); return load.call(audio, b, o); };
  atStop(heist, 'gig', 'stitch'); const req = heist.request(0); let done = null; app.on('results', r => { done = r; }); await app.play(req); assert.equal(app.state, 'playing'); const c = app.chart; assert.ok(c.clip && c.duration > 30 && c.duration < 60, c.duration); assert.equal(loads[0], 44 + Math.ceil(c.duration * 44100) * 8, 'the sound is as long as the chart');
  assert.equal(app.meta.clip, true); assert.equal(app.meta.title, library.get(req.songId).title); const G = app.request.goal; assert.ok(G.points > 0 && G.curve.length >= c.duration * 2 - 2); assert.equal(trainer.attached.at(-1).songId, req.songId); assert.ok(app.sessions[0].notes.length > 20);
  // changing the difficulty changes what is asked, from here on
  run(app, 12); const harder = app.setDifficulty('expert'); assert.equal(harder, 'expert'); assert.notEqual(app.request.goal.points, G.points); assert.equal(app.request.goal.curve[10], G.curve[10]);
  const bot = new game.Rival({ session: app.sessions[0], skill: 1, seed: 3 }); for (let i = 0; i < 60 * 70 && app.state === 'playing'; i++) { audio.step(1 / 60); bot.update(audio.t); app.tick(1 / 60, 0); } for (let i = 0; i < 40 && !done; i++) await new Promise(r => real.setTimeout(r, 100));
  assert.ok(done); const V = done.rewards.mode; assert.ok(V.lines.length); assert.equal(V.score, done.results[0].score); assert.equal(V.goal, app.request.goal.points); assert.equal(profile.v.songs[req.songId], undefined, 'a clip is not the song'); assert.equal(heist.view().songs, 1); app.quit();
});
test('a set of three: one chart, one sound, three titles; a guard fights over a clip, a boss over the whole song', async () => {
  globalThis.OfflineAudioContext = FakeOffline; const { app, profile, library } = setup(), heist = app.heist = new modes.Heist({ profile, library }); heist.start({ difficulty: 'easy', seed: 'three' }); const run_ = profile.v.heist.run, first = run_.map.nodes.find(n => n.row === 0), jump = (type) => { const n = run_.map.nodes.find(x => x.type === type) || Object.assign(run_.map.nodes.find(x => x.row === 2), { type }); run_.at = first.id; run_.phase = 'map'; run_.node = null; first.next = [n.id]; return heist.choose(n.id); };
  jump('medley'); let req = heist.request(0); assert.equal(req.clips.length, 3); await app.play(req); const S = app.chart.sections, titles = req.clips.map(c => library.get(c.songId).title); for (const t of titles) assert.ok(S.some(s => s.name === t), t); assert.equal(app.meta.title, titles.join(' / ')); assert.ok(app.chart.duration > 80); assert.ok(app.request.goal.points > 0); app.quit();
  const guard = jump('elite'); assert.ok(guard.offer.boss.guard); req = heist.request(0); await app.play(req); assert.equal(app.sessions.length, 2); assert.ok(app.battle); assert.ok(app.chart.clip); app.quit();
  jump('boss'); req = heist.request(0); await app.play(req); assert.equal(app.chart.clip, undefined); assert.equal(app.chart.duration, library.charts.get(req.songId).duration); assert.ok(app.battle); app.quit();
});
