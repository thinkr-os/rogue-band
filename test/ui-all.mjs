// node test/ui-all.mjs SECS "shots:1720x720:@jobs.json" "crawl:1366x768[:door,door]" ...   pictures and walks one after another in ONE browser (slots are shared by the whole machine).
import { open } from './ui-steady.mjs'; import { shots } from './ui-shots.mjs'; import { walk } from './ui-crawl.mjs';
const [secs, ...parts] = process.argv.slice(2), { browser } = await open({ size: [1920, 1080] }); let bad = 0;
for (const p of parts) { const [kind, size, ...rest] = p.split(':'), t = Date.now(); console.log('##', kind, size); try { if (kind === 'shots') await shots(browser, size, [rest.join(':')]); else bad += await walk(browser, size, secs, rest[0]); } catch (e) { bad++; console.log('FAILED', p, e.stack); } console.log('## end', kind, size, ((Date.now() - t) / 1000).toFixed(0) + ' s'); }
await browser.close(); process.exit(bad ? 1 : 0);
