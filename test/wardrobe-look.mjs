// The wardrobe as the player sees it: the built game, the real screen, the live figure.   node test/wardrobe-look.mjs <page> <WxH> <looks>
// looks: "vane/head/cap;stitch/body/crowcoat,dye:moss"  = whose rail, which slot, the piece the cursor stands on, and what else is worn. ALL=0: nothing is owned
import fs from 'node:fs'; import { launch, fileUrl } from '../tools/shot.mjs'; import { watchdog } from './engine.idle.mjs';
const [html = 'index.html', size = '1720x720', list = 'vane/body/surgeon'] = process.argv.slice(2), [W, H] = size.split('x').map(Number), out = 'test/out/wardrobe/look'; fs.mkdirSync(out, { recursive: true });
const { browser, page, logs } = await launch({ size: [W, H], args: ['--mute-audio'] }), dog = watchdog(browser, logs, 150), wait = ms => new Promise(f => setTimeout(f, ms));
page.setDefaultTimeout(60000); await page.addInitScript(() => { navigator.getGamepads = () => []; window.ERR = []; addEventListener('error', e => ERR.push(String(e.error?.stack || e.message))); addEventListener('unhandledrejection', e => ERR.push(String(e.reason?.stack || e.reason))); });
await page.goto(fileUrl(html + '?debug')); await page.waitForFunction('window.app?.input'); await page.keyboard.press('Enter'); await page.evaluate(() => app.settings.set('volMaster', 0)); await page.waitForFunction(() => app.state === 'menu' && app.engine?.compiled); await wait(1200);
for (const l of list.split(';')) {
  const [who, slot, rest] = l.split('/'), [key, ...more] = rest.split(','), wear = Object.fromEntries(more.map(m => m.split(':')));
  const r = await page.evaluate(async ({ who, slot, key, wear, all }) => {
    const wait = ms => new Promise(f => setTimeout(f, ms)), ui = app.debugUI(), v = app.profile.v; if (all) { v.cash = 4200; const X = ui.ctx?.x || ui.x; for (const w of ['vane', 'stitch', 'hollow', 'boiler', 'static', 'vesper', 'gorehorn']) for (const q of X.closet.view(w).rails) for (const i of q.items) if (!v.owned.includes(i.id)) v.owned.push(i.id); }
    v.wardrobe = { ...(v.wardrobe || {}), [who]: wear }; ui.go('wardrobe', { who }); await wait(500); const R = ui.router, S = ['body', 'head', 'extra', 'dye', 'pattern'], names = { body: 'Outfits', head: 'Heads', extra: 'Extras', dye: 'Colours', pattern: 'Patterns' };
    for (let i = 0; i < 6 && document.querySelector('.s-wardrobe .sh-tab.on')?.innerText.toLowerCase() !== names[slot].toLowerCase(); i++) R.cur.nav('alt2');
    const f = R.cur.focus, at = f.items?.findIndex(x => x.item?.key === key) ?? -1; for (let i = 0; i < 60 && f.current?.item.key !== key; i++) f.nav('down'); const t = performance.now(), C = app.closet; while (performance.now() - t < 9000 && !(C?.now && C.now.want.id === C.want?.id && !C.job)) await wait(50); await wait(900);
    return { who, on: f.current?.item.name, shown: C?.now?.want.id, real: !!document.querySelector('.s-wardrobe.real'), ms: Math.round(performance.now() - t - 900), at };
  }, { who, slot, key, wear, all: process.env.ALL !== '0' }); const n = `${who}-${slot}-${key}-${W}`; await page.screenshot({ path: `${out}/${n}.png` }); for (let i = 1; i <= (+process.env.TURNS || 0); i++) { await wait(+process.env.EVERY || 6500); await page.screenshot({ path: `${out}/${n}-t${i}.png` }); } console.log(n, JSON.stringify(r));
}
const errs = await page.evaluate(() => ERR.slice(0, 4)); console.log(errs.length ? 'ERRORS ' + errs.join('\n') : 'no errors'); dog.done(); await browser.close(); process.exit(errs.length ? 1 : 0);
