// The new Heist inside the real App (src/app.js), wired exactly as docs/ROGUELIKE.md tells the integrator to do it. No browser: sound and picture are stand-ins, the rules are not.
import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.document ??= { hidden: false, addEventListener() { }, body: { classList: { toggle() { } } } }; globalThis.addEventListener ??= () => { }; globalThis.removeEventListener ??= () => { }; globalThis.requestAnimationFrame ??= () => 0;
globalThis.OfflineAudioContext ??= class { async decodeAudioData() { const quiet = new Float32Array(44100 * 90); return { sampleRate: 44100, numberOfChannels: 1, duration: 90, getChannelData: () => quiet }; } };   // the sound of a clip is cut from silence
const { App } = await import('../src/app.js'), game = await import('../src/game/index.js'), modes = await import('../src/modes/index.js'), { Emitter } = await import('../src/core/events.js');
const { Run, wire, Raid, helpRaidBot } = await import('../src/dungeon/index.js'), { invent, libraryOf } = await import('../src/dungeon/sim/charts.js');

const charts = Array.from({ length: 10 }, (_, i) => invent(`wire${i}`, { bpm: 90 + i * 8, seconds: 75 }));
const memory = () => { const m = { key: 'x', rev: 0, failed: false, read: () => ({ data: null, rev: 0, at: 0, damaged: false }), peekRev: () => 0, write() { m.rev++; return true; }, readBackup: async () => null, stash() { }, readStash: async () => null, clear() { }, pending: Promise.resolve(false) }; return m; };
class Sound extends Emitter { songTime = 0; rate = 1; bands = null; async init() { } async load() { return { analysis: {} }; } play({ at, leadIn }) { this.songTime = at - leadIn; } stop() { } pause() { } resume() { } setRate() { } sfx() { } crowd() { } menuMusic() { } starFx() { } setGuitarMuted() { } }
function boot() {
  const lib = libraryOf(charts), library = Object.assign(new Emitter(), { songs: lib.songs, getChart: lib.getChart, getAudio: async () => new ArrayBuffer(8), putChart: async () => { }, updateMeta: async () => { }, meta: (id) => lib.songs.find(s => s.id === id) });
  const audio = new Sound(), profile = new modes.Profile({ store: memory() }), heist = new Run({ profile, library, open: memory, tab: 'wire' }), app = new App({ library, input: new Emitter(), audio, profile, game, heist, career: null, practice: null, analyzeSong: async () => { throw new Error('nothing to analyse'); } }), toasts = [];
  wire(app, heist, { auto: true }); app.on('toast', t => toasts.push(t.text)); app.state = 'menu'; return { app, heist, audio, profile, toasts };
}
/** Walks to the next song that is on offer. */
function toOffer(h) { for (let i = 0; i < 40; i++) { const v = h.view(), P = { plan: () => h.choosePlan(0), map: () => { const open = v.map.nodes.filter(n => n.state === 'open'); h.choose((open.find(n => n.type === 'gig') || open[0]).id); }, reward: () => h.take(v.reward.picks[0].id), shop: () => h.leave(), rest: () => h.rest('case'), event: () => h.decide(v.event.choices.find(c => c.can).index), result: () => h.next() }[v.phase]; if (v.phase === 'offer') return v; assert.ok(P, v.phase); P(); } throw new Error('no song in sight'); }
/** Plays until `until(app)`, a frame at a time, the way the display would drive it. */
function play({ app, audio }, { skill = null, until }) { const s = app.sessions[0], bot = skill === null ? null : helpRaidBot(new game.Rival({ session: s, seed: 4, skill }), app.raid, { choose: 'sensible' }); for (let k = 0; k < 60 * 200 && !until(app); k++) { audio.songTime += 1 / 60; bot?.update(audio.songTime); app.tick(1 / 60, 0); } }

test('a song of a Heist in the real app is a raid, and its end goes back into the run', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] }); const g = boot(); g.heist.start({ seed: 'wire', difficulty: 'medium' }); toOffer(g.heist); const rq = g.heist.request(0); await g.app.play(rq);
  assert.equal(g.app.state, 'playing', g.toasts.join()); assert.ok(g.app.raid instanceof Raid); assert.equal(g.app.sessions[0].raid, g.app.raid, 'where the HUD and the highway look'); assert.equal(g.app.sessions[0].noFail, true); assert.equal(g.heist.view().phase, 'playing');
  g.heist.run.cover = 100; const seen = new Set(); g.app.raid.on('*', (e, type) => seen.add(type || e.type)); play(g, { skill: 1, until: a => a.audio.songTime > a.chart.duration + .5 }); assert.ok(seen.has('foeSpawn') && seen.has('threatParried') && seen.has('roomClear')); t.mock.timers.tick(3000);
  assert.equal(g.app.state, 'results'); assert.equal(g.app.lastResults.failed, false); assert.equal(g.heist.view().phase, 'reward'); assert.ok(g.app.lastResults.rewards.mode.lines.length); assert.equal(g.app.request.raid, rq.raid);
});
test('busted: the app ends the song by itself and the run is over', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] }); const g = boot(); g.heist.start({ seed: 'bust', difficulty: 'medium' }); toOffer(g.heist); g.heist.run.cover = 3; await g.app.play(g.heist.request(0)); let last = null; g.app.raid.on('lastChance', e => { last = e.t; });
  play(g, { until: a => a.raid.busted }); assert.ok(g.app.raid.busted); assert.ok(last !== null && g.app.raid.t - last >= 8 - .1); t.mock.timers.tick(2500); assert.equal(g.app.state, 'results'); assert.equal(g.app.lastResults.failed, true); assert.equal(g.heist.view().phase, 'over');
});
test('leaving is walking out, starting again is no way back, and other songs never see a raid', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] }); const g = boot(); g.heist.start({ seed: 'walk', difficulty: 'medium' }); toOffer(g.heist); let before = g.heist.run.cover; await g.app.play(g.heist.request(0)); play(g, { skill: 1, until: a => a.audio.songTime > 8 }); g.app.quit();
  assert.equal(g.app.state, 'menu'); assert.notEqual(g.heist.view().phase, 'playing'); assert.ok(g.heist.run.cover < before); assert.equal(g.toasts.length, 1);
  await g.app.play({ songId: charts[0].songId, difficulty: 'medium' }); assert.equal(g.app.state, 'playing'); assert.equal(g.app.sessions[0].raid, undefined); play(g, { skill: .9, until: a => a.audio.songTime > 5 }); g.app.quit(); assert.equal(g.toasts.length, 1);
  toOffer(g.heist); before = g.heist.run.cover; await g.app.play(g.heist.request(0)); play(g, { skill: 1, until: a => a.audio.songTime > 6 }); await g.app.restart(); assert.notEqual(g.app.state, 'playing'); assert.notEqual(g.heist.view()?.phase, 'playing'); assert.ok(g.heist.run.cover < before);
});
