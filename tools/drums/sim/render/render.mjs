// Films jobs written by jobs.py. node tools/drums/sim/render/render.mjs <set folder under test/out/drums/sim/> [--shard=0/2] [--limit=n] [--name=one job] [--still=name:1.5,2.0] [--keep]
//        node tools/drums/sim/render/render.mjs --serve      works through test/out/drums/sim/queue/*.json: {"set":"train1","shard":"0/1","limit":n} or {"set":"t0","still":"all:1,2"}; stops when queue/stop appears or after 15 idle minutes
// Safe to stop and start again: a job whose .mp4 exists is skipped. Uses tools/shot.mjs (few browsers at a time on the whole machine) and gives its place back after ten minutes of filming, so others get their turn.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import * as esbuild from 'esbuild'; import { launch } from '../../../shot.mjs';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..'), base = path.join(root, 'test/out/drums/sim'), argv = process.argv.slice(2), serve = argv.includes('--serve'), set = argv.find(a => !a.startsWith('--')), opts = Object.fromEntries(argv.filter(a => a.startsWith('--')).map(a => { const m = a.match(/^--([^=]+)(?:=(.*))?$/); return [m[1], m[2] ?? true]; }));
let dir = path.resolve(base, set || '.'); const log = s => console.log(new Date().toTimeString().slice(0, 8), s), types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png' };
const bundle = async () => (await esbuild.build({ entryPoints: [path.join(root, 'tools/drums/sim/render/page.js')], bundle: true, write: false, format: 'iife', absWorkingDir: root, target: 'chrome140' })).outputFiles[0].text; let js = await bundle(); const reload = async () => { js = await bundle(); };
const srv = http.createServer((q, r) => {
  const p = decodeURIComponent(q.url.slice(1).split('?')[0]); if (p.includes('..')) return r.writeHead(400).end();
  if (q.method === 'POST' && p.startsWith('out/')) { const f = path.join(dir, p.slice(4)), w = fs.createWriteStream(f + '.part'); q.pipe(w); w.on('finish', () => { fs.renameSync(f + '.part', f); r.writeHead(200).end('ok'); }); return; }
  if (p === '') return r.writeHead(200, { 'Content-Type': 'text/html' }).end('<!doctype html><meta charset=utf-8><script src=/page.js></script>'); if (p === 'page.js') return r.writeHead(200, { 'Content-Type': 'text/javascript' }).end(js); if (p === 'favicon.ico') return r.writeHead(204).end();
  const f = p.startsWith('jobs/') ? path.join(dir, p) : path.join(base, 'assets', p); fs.readFile(f, (e, d) => e ? r.writeHead(404).end() : r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' }).end(d));
}); srv.keepAliveTimeout = srv.requestTimeout = srv.headersTimeout = srv.timeout = 0; await new Promise(r => srv.listen(0, '127.0.0.1', r));   // no time limits: see TURN
let awake = 0, beat = performance.now(); setInterval(() => { const n = performance.now(); awake += Math.min(n - beat, 1000); beat = n; }, 250).unref();   // working time only: while a song is on this process is suspended, and that must not use up its turn
const TURN = 6e5; let browser, page, logs = [], shown = 0, since = 0; const flush = () => { for (const l of logs.slice(shown)) if (!/GPU stall|swiftshader|404/i.test(l)) console.log(l.slice(0, 400)); shown = logs.length; };
const down = async () => { flush(); if (browser) await browser.close().catch(() => { }); browser = null; }, fresh = async () => { await down(); await new Promise(r => setTimeout(r, 2500)); await open(); };
const open = async () => { if (!browser?.isConnected()) { ({ browser, page, logs } = await launch({ size: [640, 360], args: ['--use-fake-device-for-media-stream', '--use-gl=angle', '--use-angle=d3d11'] })); shown = 0; since = awake; } for (let k = 0; ; k++) try { await page.goto(`http://127.0.0.1:${srv.address().port}/`, { timeout: 0 }); await page.waitForFunction('window.ready', null, { timeout: 0 }); return; } catch (e) { if (k > 3 || !browser?.isConnected()) throw e; log('page: ' + String(e.message).slice(0, 120)); } };   // no time limits: a pause can last a whole song
async function work(o) {
  if (o.still) {   // --still=name:1.5,2 or --still=all:1.5,2
    const [n, ts] = o.still.split(':'), all = fs.readdirSync(path.join(dir, 'jobs')).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5)).sort().filter(x => n === 'all' || x === n);
    for (const x of all) try { const r = await page.evaluate(([n, t]) => still(n, t), [x, ts.split(',').map(Number)]); r.forEach((b, i) => fs.writeFileSync(path.join(dir, `${x}-${i}.jpg`), Buffer.from(b, 'base64'))); } catch (e) { log(x + ' ' + String(e.message).slice(0, 300)); }
    return log(`stills of ${all.length} jobs`);
  }
  const [a, m] = (o.shard || '0/1').split('/').map(Number); let names = fs.readdirSync(path.join(dir, 'jobs')).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5)).sort().filter((_, i) => i % m === a).filter(n => (!o.name || n === o.name) && !fs.existsSync(path.join(dir, n + ".mp4"))); if (o.limit) names = names.slice(0, +o.limit); let film = 0; const t0 = Date.now(); log(`${path.basename(dir)}: ${names.length} to film`);
  for (const [i, n] of names.entries()) {
    for (let k = 0; ; k++) try { const r = await page.evaluate(n => window.film(n), n); film += r.frames; log(`${i + 1}/${names.length} ${n} ${r.frames} frames ${(r.sub / r.frames).toFixed(1)} sub ${(r.frames / r.ms * 1000).toFixed(0)} fps load ${r.load} ms ${(r.bytes / 1e6).toFixed(1)} MB ${r.enc} | total ${film} frames in ${((Date.now() - t0) / 60000).toFixed(1)} min`); if (!o.keep) fs.rmSync(path.join(dir, 'jobs', n + '.bin'), { force: true }); break; } catch (e) { flush(); log(`FAIL ${n}: ${String(e.message).slice(0, 300)}`); if (k > 1) break; await (k ? fresh() : open()); }   // first try again in the same browser: a new one means queuing for a place
    flush(); if (awake - since > TURN && i + 1 < names.length) await fresh();
    if (serve && !o.urgent && i + 1 < names.length && fs.readdirSync(path.join(base, 'queue')).some(f => f.startsWith('0') && f.endsWith('.json'))) return 'again';   // something urgent (name starting with 0) goes first
  }
}
try {
  if (!serve) { await open(); await work(opts); }
  else {
    const Q = path.join(base, 'queue'); fs.mkdirSync(Q, { recursive: true }); let idle = Date.now();
    while (Date.now() - idle < 9e5 && !fs.existsSync(path.join(Q, 'stop'))) {
      const f = fs.readdirSync(Q).filter(f => f.endsWith('.json')).sort()[0]; if (!f) { if (browser && Date.now() - idle > 2e4) await down(); await new Promise(r => setTimeout(r, 500)); continue; }
      let j; try { j = JSON.parse(fs.readFileSync(path.join(Q, f), 'utf8')); } catch { await new Promise(r => setTimeout(r, 200)); continue; } dir = path.resolve(base, j.set); if (j.reload) await reload(); if (!browser || j.reload || awake - since > TURN) await fresh(); j.urgent = f.startsWith('0'); if (await work(j) !== 'again') fs.rmSync(path.join(Q, f), { force: true }); flush(); idle = Date.now();
    }
    fs.rmSync(path.join(Q, 'stop'), { force: true });
  }
} catch (e) { log('ERR ' + e.message); process.exitCode = 1; }
await down(); srv.close(); process.exit();
