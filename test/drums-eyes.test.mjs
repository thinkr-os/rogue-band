// node --test test/drums-eyes.test.mjs      camera handling and picture judgement with made-up cameras, and the tracker on a drawn picture
import test from 'node:test'; import assert from 'node:assert/strict';
import { Watch, STATES, TIPS, rank, plain, isVirtual, isObsbot, tips } from '../src/drums/eyes/watch.js';
import { Camera } from '../src/drums/eyes/camera.js';
import { Mover, Steady } from '../src/drums/eyes/move.js';
import { Tracker, Limb } from '../src/drums/eyes/tracker.js';
import { loadNets } from '../src/drums/eyes/net/load.mjs';
const N = 48 * 27, grid = (f) => Uint8Array.from({ length: N }, (_, i) => f(i % 48, i / 48 | 0)), wait = (ms) => new Promise(r => setTimeout(r, ms)), noise = () => Math.random() * 3 | 0;
const run = (w, f, n = 60, dt = 33) => { for (let i = 0; i < n; i++) w.see(grid((x, y) => f(x, y, i)), (w.t < 0 ? 0 : w.t) + dt); return w; };
test('every state and tip has words', () => { for (const [k, v] of Object.entries(STATES)) assert.ok(k === 'off' || k === 'on' || v.length > 10, k); for (const v of Object.values(TIPS)) assert.ok(v.length > 10); });
test('the remembered camera wins, also in another socket; real webcams next, then Camo; infrared last', () => {
  const c = (label, deviceId = label) => ({ label, deviceId }), all = [c('Integrated IR Camera'), c('Logitech BRIO (046d:085e)'), c('OBS Virtual Camera'), c('Camo')];
  assert.deepEqual(rank(all, '').map(c => c.label), ['Logitech BRIO (046d:085e)', 'Camo', 'OBS Virtual Camera', 'Integrated IR Camera']); assert.equal(rank(all, 'Camo')[0].label, 'Camo'); assert.equal(rank(all, '2- Logitech BRIO (046d:0943)')[0].label, 'Logitech BRIO (046d:085e)'); assert.equal(rank(all, 'Gone Cam')[0].label, 'Logitech BRIO (046d:085e)'); assert.equal(rank(all, '').at(-1).label, 'Integrated IR Camera'); assert.equal(plain('2- Logitech BRIO (046d:085e)'), 'logitech brio'); assert.ok(isVirtual('Camo') && !isVirtual('HD Webcam C270'));
});
test('OBSBOT is a webcam, OBS is not: the player\'s two cameras in both orders', () => {
  const T = 'OBSBOT Tiny 2 Lite StreamCamera', c = (...l) => l.map(label => ({ label, deviceId: label })), first = (l, want = '') => rank(c(...l), want)[0].label;
  for (const l of [[T, 'Camo'], ['Camo', T]]) { assert.equal(first(l), T); assert.equal(first(l, 'Camo'), 'Camo'); assert.equal(first(l, T), T); assert.equal(first(l, 'A webcam from last year'), T); }
  for (const v of ['OBS Virtual Camera', 'OBS-Camera', 'OBS Camera', 'OBSBOT Virtual Camera']) { assert.equal(rank(c(v, 'Camo', T), '').at(-1).label, v); assert.ok(isVirtual(v), v); } assert.ok(!isVirtual(T)); assert.ok(isObsbot(T) && !isObsbot('OBS Virtual Camera') && !isObsbot('Camo'));
});
test('covered, dark, placeholder, frozen, nobody, looking, on', () => {
  const v = (w, o = {}) => w.verdict({ gone: 5000, seenEver: false, label: 'HD Webcam', ...o });
  assert.equal(v(run(new Watch(), () => 17 + noise())), 'covered'); assert.equal(v(run(new Watch(), (x) => 14 + (x > 30 ? 20 : 0) + noise())), 'dark');
  const card = (x, y) => (x > 14 && x < 34 && y > 8 && y < 18 ? 210 : 40); assert.equal(v(run(new Watch(), card), { label: 'Camo' }), 'placeholder'); assert.equal(v(run(new Watch(), card)), 'frozen');
  assert.equal(v(run(new Watch(), card), { gone: 100, seenEver: true, label: 'Camo' }), 'on'); const room = (x, y) => 90 + x + y * 2 + noise() * 2; assert.equal(v(run(new Watch(), room)), 'nobody'); assert.equal(v(run(new Watch(), room, 20), { gone: 900 }), 'looking'); assert.equal(v(run(new Watch(), room, 20), { gone: 900, seenEver: true }), 'nobody');
});
test('a camera whose picture does not change for a few frames is not called frozen', () => { const w = run(new Watch(), (x) => 60 + x * 2, 8); assert.notEqual(w.verdict({ gone: 1000, seenEver: true, label: 'x' }), 'frozen'); });
test('advice', () => {
  const kp = new Float32Array(51), at = (cx, sh) => { kp[3] = cx - sh / 2; kp[6] = cx + sh / 2; return kp; }, w = run(new Watch(), () => 120), seen = { hands: true, knees: true, feet: true }, t = (o) => tips({ kp, aspect: 16 / 9, seen, watch: w, ...o });
  at(.89, .2); assert.deepEqual(t(), []); assert.deepEqual(t({ others: 1 }), ['crowd']); assert.deepEqual(t({ seen: { feet: false } }), ['feet']); at(.89, .05); assert.deepEqual(t(), ['far']); at(.2, .2); assert.deepEqual(t(), ['edge']); at(.89, .5); assert.deepEqual(t({ seen: { feet: false } }), ['near']);
  at(.89, .2); assert.deepEqual(t({ watch: run(new Watch(), () => 60, 60, 66) }), ['slow']); assert.deepEqual(t({ watch: run(new Watch(), () => 40) }), ['dim']);
});
/** A pretend Windows: cameras that can be unplugged, be busy, be refused. */
function world(cams, o = {}) {
  const w = { cams, perm: o.perm || 'granted', open: 0, live: [], asked: [], fail: null, hear: [] };
  const track = (c) => { const t = { label: c.label, readyState: 'live', stop() { if (t.readyState === 'live') { w.open--; t.readyState = 'ended'; } }, getSettings: () => ({ deviceId: c.deviceId, width: 1280, height: 720, frameRate: t.fps }), getCapabilities: () => ({ frameRate: { max: c.max || 30 } }), async applyConstraints(q) { w.asked.push(q); if (q.frameRate.min > (c.max || 30)) throw Object.assign(new Error('no'), { name: 'OverconstrainedError' }); t.fps = q.frameRate.max || q.frameRate.ideal; }, fps: 30, die() { t.stop(); t.onended?.(); } }; w.open++; w.live.push(t); return t; };
  w.media = {
    enumerateDevices: async () => w.cams.map(c => ({ kind: 'videoinput', deviceId: w.perm === 'granted' ? c.deviceId : '', label: w.perm === 'granted' ? c.label : '' })).concat({ kind: 'audioinput', label: 'mic', deviceId: 'm' }),
    getUserMedia: async ({ video }) => { await wait(2); if (w.fail) throw Object.assign(new Error(w.failText || ''), { name: w.fail }); w.perm = 'granted'; const id = video.deviceId?.exact, c = id ? w.cams.find(x => x.deviceId === id) : w.cams[0]; if (!c) throw Object.assign(new Error(), { name: id ? 'OverconstrainedError' : 'NotFoundError' }); const t = track(c); return { getTracks: () => [t], getVideoTracks: () => [t] }; },
    addEventListener: (_, f) => w.hear.push(f), removeEventListener: (_, f) => { w.hear = w.hear.filter(x => x !== f); }
  };
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { mediaDevices: w.media, permissions: { query: async () => { if (o.noQuery) throw new Error('no'); return { state: w.perm }; } } } }); w.changed = () => w.hear.forEach(f => f()); return w;
}
const make = (store = { label: '' }) => { const c = new Camera({ wanted: () => store.label, remember: l => { store.label = l; } }), ids = []; c.on('state', s => ids.push(s)); return { c, ids, store }; };
const A = { label: 'HD Webcam', deviceId: 'a' }, B = { label: 'Camo', deviceId: 'b' };
test('first time: names are hidden, asks once, then takes the real webcam and remembers it', async () => { const w = world([B, A], { perm: 'prompt' }), { c, ids, store } = make(); assert.equal(await c.open(), true); assert.equal(c.track.label, 'HD Webcam'); assert.equal(store.label, 'HD Webcam'); assert.deepEqual(ids, ['asking', 'starting']); assert.equal(w.open, 1); c.close(); assert.equal(w.open, 0); assert.equal(c.stream, null); assert.equal(w.hear.length, 0); });
test('the player\'s own choice is opened and remembered', async () => { world([A, B]); const { c, store } = make({ label: 'Camo' }); await c.open({ deviceId: 'a' }); assert.equal(c.track.label, 'HD Webcam'); assert.equal(store.label, 'HD Webcam'); c.close(); });
test('a missing favourite falls back without being forgotten', async () => { world([A]); const { c, store } = make({ label: 'Camo' }); await c.open(); assert.equal(c.track.label, 'HD Webcam'); assert.equal(store.label, 'Camo'); c.close(); });
test('60 pictures a second when offered, 30 in the dark', async () => { const w = world([{ ...B, max: 60 }]), { c } = make(); await c.open(); assert.equal(c.track.fps, 60); assert.equal(await c.brighter(), true); assert.equal(c.track.fps, 30); assert.equal(await c.brighter(), false); c.close(); assert.ok(w.asked[0].height.min >= 480); });
test('unplugged and back: carries on by itself, does not jump to another camera', async () => {
  const w = world([A, B]), { c, ids } = make(); await c.open({ deviceId: 'b' }); assert.equal(c.other().label, 'HD Webcam'); w.cams = [A]; w.live[0].die(); assert.equal(c.id, 'lost'); w.changed(); await wait(450); assert.equal(c.id, 'lost'); assert.equal(w.open, 0); w.cams = [A, B]; w.changed(); await wait(450); assert.equal(c.track.label, 'Camo'); assert.equal(ids.at(-1), 'starting'); assert.equal(w.open, 1); c.close(); assert.equal(w.open, 0);
});
test('busy, refused, blocked by Windows, none at all', async () => {
  const w = world([B]), go = async (f, m = '') => { w.fail = f; w.failText = m; const { c } = make(); const ok = await c.open(), id = c.id; c.close(); assert.equal(ok, false); return id; };
  assert.equal(await go('NotReadableError'), 'busy'); assert.equal(await go('NotAllowedError'), 'denied'); assert.equal(await go('NotAllowedError', 'Permission denied by system'), 'blocked'); w.fail = null; w.cams = []; const { c } = make(); assert.equal(await c.open(), false); assert.equal(c.id, 'nocamera'); w.cams = [B]; w.changed(); await wait(450); assert.equal(c.id, 'starting'); c.close(); assert.equal(w.open, 0);
});
test('closed while it was still opening: nothing stays on', async () => { const w = world([B]), { c } = make(), p = c.open(); await wait(1); c.close(); assert.equal(await p, false); await wait(20); assert.equal(w.open, 0); assert.equal(c.id, 'off'); });
test('opening twice leaves one camera on', async () => { const w = world([A, B]), { c } = make(); await Promise.all([c.open({ deviceId: 'a' }), c.open({ deviceId: 'b' })]); await wait(20); assert.equal(w.open, 1); assert.equal(c.track.label, 'Camo'); c.close(); });
for (const gap of [33, 16.7]) test(`close looks on other threads give the same numbers, ${gap} ms between pictures`, async () => {
  const nets = loadNets(); if (!nets.limb) return; const w = 640, h = 360, Y = new Uint8Array(w * h), U = new Uint8Array(w * h / 4).fill(120), V = new Uint8Array(w * h / 4).fill(136), im = { format: 'I420', w, h, planes: [{ data: Y, stride: w }, { data: U, stride: w / 2 }, { data: V, stride: w / 2 }] };
  const a = await Tracker.create(nets), far = await Limb.create(nets.limb), b = await Tracker.create(nets, { helper: { run: async (v) => { const q = v.slice(); await null; return far.run(q); } } }), roi = { x: 320, y: 180, s: 330 };
  for (const t of [a, b]) { t.roi = { ...roi }; t.pose = ((f) => function (r) { f.call(this, r); return .9; })(t.pose); }                                                                 // a drawn stick man need not convince the network
  for (let n = 0; n < 5; n++) { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) Y[y * w + x] = 90 + 40 * Math.sin(x / 9 + n) * Math.cos(y / 13) + (Math.hypot(x - 320, y - 70) < 25 || Math.abs(x - 320) < 32 && y > 95 && y < 200 || Math.abs(Math.abs(x - 320) - 18) < 10 && y >= 200 && y < 330 ? 70 : 0); a.load(im); b.load(im); const p = a.push(null, n * gap), q = await b.pushFast(n * gap); assert.deepEqual([...p.kp], [...q.kp]); assert.equal(p.ok, q.ok); }
});
test('the tip of a stick: whose hand it is in, how sure, and a wider look only for hands that hold one', async () => {
  const nets = loadNets(); if (!nets.limb) return; const T = await Tracker.create(nets); T.hold('I420', 640, 360); T.S = 100; T.limb.header.cal.tip = { a: 1, b: 0 };
  const K = 9, r = (x, y, c) => { const o = new Float32Array(K * 4); for (let j = 0; j < K; j++) { o[j * 2] = o[(K + j) * 2] = .5; o[j * 2 + 1] = o[(K + j) * 2 + 1] = .95; } o[16] = x; o[(K + 8) * 2] = y; o[17] = o[(K + 8) * 2 + 1] = c; return o; };
  const see = (l, m) => { T.place(0, { x: 220, y: 200, s: 120 }, l); T.place(1, { x: 420, y: 200, s: 120 }, m); T.ahead(true); T.t = 0; return T.report(0, true).tip; };
  let z; for (let n = 0; n < 30; n++) z = see(r(.9, .8, .95), r(.9, .8, .02));                                                                      // the left hand holds a stick, the right one is empty. The network sees every limb as a left one
  assert.ok(Math.abs(z[0] - (640 - 268) / 360) < 1e-5 && Math.abs(z[1] - 236 / 360) < 1e-5, 'mirrored like the joints'); assert.ok(z[2] > .8 && z[5] < .05, `${z[2]} ${z[5]}`); assert.ok(Math.abs(z[3] - (640 - 372) / 360) < 1e-5, 'the other hand is looked at in a mirror');
  assert.ok(T.wide[0]); let n = 0, m = 28; for (let i = 0; i < m; i++) { see(r(.9, .8, .95), r(.9, .8, .02)); n += T.wide[1]; } assert.ok(n >= 1 && n <= 4, `an empty hand gets the wide look now and then: ${n} of ${m}`);
  for (let i = 0; i < 40; i++) z = see(r(.9, .8, .95), r(.9, .8, .95)); assert.ok(T.wide[1] && z[5] > .8, 'somebody has picked one up');
  T.S = 30; z = see(r(.9, .8, .95), r(.9, .8, .95)); assert.equal(z[2], 0, 'no stick is that long'); assert.equal(T.report(0, false).tip[2], 0); delete T.limb.header.cal.tip; T.S = 100; z = see(r(.9, .8, .95), r(.9, .8, .95)); assert.equal(z[2], 0, 'a network without that measure says nothing');
});
/** A wall with pictures on it, seen by a camera at (x, y) with zoom z, and somebody waving in front. */
const scene = (x, y, z, wave = 0, noise = 1.5, light = 1) => { const [w, h] = Mover.size(1280, 720), o = new Float32Array(w * h), wall = (a, b) => 110 + 45 * Math.sin(a * 9 + 2 * Math.sin(b * 5)) + 35 * Math.cos(b * 13 + a * 4) + 25 * Math.sin((a + b) * 23); for (let j = 0, k = 0; j < h; j++) for (let i = 0; i < w; i++, k++) { const u = (i + .5 - w / 2) / h, v = (j + .5 - h / 2) / h; o[k] = (Math.hypot(u - wave, v) < .16 ? 200 + 40 * Math.sin((u - wave) * 60) : wall(u / z + x, v / z + y)) * light + (Math.random() - .5) * 2 * noise; } return [o, w, h]; };
test('a camera that stands still never moves, whatever people and lamps do', () => {
  const m = new Mover(); for (let i = 0; i < 150; i++) { const r = m.see(...scene(0, 0, 1, .35 * Math.sin(i / 4), 2, 1 + .15 * Math.sin(i / 20)), i % 2 ? null : [.6, .2, 1.2, .9], i ? 16.7 : 0); assert.deepEqual([...r], [0, 0, 0], 'picture ' + i); }
});
test('turning and zooming are measured, at 30 and 60 pictures a second', () => {
  for (const fps of [30, 60]) for (const [vx, vy, vz] of [[.8, 0, 0], [0, -.5, 0], [1.6, .6, 0], [0, 0, .25], [.3, 0, -.2]]) {
    const m = new Mover(); let x = 0, y = 0, z = 1, late = null, sx = 0, sz = 0, tx = 0, tz = 0; for (let i = 0; i < fps * .8; i++) { const go = i >= 5; if (go) { x -= vx / fps / z; y -= vy / fps / z; z *= 1 + vz / fps; } const r = m.see(...scene(x, y, z, .2 * Math.sin(i / 3)), null, i ? 1000 / fps : 0); if (!go) assert.deepEqual([...r], [0, 0, 0]); else if (Math.hypot(...r)) { late ??= (i - 5) * 1000 / fps; sx += Math.hypot(r[0], r[1]); sz += r[2]; tx += Math.hypot(vx, vy) / fps; tz += vz / fps; } }
    const say = `${fps} fps ${[vx, vy, vz]}: noticed after ${late?.toFixed(0)} ms, shift ${sx.toFixed(3)} of ${tx.toFixed(3)}, zoom ${sz.toFixed(3)} of ${tz.toFixed(3)}`; assert.ok(late !== null && late <= 130, say); if (tx) assert.ok(Math.abs(sx / tx - 1) < .08, say); if (tz) assert.ok(Math.abs(sz / tz - 1) < .12, say);
  }
});
test('Steady puts joints back; a still camera changes nothing to the last bit', () => {
  const st = new Steady(), kp = Float32Array.from({ length: 51 }, (_, i) => i % 3 === 2 ? .9 : .3 + i / 70), f = { kp, w: 1280, h: 720, move: new Float32Array(3) }; assert.deepEqual([...st.push(f)], [...kp]); const moved = kp.slice(), c = 1280 / 720 / 2;
  for (const mv of [[.05, -.02, 0], [0, 0, .1], [-.03, .04, -.05]]) { for (let i = 0; i < 51; i += 3) { moved[i] = c + (moved[i] - c) * (1 + mv[2]) + mv[0]; moved[i + 1] = .5 + (moved[i + 1] - .5) * (1 + mv[2]) + mv[1]; } const o = st.push({ ...f, kp: moved, move: Float32Array.from(mv) }); for (let i = 0; i < 51; i++) assert.ok(Math.abs(o[i] - kp[i]) < 1e-5, `${i}: ${o[i]} ${kp[i]}`); }
});
test('a camera that follows the player is named; one knock is not', () => {
  const kp = new Float32Array(51); kp[3] = .8; kp[6] = 1; const w = run(new Watch(), () => 120), seen = { feet: true }, t = (label) => tips({ kp, aspect: 16 / 9, seen, watch: w, label }); for (let i = 0; i < 10; i++) w.sway(true, 33); assert.deepEqual(t('Camo'), []); for (let i = 0; i < 20; i++) w.sway(true, 33);
  assert.deepEqual(t('OBSBOT Tiny 2 Lite StreamCamera'), ['follow']); assert.deepEqual(t('Camo'), ['moving']); assert.match(TIPS.follow, /Switch off tracking.*OBSBOT/); for (let i = 0; i < 400; i++) w.sway(false, 33); assert.deepEqual(t('Camo'), []);
});
