// The download page wears the game's own paper, tape and wall. They are drawn by the game at start-up; this saves them as pictures.   node tools/build.mjs && node tools/site/textures.mjs → site/media/tx-*.webp, wall.webp
import fs from 'node:fs'; import { launch, fileUrl } from '../shot.mjs';
const { browser, page } = await launch({ size: [1600, 900], args: ['--mute-audio', '--use-fake-device-for-media-stream'] }); page.setDefaultTimeout(40000); await page.addInitScript(() => { navigator.getGamepads = () => []; });
await page.goto(fileUrl('index.html?debug')); await page.waitForFunction(() => ['bone', 'red', 'ink', 'kraft', 'gaff', 'masking', 'redtape'].every(k => getComputedStyle(document.documentElement).getPropertyValue('--tx-' + k).includes('url(')) && document.querySelector('.wall canvas'));
const all = await page.evaluate(async () => {
  const css = getComputedStyle(document.documentElement), out = {}, save = async (name, src, q, w, h) => { const c = new OffscreenCanvas(w || src.width, h || src.height); c.getContext('2d').drawImage(src, 0, 0, c.width, c.height); const b = new Uint8Array(await (await c.convertToBlob({ type: 'image/webp', quality: q })).arrayBuffer()); let s = ''; for (const x of b) s += String.fromCharCode(x); out[name] = btoa(s); };
  for (const k of ['bone', 'red', 'ink', 'kraft', 'gaff', 'masking', 'redtape']) { const u = css.getPropertyValue('--tx-' + k).match(/url\(["']?(.*?)["']?\)/)[1], im = new Image(); im.src = u; await im.decode(); await save('tx-' + k, im, .82); }
  await new Promise(r => setTimeout(r, 1500)); await save('wall', document.querySelector('.wall canvas'), .6, 1600, 900); return out;
});
fs.mkdirSync('site/media', { recursive: true }); for (const [k, v] of Object.entries(all)) { fs.writeFileSync(`site/media/${k}.webp`, Buffer.from(v, 'base64')); console.log(k, (v.length * .75 / 1024).toFixed(0) + ' KB'); } await browser.close();
