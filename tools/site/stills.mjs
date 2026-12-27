// The still pictures of the download page, taken in the real game: a stop on Rogue Tour, the other big lines of the menu, somebody's skill tree and the page that fetches Better Notes.
//   node tools/build.mjs && node tools/site/stills.mjs [tour,modes,skills,better]     → test/out/site/<name>.png, for tools/site/encode.sh
// The two stages: node tools/site/capture.mjs hero --venue=cabin --at=22 --out=test/out/site/cabin (and lookout). The practice pad: node test/drums-ui-shots.mjs 1280x720 "drumpad?screen=drumpad&groove=1"
import fs from 'node:fs'; import path from 'node:path'; import { launch, fileUrl } from '../shot.mjs';
const want = (process.argv[2] || 'tour,modes,skills,better').split(','), out = 'test/out/site'; fs.mkdirSync(out, { recursive: true });
const { browser, page, logs } = await launch({ size: [1280, 720], args: ['--mute-audio'] }), wait = (ms) => new Promise(r => setTimeout(r, ms)), stop = setTimeout(() => { console.log('TIMEOUT', logs.slice(-5).join('\n').slice(0, 900)); process.exit(2); }, 150e3); page.setDefaultTimeout(60000);
const shot = async (n) => { await page.screenshot({ path: path.join(out, n + '.png') }); console.log(n); };
try {
  await page.addInitScript(() => { navigator.getGamepads = () => []; }); await page.goto(fileUrl('index.html?debug&band')); await page.waitForFunction('window.app?.input'); await page.keyboard.press('Enter'); await page.evaluate(() => { app.settings.set('quality', 'high'); app.settings.set('onboarded', true); });
  await page.waitForFunction(() => app.state === 'menu' && app.highway && app.library.songs.length); await wait(1500);
  if (want.includes('tour')) {
    await page.evaluate(() => { const h = app.heist; h.start({ difficulty: 'medium', length: 'quick', seed: 'live' }); for (let i = 0; i < 60; i++) { const v = h.view(); if (v.phase === 'offer') break; if (v.phase === 'plan') h.choosePlan(0); else if (v.phase === 'map') h.choose(v.map.nodes.find(n => n.state === 'open').id); else if (v.phase === 'reward') h.take(v.reward.picks[0].id); else if (v.phase === 'shop') h.leave(); else h.next(); } app.debugUI().router.reset(['menu', 'heist']); }); await wait(2500); await shot('tour');
  }
  if (want.includes('modes')) for (const [name, id, arg] of [['quick', 'library', { mode: 'quickplay' }], ['come', 'takeover'], ['band', 'band'], ['shed', 'woodshed']]) {
    await page.evaluate(([id, arg]) => { app.debugUI().router.reset(['menu']); app.debugUI().go(id, arg); }, [id, arg]); await wait(2200); if (id === 'takeover') { await page.keyboard.press('Enter'); await wait(1800); } await shot(name);
  }
  if (want.includes('skills')) {
    await page.evaluate(() => { const P = app.profile, R = P.roster; for (const id of ['villain:stitch', 'dye:oxblood']) if (!P.v.owned.includes(id)) P.v.owned.push(id); const c = R.create({ name: 'Moira', base: 'stitch' }).character; c.xp = 2600; R.setWear(c, 'stitch', { ...R.wearing(c), dye: 'oxblood' }); app.debugUI().router.reset(['menu', 'characters']); app.debugUI().go('person', { id: c.id }); }); await wait(9000); await shot('person'); await page.evaluate(() => { const c = app.profile.roster.list.find(x => x.name === 'Moira'); app.debugUI().go('skills', { id: c.id }); }); await wait(1800); await shot('skills');
  }
  if (want.includes('better')) { await page.evaluate(() => app.debugUI().router.reset(['menu', 'better'])); await wait(1500); await shot('better'); }
} catch (e) { console.log('ERR', e.message.slice(0, 900)); process.exitCode = 1; }
for (const l of [...new Set(logs)].filter(l => /error/i.test(l)).slice(0, 4)) console.log(l.slice(0, 260)); clearTimeout(stop); await browser.close();
