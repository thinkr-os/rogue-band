// Films the real game for the download page. Robots play the game's own demo songs through the real judging code; no microphone, no camera, no song file.
//   node tools/build.mjs && node tools/site/capture.mjs <title|stage|hero|back|guitar|sing|drums|band|heist> [--out=test/out/site] [--at=20] [--film=6] [--size=1280x720] [--venue=foundry] [--hours=…] [--shot=lead|singer|drums]
// Writes <scene>.png at song time `at`, then, with --film, <scene>/00001.jpg…, sixty exact pictures for every second (tools/site/steps.js), for tools/site/encode.sh.
import fs from 'node:fs'; import path from 'node:path'; import { launch, fileUrl } from '../shot.mjs'; import { demos, drumsFromHits } from '../../test/drums-chart.lib.mjs';
const scene = process.argv[2], o = Object.fromEntries(process.argv.slice(3).map(a => { const [k, v] = a.replace(/^--/, '').split('='); return [k, v ?? true]; }));
const out = o.out || 'test/out/site', at = +(o.at ?? 20), film = +(o.film || 0), size = (o.size || '1280x720').split('x').map(Number); fs.mkdirSync(out, { recursive: true });

/** Words for the singing shot, written for this game. "-" joins syllables. Sung over Neon Alibi (104 beats a minute, A minor). */
const LINES = [
  ['Neon on the wa-ter', [.5, .5, .5, .5, 1, 2], [57, 60, 62, 64, 62, 60]], ['no-bo-dy saw my face', [.5, .5, .5, .5, 1, 2], [57, 60, 64, 67, 65, 64]],
  ['I was home by mid-night', [.5, .5, .5, .5, 1, 2], [60, 62, 64, 65, 67, 64]], ['ask an-y-one in this place', [.5, .5, .5, .5, .5, .5, 2], [64, 62, 60, 62, 64, 62, 57]],
  ['Sirens for some-bo-dy else', [1, .5, .5, .5, .5, 2], [64, 67, 69, 67, 64, 67]], ['not for me, not to-night', [.5, .5, 1, .5, .5, 2], [69, 67, 64, 62, 64, 60]],
];
function withVoice(chart) {
  const beats = chart.tempo.beats, time = (b) => { const i = Math.min(beats.length - 2, Math.floor(b)); return beats[i] + (beats[i + 1] - beats[i]) * (b - i); }, notes = [], phrases = [];
  for (let bar = 4, k = 0; bar * 4 + 8 < beats.length - 4; bar += 2, k++) { const [text, len, tune] = LINES[k % LINES.length], first = notes.length; let b = bar * 4 + (chart.tempo.firstDownbeat || 0); const S = text.split(' ').flatMap(w => w.split('-').map((s, i) => ({ text: s, join: i > 0 })));
    S.forEach((s, i) => { const L = len[i % len.length], t = time(b), end = time(b + L * .9); notes.push({ t: +t.toFixed(3), dur: +(end - t).toFixed(3), midi: tune[i % tune.length], text: s.text, kind: 'sung', join: s.join }); b += L; });
    phrases.push({ t: notes[first].t, end: +(notes.at(-1).t + notes.at(-1).dur).toFixed(3), first, last: notes.length - 1, star: k % 3 === 1 }); }
  return { ...chart, vocals: { voices: [{ name: 'Lead', notes, phrases }], lyrics: 'tags', lang: 'en', range: [57, 69] } };
}
const seat = (part, x = {}) => ({ part, track: part, kind: 'keys', device: 'keyboard', input: 0, difficulty: 'hard', name: '', noFail: false, ...x });
const SCENES = {
  guitar: { song: 'demo-devil-takes-the-wheel', players: [seat('guitar')], solo: true, venue: 'foundry' },
  drums: { song: 'demo-all-hail-the-worst-of-us', players: [seat('drums')], venue: 'cathedral' },
  sing: { song: 'demo-neon-alibi', players: [seat('vocals', { difficulty: 'medium' })], venue: 'coast', singer: true },
  hero: { song: 'demo-all-hail-the-worst-of-us', players: [seat('guitar', { difficulty: 'medium' })], solo: true, venue: 'foundry', bare: true, cuts: true }, // the band alone: no neck, no signs
  back: { song: 'demo-devil-takes-the-wheel', players: [seat('guitar')], solo: true, venue: 'foundry', bare: true }, // what stands behind the neck visitors play on: the same bars of the same song
  band: { song: 'demo-all-hail-the-worst-of-us', players: [seat('guitar', { name: 'Vane', difficulty: 'medium' }), seat('drums', { name: 'Boiler', difficulty: 'medium' }), seat('vocals', { name: 'Vesper', difficulty: 'medium' })], venue: 'foundry' },
};
const S = SCENES[scene], songs = demos(); let chart = null; if (S) { const d = songs.find(s => s.chart.songId === S.song) || songs.find(s => s.chart.songId?.includes(S.song)); if (!d) throw new Error('songs: ' + songs.map(s => s.chart.songId)); const made = drumsFromHits(d.chart, d.hits); chart = withVoice(made?.tracks?.drums ? made : { ...d.chart, tracks: { ...d.chart.tracks, drums: made } }); }
const { browser, page, logs } = await launch({ size, args: ['--mute-audio', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] }), wait = (ms) => new Promise(r => setTimeout(r, ms)), t0 = Date.now(), say = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1) + 's', scene, ...a);
const stop = setTimeout(() => { console.log('TIMEOUT', logs.slice(-6).join('\n').slice(0, 1200)); browser.close().finally(() => process.exit(2)); }, 570e3);
const until = async (f, ms = 45000) => { for (let n = 0; n < ms / 200; n++) { const v = await page.evaluate(f).catch(() => null); if (v) return v; await wait(200); } throw new Error('waited in vain for ' + f); };
try {
  await page.addInitScript(() => { navigator.getGamepads = () => []; }); await page.addInitScript({ path: 'tools/site/steps.js' }); await page.goto(fileUrl('index.html?debug&band'));
  if (scene !== 'title') await page.mouse.click(5, 5); await until(() => window.app && app.state === 'menu' && app.highway && app.library.songs.length); if (film) await page.evaluate(() => { for (const [k, v] of [['quality', 'ultra'], ['renderScale', 1], ['targetFps', 60]]) app.settings.set(k, v); }); say('menu');
  if (S) {
    await page.evaluate(async ([c, S, o]) => {
      app.analyzeInBackground(false); app.settings.set('separateInBackground', false); if (o.hours) app.settings.set('timeOfDay', +o.hours); const g = app.library.getChart.bind(app.library); app.library.getChart = async (x) => x === c.songId ? c : g(x);
      const R = new Map(); window.TICK = () => { if (app.state !== 'playing') return; app.sessions.forEach((s) => { if (!R.has(s)) R.set(s, s.singer ? new app.game.RobotSinger({ session: s, skill: .97, personality: 'steady', seed: 3 }) : s.drums ? new app.game.RobotDrummer({ session: s, skill: .985, personality: 'steady', seed: 2 }) : new app.game.Rival({ session: s, skill: .985, personality: 'steady', seed: 1 })); R.get(s).update(s.now); }); }; window.bots = setInterval(() => { if (!window.HELD) TICK(); }, 4);
      window.SAID = []; app.on('loading', e => SAID.push(e.phase)); app.on('state', e => SAID.push('state ' + e)); app.on('toast', e => SAID.push('toast ' + e.text)); if (S.players.some(p => p.part === 'vocals')) await app.ear.open({ player: S.players.findIndex(p => p.part === 'vocals') }).catch(e => SAID.push('ear ' + e.message));
      app.play(S.solo ? { songId: c.songId, difficulty: S.players[0].difficulty, venue: o.venue || S.venue, players: [{ difficulty: S.players[0].difficulty }] } : { songId: c.songId, difficulty: S.players[0].difficulty, mode: 'band', fill: 'original', venue: o.venue || S.venue, players: S.players });
    }, [chart, S, o]);
    const begun = () => until(() => { if (app.state === 'paused') app.resume(); return app.state === 'playing' && app.clock.songTime > .2 && app.clock.songTime < 9; }); await begun(); say('playing');
    if (film) { await page.evaluate(() => STEPS.listen(app.audio)); await until(`app.clock.songTime > ${at + film + 4}`, 90000); say('heard'); await page.evaluate(() => { app.restart(); }); await begun(); }
    if (S.cuts) await page.evaluate((shot) => { const V = app.venue, of = (id, x) => ({ ...V.shots.find(s => s.id === id), id: 'film_' + id, kind: 'film_' + id, sections: null, weight: 1, hold: 9, ...x }), a = [of('lead_orbit', { frame: [.4, .02], fov: 42 }), of('singer_close', { frame: [.4, .06], fov: 36 }), of('drums_kit', { frame: [.42, .16], fov: 36 })].filter((x, i) => !shot || ['lead', 'singer', 'drums'][i] === shot); let k = -1; window.CUT = () => { k++; V.shots = [a[k % a.length]]; const d = V.director; d.setMode('menu'); d.mode = 'play'; }; CUT(); }, o.shot || ''); // each on the right of the picture: the title of the page stands on the left
    if (S.bare && !S.cuts) await page.evaluate(() => { app.sessions[0].villainy.deploy = () => { }; }); // its green light would come and go without the visitor having done anything
    if (S.singer) await page.evaluate(() => { const V = app.venue, a = V.shots.find(s => s.subject === 'singer' && s.kind === 'close'), at = a.position; V.shots = [{ ...a, id: 'film_1', frame: [-.3, -.16], fov: 36, hold: 60 }, { ...a, id: 'film_2', kind: 'medium', position: (u) => { const p = at(u); return [p[0] + 2, p[1] - .45, p[2] + 1.6]; }, frame: [.3, -.2], fov: 38, hold: 60 }]; }); // eyes on the singer, below the words
    await until(`app.clock.songTime > ${at}`, 90000);
  } else if (scene === 'heist') { // the roguelite: a run is started and the first job played, with its foes at the end of the neck
    await page.evaluate((seed) => { const h = app.heist; if (!h.view()) h.start({ difficulty: 'medium', length: 'quick', seed }); for (let i = 0; i < 60; i++) { const v = h.view(); if (v.phase === 'offer') { app.play(h.request(0)); break; } if (v.phase === 'plan') h.choosePlan(0); else if (v.phase === 'map') h.choose(v.map.nodes.find(n => n.state === 'open').id); else if (v.phase === 'reward') h.take(v.reward.picks[0].id); else if (v.phase === 'shop') h.leave(); else h.next(); }
      let r = null; window.bots = setInterval(() => { if (app.state !== 'playing') return; r ??= new app.game.Rival({ session: app.sessions[0], skill: .97, seed: 5 }); r.update(app.clock.songTime); }, 4); }, o.seed || 'live');
    await until(() => app.state === 'playing' && app.clock.songTime > .2); say('playing'); const from = await page.evaluate(() => app.clock.songTime); await until(`app.clock.songTime > ${from + at}`);
  } else { await wait(3500); if (scene === 'stage') { await page.addStyleTag({ content: '#ui{display:none!important}' }); await wait(6000); } }
  if (S?.bare) { await page.addStyleTag({ content: '#ui{visibility:hidden!important} #ui *{visibility:hidden!important}' }); await page.evaluate(() => { Object.defineProperty(app.engine.final.overlayOn, 'value', { get: () => 0, set() { } }); }); await wait(400); }
  await page.addStyleTag({ content: '.bh-live{display:none!important}' }); // the sign that says no real microphone is open
  await page.screenshot({ path: path.join(out, scene + '.png') });
  if (S) say(JSON.stringify(await page.evaluate(() => ({ t: +app.clock.songTime.toFixed(1), tier: app.engine.tier?.name || app.engine.tier, fps: Math.round(app.engine.stats.fps), s: app.sessions.map(s => ({ score: s.state.score, streak: s.state.streak, mult: s.state.mult, stars: s.state.stars, misses: s.state.misses })) }))));
  if (film) {
    const dir = path.join(out, scene), n = Math.round(film * 60), cdp = await page.context().newCDPSession(page), t1 = Date.now(); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir); await page.evaluate(() => { window.HELD = true; STEPS.hold(app.audio); });
    if (S) fs.writeFileSync(path.join(dir, 'from.txt'), await page.evaluate(() => app.clock.songTime.toFixed(4)));
    if (S && !S.bare) { const { wav } = await page.evaluate(async (id) => { const b = new Blob([await app.library.getAudio(id)]); return { wav: await new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result.split(',')[1]); f.readAsDataURL(b); }) }; }, chart.songId); fs.writeFileSync(path.join(dir, 'song.wav'), Buffer.from(wav, 'base64')); }
    for (let i = 1; i <= n; i++) { if (S?.cuts && i % 252 === 1) await page.evaluate(() => { if (HELD === 2) CUT(); window.HELD = 2; }); await page.evaluate(() => STEPS.next(1000 / 60, window.TICK)); const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 96, optimizeForSpeed: true }); fs.writeFileSync(path.join(dir, String(i).padStart(5, '0') + '.jpg'), Buffer.from(data, 'base64')); if (i % 120 === 0) say(i, 'of', n, ((Date.now() - t1) / i).toFixed(0) + ' ms each'); }
    say(JSON.stringify(await page.evaluate(() => ({ t: app.clock.songTime, tier: app.engine.tier, scale: app.engine.drs?.scale, s: app.sessions?.map(s => [s.state.streak, s.state.misses]) }))));
  }
} catch (e) { console.log('ERR', e.message, JSON.stringify(await page.evaluate(() => [app.state, app.clock?.songTime, ...(window.SAID || []).slice(-12)]).catch(() => null))); process.exitCode = 1; }
for (const l of [...new Set(logs)].filter(l => /error/i.test(l)).slice(0, 6)) say(l.slice(0, 300)); clearTimeout(stop); await browser.close();
