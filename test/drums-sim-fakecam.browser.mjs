// Plays a film made by tools/drums/sim/fakecam.py as Chrome's camera and checks that every picture arrives in order and can be placed on the film's own clock. node test/drums-sim-fakecam.browser.mjs <name> [seconds]
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { launch } from '../tools/shot.mjs'; import { filmClock } from '../tools/drums/sim/strip.js';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), dir = path.join(root, 'test/out/drums/sim/fake'), name = process.argv[2], sec = +(process.argv[3] || 12), info = JSON.parse(fs.readFileSync(path.join(dir, name + '.cam.json'), 'utf8'));
const srv = http.createServer((q, r) => q.url === '/strip.js' ? r.writeHead(200, { 'Content-Type': 'text/javascript' }).end(fs.readFileSync(path.join(root, 'tools/drums/sim/strip.js'))) : r.writeHead(200, { 'Content-Type': 'text/html' }).end('<!doctype html><video id=v autoplay muted playsinline></video>')); await new Promise(r => srv.listen(0, '127.0.0.1', r));
const { browser, page, logs } = await launch({ size: [640, 360], args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--use-file-for-fake-video-capture=' + path.join(dir, info.file)] });
let ok = true; const check = (n, v, t) => { console.log((v ? 'ok   ' : 'FAIL ') + n + ' ' + t); ok &&= v; };
try {
  await page.goto(`http://127.0.0.1:${srv.address().port}/`);
  const r = await page.evaluate(async ([sec, size, fps]) => {
    const { readStrip } = await import('/strip.js'), s = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: size[0] }, height: { ideal: size[1] }, frameRate: { ideal: fps } } }), t = s.getVideoTracks()[0], v = document.getElementById('v'); v.srcObject = s; await v.play(); const got = [], T0 = performance.now(); let shot = null;
    await new Promise(done => { const f = (now, m) => { got.push([m.captureTime ?? now, readStrip(v, v.videoWidth, v.videoHeight)]); if (performance.now() - T0 > sec * 1000) return done(); v.requestVideoFrameCallback(f); }; v.requestVideoFrameCallback(f); });
    const c = new OffscreenCanvas(v.videoWidth, v.videoHeight); c.getContext('2d').drawImage(v, 0, 0); shot = await c.convertToBlob({ type: 'image/jpeg', quality: .85 }); const a = new Uint8Array(await shot.arrayBuffer()); let b = ''; for (const x of a) b += String.fromCharCode(x); const set = t.getSettings(), label = t.label; t.stop(); return { got, set: { w: set.width, h: set.height, fps: set.frameRate }, label, shot: btoa(b) };
  }, [sec, info.size, info.fps]);
  fs.writeFileSync(path.join(dir, name + '.seen.jpg'), Buffer.from(r.shot, 'base64')); const g = r.got, bad = g.filter(x => x[1] < 0).length, d = g.slice(1).map((x, i) => ((x[1] - g[i][1]) % info.frames + info.frames) % info.frames);
  check('device', /fake|file|\.mjpeg|\.y4m/i.test(r.label), `"${r.label}" ${JSON.stringify(r.set)}`); check('size', r.set.w === info.size[0] && r.set.h === info.size[1], ''); check('strip read', bad <= g.length * .01, `${g.length - bad} of ${g.length} pictures`);
  check('in order', d.every(x => x >= 0 && x < 30), `steps ${JSON.stringify(Object.fromEntries([...new Set(d)].sort((a, b) => a - b).map(k => [k, d.filter(x => x === k).length])))}`);
  // the film on the page's clock
  const c = filmClock(info); for (const [t, k] of g) c.see(t, k); const st = c.state(), first = g[0][1] / info.fps, seen = info.hits.filter(h => h.tb > first + .1 && h.tb < (g[0][1] + g.length) / info.fps - .1), at = seen.map(h => c.timeOf(h.tb)); let off = 0, n = 0;
  seen.forEach((h, i) => { if (at[i] === null) return; const j = g.findIndex(x => x[0] >= at[i]); n++; if (j > 0 && Math.abs((g[j][1] + .5) / info.fps - h.tb) > 4.1 / info.fps) off++; });
  check('hits placed on the page\'s clock', off === 0 && n > 0, `${n} of ${seen.length} hits, ${seen.length - n} hidden by a stall, ${off} misplaced`);
  check('real time', Math.abs(st.worst) < 50, `film ran at ${st.speed.toFixed(3)} x real time, strayed ${st.worst.toFixed(0)} ms at worst${Math.abs(st.worst) < 50 ? '' : ': this PC is too busy right now to test against a song that keeps real time'}`);
} catch (e) { ok = false; console.log('ERR', e.message, logs.slice(-5)); }
await browser.close(); srv.close(); process.exit(ok ? 0 : 1);
