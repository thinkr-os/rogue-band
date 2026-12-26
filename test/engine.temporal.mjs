// [PAGE=engine.venue] node test/engine.temporal.mjs "<query>" WxH <prefix> [case ...]   temporal behaviour of the demo scene, measured on the final image (grain off)
//   still   nothing moves: per-pixel standard deviation over 40 frames after settling (flicker)
//   lights  fixtures sweep for 160 frames, then time stops: last moving frame against the settled one (ghosting and lag of light)
//   pan     camera pans and dollies for 90 frames, then stops: last moving frame against the settled one (ghosting and smear of geometry)
// Writes test/out/<prefix>-<case>.png: moving | settled | difference x4.
import { launch, fileUrl } from '../tools/shot.mjs'; import fs from 'node:fs';
const [q, size, pre, ...cases] = process.argv.slice(2), { browser, page, logs } = await launch({ size: size.split('x').map(Number) }), kill = setTimeout(() => { console.log('TIMEOUT', logs.slice(-6).join('\n').slice(0, 900)); browser.close().finally(() => process.exit(2)); }, 58000);
await page.goto(fileUrl(`test/out/${process.env.PAGE || 'engine'}.html?` + q)); await page.waitForFunction('window.H&&(H.ready||H.errs.length)', null, { timeout: 40000 }); 
await page.evaluate(() => {
  const e = H.engine, show = H.show, cv = e.renderer.domElement, W = cv.width, Hh = cv.height, g = new OffscreenCanvas(W, Hh).getContext('2d', { willReadFrequently: true }); H.paused = true; e.post.grain = 0; const P0 = e.camera.position.clone(), Q0 = e.camera.quaternion.clone(); let x = 0;
  const raf = () => new Promise(requestAnimationFrame), grab = () => { g.drawImage(cv, 0, 0); return g.getImageData(0, 0, W, Hh).data; };
  if (H.tick) { const r0 = e.render.bind(e); e.render = (s) => { place(); r0(s); }; }
  const place = () => { if (H.tick && !x) { P0.copy(e.camera.position); Q0.copy(e.camera.quaternion); } e.camera.quaternion.copy(Q0); e.camera.rotateY(x * .3); e.camera.position.copy(P0); e.camera.position.x += x * .8; };
  const frame = (dt, move) => { if (H.tick) { if (move) x += move; H.t += dt; H.tick(H.t, dt); return; } show.update({ dt, songTime: 0 }); show.dt = dt || 1e-5; if (move) x += move; e.camera.quaternion.copy(Q0); e.camera.rotateY(x * .3); e.camera.position.copy(P0); e.camera.position.x += x * .8; H.venue.update(show); e.render(show); };
  const run = async (n, dt, move, last) => { let r; for (let i = 0; i < n; i++) { frame(dt, move); if (i === n - 1 && last) r = grab(); if (i % 2) await raf(); } return r; };
  const stats = (d) => { const s = Float32Array.from(d).sort(); let m = 0; for (const v of s) m += v; const at = (p) => +s[Math.floor(p * (s.length - 1))].toFixed(2); return { mean: +(m / s.length).toFixed(3), p95: at(.95), p99: at(.99), p999: at(.999), max: at(1) }; };
  const L = (d, i) => .2126 * d[i] + .7152 * d[i + 1] + .0722 * d[i + 2];
  const sheet = (ims) => { const c = document.createElement('canvas'); c.width = W; c.height = Hh * ims.length; const z = c.getContext('2d'); ims.forEach((d, k) => z.putImageData(new ImageData(d, W, Hh), 0, k * Hh)); return c.toDataURL('image/png'); };
  const grey = (f, k) => { const o = new Uint8ClampedArray(W * Hh * 4); for (let i = 0; i < f.length; i++) { o[i * 4] = o[i * 4 + 1] = o[i * 4 + 2] = f[i] * k; o[i * 4 + 3] = 255; } return o; };
  window.TT = {
    async still() { await run(140, 0, 0); const n = 40, a = new Float32Array(W * Hh), b = new Float32Array(W * Hh); let first; for (let k = 0; k < n; k++) { const d = await run(1, 0, 0, true); first ||= d; for (let i = 0; i < a.length; i++) { const l = L(d, i * 4); a[i] += l; b[i] += l * l; } await raf(); } const s = a.map((v, i) => Math.sqrt(Math.max(0, b[i] / n - (v / n) ** 2))); return [stats(s), sheet([first, grey(s, 20)])]; },
    async lights() { const a = await run(160, 1 / 174, 0, true), b = await run(150, 0, 0, true), d = new Float32Array(W * Hh); for (let i = 0; i < d.length; i++) d[i] = Math.abs(L(a, i * 4) - L(b, i * 4)); return [stats(d), sheet([a, b, grey(d, 4)])]; },
    async pan() { await run(60, 0, 0); const a = await run(90, 0, 1 / 174, true), b = await run(120, 0, 0, true), d = new Float32Array(W * Hh); for (let i = 0; i < d.length; i++) d[i] = Math.abs(L(a, i * 4) - L(b, i * 4)); return [stats(d), sheet([a, b, grey(d, 4)])]; },
  };
});
for (const c of cases.length ? cases : ['still', 'lights', 'pan']) { const r = await page.evaluate(`TT.${c}().catch(e=>[String(e.stack||e)])`); console.log(c, JSON.stringify(r[0])); if (r[1]) fs.writeFileSync(`test/out/${pre}-${c}.png`, Buffer.from(r[1].split(',')[1], 'base64')); }
console.log(JSON.stringify(await page.evaluate('H.errs.slice(0,3)'))); clearTimeout(kill); await browser.close();
