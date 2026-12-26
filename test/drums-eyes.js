// Test page for the drum camera: node tools/build.mjs --entry=test/drums-eyes.js --out=test/out/drums-eyes.html
import { createEyes, STATES, TIPS } from '../src/drums/eyes/index.js';
import { settings } from '../src/core/settings.js';
const B = [[1, 2], [1, 3], [3, 5], [5, 7], [2, 4], [4, 6], [6, 8], [1, 9], [2, 10], [9, 10], [9, 11], [11, 13], [13, 15], [10, 12], [12, 14], [14, 16]];
document.body.innerHTML = '<style>body{margin:0;background:#111;color:#eee;font:14px sans-serif}#w{position:relative;width:1024px;height:576px}video,canvas{position:absolute;inset:0;width:100%;height:100%}video{transform:scaleX(-1)}pre{margin:8px;white-space:pre-wrap}</style><div id=w><video muted autoplay playsinline></video><canvas width=1024 height=576></canvas></div><pre></pre>';
const eyes = window.eyes = createEyes(), v = document.querySelector('video'), g = document.querySelector('canvas').getContext('2d'), out = document.querySelector('pre'), log = window.log = { frames: [], states: [], errors: [] }; window.STATES = STATES; window.TIPS = TIPS; window.settings = settings;
eyes.on('state', s => { log.states.push({ t: performance.now(), id: s.id, tips: s.tips.map(t => t.id), label: s.label }); if (v.srcObject !== eyes.preview) v.srcObject = eyes.preview; });
eyes.on('error', e => log.errors.push(e.message));
eyes.on('frame', f => {
  const a = performance.now(); log.frames.push({ t: f.t, at: a, dt: f.dt, ok: f.ok, kp: window.keep ? Array.from(f.kp) : null }); if (log.frames.length > 5000) log.frames.shift(); const H = 576; g.clearRect(0, 0, 1024, 576); g.lineWidth = 3;
  for (const [i, j] of B) { if (Math.min(f.kp[i * 3 + 2], f.kp[j * 3 + 2]) < .2) continue; g.strokeStyle = i % 2 ? '#fb6' : '#6f8'; g.beginPath(); g.moveTo(f.kp[i * 3] * H, f.kp[i * 3 + 1] * H); g.lineTo(f.kp[j * 3] * H, f.kp[j * 3 + 1] * H); g.stroke(); }
  for (let i = 0; i < 17; i++) { g.fillStyle = `hsl(${f.kp[i * 3 + 2] * 120} 100% 50%)`; g.beginPath(); g.arc(f.kp[i * 3] * H, f.kp[i * 3 + 1] * H, 5, 0, 7); g.fill(); }
  const s = eyes.stats; out.textContent = `${eyes.state.id} ${eyes.state.hint} ${eyes.state.tips.map(t => t.text).join(' ')}\n${eyes.state.label} ${f.w}x${f.h} ${s.fps.toFixed(1)} fps, ${s.ms.toFixed(1)} ms work, ${s.age.toFixed(1)} ms old, dropped ${s.dropped}, ready in ${eyes.loadMs?.toFixed(0)} ms\nseen ${JSON.stringify(eyes.seen)}`;
});
// what it costs the page: time inside the module on the main thread, without this page's own drawing. And the browser's own idea of when each picture was taken
log.own = []; log.video = []; { let mine = 0; const e = eyes.emit.bind(eyes), h = eyes.hear.bind(eyes); eyes.emit = (...a) => { const t = performance.now(); e(...a); mine += performance.now() - t; }; eyes.hear = (d) => { mine = 0; const t = performance.now(); h(d); if (d.type === 'frame') log.own.push(performance.now() - t - mine); }; }
{ const next = (now, m) => { log.video.push({ now, cap: m.captureTime ?? 0, media: m.mediaTime }); if (log.video.length > 5000) log.video.shift(); v.requestVideoFrameCallback(next); }; v.requestVideoFrameCallback(next); }
window.page = true;
/** For test/drums-eyes/same.mjs: the bare tracker on pictures it is handed, on this thread. */
window.track = async (frames, w, h, kernel) => { const [{ Tracker }, W, { bytesOf }] = await Promise.all([import('../src/drums/eyes/tracker.js'), import('../src/drums/eyes/net/weights.js'), import('../src/drums/eyes/net/net.js')]), t = await Tracker.create({ body: bytesOf(W.body), limb: bytesOf(W.limb) }, { kernel }), cw = w >> 1, ch = h >> 1, out = [], ms = [];
  for (const [i, b] of frames.entries()) { const d = bytesOf(b), a = performance.now(), r = t.push({ format: 'I420', w, h, planes: [{ data: d.subarray(0, w * h), stride: w }, { data: d.subarray(w * h, w * h + cw * ch), stride: cw }, { data: d.subarray(w * h + cw * ch), stride: cw }] }, i * 33); ms.push(performance.now() - a); out.push([...r.kp]); } return { out, ms, kind: t.k.kind }; };
