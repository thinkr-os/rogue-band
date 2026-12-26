// node test/venues-grid.mjs out.jpg cols img1 img2 ...   contact sheet for reviews
import { launch } from '../tools/shot.mjs';
import fs from 'node:fs'; import path from 'node:path';
const [out, cols, ...files] = process.argv.slice(2), { browser, page } = await launch({ size: [1800, 300], args: ['--use-fake-device-for-media-stream'] });
await page.setContent(`<style>body{margin:0;background:#111;display:grid;grid-template-columns:repeat(${cols},1fr);gap:4px;font:14px sans-serif;color:#fff}div{position:relative}img{width:100%;display:block}span{position:absolute;left:6px;top:4px;background:#000a;padding:1px 5px}</style>` + files.map(f => `<div><img src="data:image/jpeg;base64,${fs.readFileSync(f).toString('base64')}"><span>${path.basename(f, '.jpg')}</span></div>`).join(''));
await page.waitForTimeout(200); await page.screenshot({ path: out, type: 'jpeg', quality: 86, fullPage: true }); await browser.close(); process.exit(0);
