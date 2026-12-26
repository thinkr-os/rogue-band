// The built game in a real (headless) browser: one short visit to every mode, listening for errors.   node test/app-live.mjs [file=test/out/wired.html] [mode,mode,…]
import fs from 'node:fs'; import { launch, fileUrl } from '../tools/shot.mjs';
const file = process.argv[2] || 'test/out/wired.html', only = process.argv[3]?.split(','), out = 'test/out/app'; fs.mkdirSync(out, { recursive: true });
const { browser } = await launch({ size: [1280, 536] }), page = await browser.newPage(), log = []; await page.setViewportSize?.({ width: 1280, height: 536 }); await page.setViewport?.({ width: 1280, height: 536 });
page.on('pageerror', e => log.push('pageerror ' + (e.stack || e.message).slice(0, 400))); page.on('console', m => { if (['error', 'warning'].includes(m.type())) log.push(`${m.type()} ${m.text().slice(0, 300)}`); });
const wait = (ms) => new Promise(r => setTimeout(r, ms)), t0 = Date.now(), say = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(0) + 's', ...a);
await page.addInitScript(() => { navigator.getGamepads = () => []; }); // or the player's own guitar plays along
await page.goto(fileUrl(file + '?debug')); await page.mouse.click(5, 5);
// Counted in looks, not by the clock: the whole test is frozen while the player is in a song.
const until = async (f, ms = 40000) => { for (let n = 0; n < ms / 250; n++) { const v = await page.evaluate(f); if (v) return v; await wait(250); } return null; };
say('ready', await until(() => window.app && app.state === 'menu' && !app.audioLocked && app.highway && app.library.songs.length));
// DRESSED=1: everybody in new clothes, with a colour, a pattern and an extra
if (process.env.DRESSED) say('dressed', JSON.stringify(await page.evaluate(() => { const v = app.profile.v, W = { vane: 'oilskin stovepipe scarf royal tartan', stitch: 'crowcoat pumpkin gull own plain', hollow: 'cope mitre bell plum polka', boiler: 'diver copper lifebuoy own plain', static: 'racer television jerrycan harbour plain', vesper: 'mourning ship ruff oxblood argyle', gorehorn: 'cardigan antlers amp mustard deckchair' };
  v.wardrobe = {}; for (const who in W) { const [body, head, extra, dye, pattern] = W[who].split(' '), w = v.wardrobe[who] = { body, head, extra, dye, pattern }; for (const k in w) for (const id of [`${k}:${who}.${w[k]}`, `${k}:${w[k]}`]) if (!v.owned.includes(id)) v.owned.push(id); } return app.profile.look().wear; })));
await page.evaluate(() => { window.said = []; app.on('toast', t => said.push(t.text)); });
const RUNS = {
  quickplay: () => { app.play({ songId: app.library.songs[0].id, difficulty: 'medium', players: [{ difficulty: 'medium', noFail: true }] }); }, // nobody plays here, and a failed song looks like a broken switch
  battle: () => { app.play({ songId: app.library.songs[0].id, difficulty: 'medium', mode: 'battle', rival: { skill: .9, difficulty: 'medium' } }); },
  heist: () => { const h = app.heist; if (!h.view()) h.start({ difficulty: 'medium', length: 'quick', seed: 'live' }); for (let i = 0; i < 60; i++) { const v = h.view(); if (v.phase === 'offer') return void app.play(h.request(0)); if (v.phase === 'plan') h.choosePlan(0); else if (v.phase === 'map') h.choose(v.map.nodes.find(n => n.state === 'open').id); else if (v.phase === 'reward') h.take(v.reward.picks[0].id); else if (v.phase === 'shop') h.leave(); else if (v.phase === 'event') h.decide((v.event.choices.find(c => c.can) || v.event.choices[0]).index); else if (v.phase === 'rest') h.rest(v.rest.options.find(o => o.can !== false).id); else h.next(); } },
  band: () => { const P = (part, input) => ({ part, track: part, input, difficulty: 'medium', name: part, noFail: false }); app.play({ songId: app.library.songs[0].id, difficulty: 'medium', mode: 'band', fill: 'robots', players: [P('guitar', 0), P('bass', 1)] }); },
  training: () => { app.train({ kind: 'set', minutes: 5 }).catch(e => said.push('train: ' + e.message)); },
};
let bad = 0;
for (const [name, go] of Object.entries(RUNS)) {
  if (only && !only.includes(name)) continue; const from = log.length; await page.evaluate(go); const ok = await until(() => app.state === 'playing' && app.clock.songTime > 7, 60000); if (!ok) bad++;
  const s = await page.evaluate(() => ({ state: app.state, t: +(app.clock.songTime || 0).toFixed(1), sessions: app.sessions.length, necks: app.highway.boards.filter(b => b.session).length, worn: Object.values(app.band?.performers || {}).map(p => p.fig.id + ' ' + Object.values(p.fig.wear || {}).join('/')), misses: app.sessions.map(x => x.state?.misses ?? x.misses), raid: !!app.sessions[0]?.raid, trainer: !!app.sessions[0]?.combosObserver, venue: app.venue?.id, said: said.splice(0) }));
  if (ok && name === 'quickplay') { // easier or harder without leaving the song
    const was = await page.evaluate(async () => { app.pause(); await new Promise(r => setTimeout(r, 400)); const a = { t: app.clock.songTime, score: app.sessions[0].state.score, d: app.sessions[0].difficulty }; const t0 = performance.now(); app.setDifficulty('hard'); a.ms = +(performance.now() - t0).toFixed(1); return a; });
    await wait(500); await page.screenshot({ path: `${out}/paused.png` }); await page.evaluate(() => app.resume()); const on = await until(() => app.clock.songTime > 16, 30000), now = await page.evaluate(() => ({ t: app.clock.songTime, d: app.sessions[0].difficulty, state: app.state })); if (!on || now.d !== 'hard') bad++; say('switch', on ? 'carries on' : 'STUCK', JSON.stringify({ was, now }));
  }
  await page.screenshot({ path: `${out}/${name}.png` }); say(name, ok ? 'plays' : 'DID NOT PLAY', JSON.stringify(s)); for (const l of new Set(log.slice(from))) say('   ', l);
  await page.evaluate(() => app.quit()); await until(() => app.state === 'menu', 5000); await wait(400);
}
for (const l of new Set(log.filter(l => l.startsWith('pageerror') || l.startsWith('error')))) say('ERROR', l);
say(bad ? `${bad} did not play` : 'all played', `${log.filter(l => l.startsWith('pageerror') || l.startsWith('error')).length} errors`); await browser.close(); process.exit(bad ? 1 : 0);
