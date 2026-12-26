import test from 'node:test';
import assert from 'node:assert/strict';
import { createInput, TapTest, AutoCalibrator, robustOffset, offsetsFrom, RolloverTest, KEYBOARD_PRESETS } from '../src/input/index.js';
import { HidLayout } from '../src/input/hid-layout.js';
import { ReportClock } from '../src/input/ticker.js';
import { WhammyAxis, TiltTracker } from '../src/input/axes.js';
import { Guitar, PADS, HIDS, PadHost, HidHost, HidDeviceFake, Player, fakeSettings, rng, randomPad, randomBlob } from './input-fakes.js';

/** Virtual-time rig: polls at an irregular 1.4-3 ms like the real ticker. */
function rig({ settings = fakeSettings(), hid = null, seed = 7 } = {}) {
  const T = { now: 1000 }, clock = () => T.now, host = new PadHost(clock), r = rng(seed), listeners = {}, win = { addEventListener: (t, f) => (listeners[t] ??= []).push(f), removeEventListener() { }, document: { addEventListener() { }, removeEventListener() { }, hidden: false } };
  const input = createInput({ navigator: { getGamepads: host.getGamepads, hid, userAgent: 'test' }, window: win, settings, now: clock, ticker: false }), events = [], devs = [], hids = [];
  input.on('input', e => events.push({ ...e, seen: T.now })); input.on('device', e => devs.push(e)); input.start();
  const run = (ms, each) => { const end = T.now + ms; while (T.now < end) { T.now += 1.4 + r() * 1.6; for (const h of hids) while (h.next <= T.now) { h.d.fire(h.next); h.next += h.d.spec.rate || 1; } input.poll(T.now); if (each?.(T.now)) return true; } return false; };
  const key = (code, down, o = {}) => { const e = { code, timeStamp: T.now, repeat: false, prevented: false, preventDefault() { this.prevented = true; }, target: { tagName: 'BODY' }, shiftKey: false, ...o }; for (const f of listeners[down ? 'keydown' : 'keyup'] || []) f(e); return e; };
  return { T, host, input, events, devs, run, settings, hids, key, blur: () => listeners.blur.forEach(f => f()), addHid: (d) => hids.push({ d, next: T.now }), of: (type, p = 0) => events.filter(e => e.type === type && e.player === p), clear: () => events.length = 0 };
}
function learn(R, key, g, wiring, opts = {}) {
  const w = R.input.beginMapping(key), rejects = []; w.on('reject', e => rejects.push(e.code)); const p = new Player(g, w, { glideStrum: wiring.glideStrum, ...opts });
  const ok = R.run(90000, (t) => p.step(t)); assert.ok(ok, `wizard finished (stuck at ${w.view.state}/${w.view.step}: ${JSON.stringify(w.view.error)} ${JSON.stringify(w.controls)})`); return { w, rejects };
}
/** Plays a fixed riff on the physical guitar and checks that exactly those events come out. */
function verifyPlay(R, g, { glideStrum = false, whammy = true, tilt = true, buttons = ['star', 'power', 'pause'] } = {}) {
  R.run(400); R.clear(); let t = R.T.now + 50; const want = [], bar = (dir, at) => { if (glideStrum) g.glide('bar', 0, dir, at, 12).glide('bar', dir, 0, at + 30, 12); else g.strum(dir, at, 34); };
  for (let i = 0; i < 28; i++) { const l = i % 5, dir = i & 1 ? 1 : -1; g.fret(l, t, 60); bar(dir, t + 12); want.push({ t: t + 12, dir, mask: 1 << l }); t += 71.4; }
  for (let i = 0; i < 6; i++) { const a = i % 4; g.at(t, x => x.f[a] = 1).at(t + 4, x => x.f[a + 1] = 1).at(t + 90, x => { x.f[a] = 0; x.f[a + 1] = 0; }); bar(1, t + 10); want.push({ t: t + 10, dir: 1, mask: 3 << a }); t += 160; }
  R.run(t - R.T.now + 100);
  const strums = R.of('strum'); assert.equal(strums.length, want.length, `strum count (${strums.map(s => s.dir).join()})`);
  let mask = 0, k = 0; for (const e of R.events) { if (e.type === 'fret') mask = e.mask; if (e.type === 'strum') { assert.equal(e.dir, want[k].dir, `strum ${k} direction`); assert.equal(mask, want[k].mask, `strum ${k} mask`); k++; } }
  const err = strums.map((e, i) => e.time - want[i].t); assert.ok(Math.max(...err.map(Math.abs)) <= (glideStrum ? 12 : 8.5), `strum timing ${Math.max(...err)} ${Math.min(...err)}`);
  assert.equal(R.input.held[0], 0, 'nothing stuck'); const last = R.events.map(e => e.time); assert.ok(last.every((x, i) => !i || x >= last[i - 1] - 6), 'times in order');
  if (whammy) { R.clear(); const a = R.T.now + 50; g.glide('w', 0, 1, a, 120).glide('w', 1, 0, a + 200, 120); R.run(180 + 50); assert.ok(R.input.whammy[0] > .9, `whammy full ${R.input.whammy[0]}`); R.run(400); assert.ok(R.input.whammy[0] < .05, `whammy back ${R.input.whammy[0]}`); assert.equal(R.of('strum').length, 0); assert.equal(R.of('star').length, 0, 'whammy is not star'); }
  if (tilt) { R.clear(); const a = R.T.now + 50; g.glide('t', 0, 1, a, 250); R.run(600); assert.equal(R.of('star').length, 1, 'tilt fires star once'); assert.ok(R.input.tiltActive[0]); g.glide('t', 1, 0, R.T.now + 10, 250); R.run(900); assert.equal(R.of('star').length, 1); assert.ok(!R.input.tiltActive[0]); }
  for (const b of buttons) { R.clear(); g.tap(b, R.T.now + 30, 80); R.run(250); assert.equal(R.of(b).length, 1, `${b} button`); assert.equal(R.of('strum').length, 0); }
  return err;
}
const spread = (e) => `avg ${(e.reduce((a, b) => a + b, 0) / e.length).toFixed(2)} max ${Math.max(...e.map(Math.abs)).toFixed(2)} ms`;

const PAD_CASES = [['xinput', { offer: true }], ['hatStrum', { offer: true }], ['axisStrum', {}], ['rockBand', { offer: true }], ['springy', {}], ['stepped', { play: { buttons: ['star', 'pause'] }, skip: ['power'] }]];
for (const [name, o] of PAD_CASES) for (const seed of [1, 2, 3]) test(`learn and play: ${name} #${seed}`, (t) => {
  const R = rig({ seed: seed + 10 }), g = new Guitar(seed), wire = PADS[name]; R.host.plug(0, wire, g); R.run(200); const key = R.input.devices.find(d => d.transport === 'gamepad').key;
  const { w } = learn(R, key, g, wire, { skip: o.skip }); assert.equal(!!w.profile, !!o.offer, 'known layout offered'); assert.ok(R.input.devices.find(d => d.key === key).mapped);
  const err = verifyPlay(R, g, { glideStrum: wire.glideStrum, ...o.play }); t.diagnostic(`${name}: strum timestamp error ${spread(err)}`);
  // The mapping survives a restart of the game.
  const R2 = rig({ settings: fakeSettings({ deviceMaps: JSON.parse(JSON.stringify(R.settings.v.deviceMaps)) }) }), g2 = new Guitar(seed + 50); R2.host.plug(0, wire, g2); R2.run(900); verifyPlay(R2, g2, { glideStrum: wire.glideStrum, ...o.play });
});

for (const first of [-1, 1]) test(`Stage Tour guitar on macOS plays by itself, also when the ${first < 0 ? 'up' : 'down'} strum is the first thing the hat ever does, and again after it was pulled out`, () => {
  const R = rig({ seed: 5 }), g = new Guitar(5), wire = PADS.stageTourMac, o = { tilt: false }; R.host.plug(0, wire, g); R.run(300); const d = R.input.devices.find(d => d.transport === 'gamepad'); assert.equal(d.guess.id, 'stage-tour-switch'); assert.ok(!d.needsMapping);
  assert.equal(R.of('strum').length + R.of('nav').length, 0, 'an untouched hat at 0 is no strum'); g.strum(first, R.T.now + 20); R.run(200); assert.deepEqual(R.of('strum').map(e => e.dir), [first]); verifyPlay(R, g, o);
  R.host.unplug(0); R.run(300); assert.ok(!R.input.devices.find(x => x.key === d.key).connected); g.strummed = false; R.host.plug(0, wire, g); R.run(300); R.clear(); g.strum(first, R.T.now + 20); R.run(200); assert.deepEqual(R.of('strum').map(e => e.dir), [first]); verifyPlay(R, g, o);
});
test('Stage Tour guitar on macOS: the wizard learns a hat that reads 0 until the first strum', () => {
  const R = rig({ seed: 6 }), g = new Guitar(6), wire = PADS.stageTourMac; R.host.plug(0, wire, g); R.run(200); const key = R.input.devices.find(d => d.transport === 'gamepad').key, w = R.input.beginMapping(key); until(R, w, 'offer'); w.reject(); until(R, w, 'listen', 'green');
  for (let l = 0; l < 5; l++) { g.fret(l, R.T.now + 200); R.run(700); } assert.equal(w.view.step, 'strumUp'); g.strum(-1, R.T.now + 200); R.run(700); assert.equal(w.view.step, 'strumDown', 'one strum is enough'); g.strum(1, R.T.now + 200); R.run(700); assert.equal(w.view.step, 'whammy');
  assert.equal(w.controls.strumUp[0].t, 'v'); assert.ok(Math.abs(w.controls.strumUp[0].at[0] + 1) < .01); assert.ok(Math.abs(w.controls.strumDown[0].at[0] - 1 / 7) < .01);
});

const HID_CASES = [['switchStyle', {}], ['packed', {}], ['riffmaster', { exact: true }], ['onChange', {}]];
for (const [name, o] of HID_CASES) for (const seed of [1, 2]) test(`learn and play over WebHID: ${name} #${seed}`, async (t) => {
  const hid = new HidHost(), g = new Guitar(seed), dev = new HidDeviceFake(HIDS[name], g), R = rig({ hid, seed }); hid.present.push(dev); await Promise.resolve();
  const view = await R.input.requestHid(); assert.ok(view, 'opened'); R.addHid(dev); R.run(150);
  const { w } = learn(R, view.key, g, HIDS[name]); assert.equal(!!w.profile, !!o.exact); const err = verifyPlay(R, g); t.diagnostic(`${name}: strum timestamp error ${spread(err)}`);
  const hid2 = new HidHost(), g2 = new Guitar(9), dev2 = new HidDeviceFake(HIDS[name], g2), R2 = rig({ hid: hid2, settings: fakeSettings({ deviceMaps: JSON.parse(JSON.stringify(R.settings.v.deviceMaps)) }) }); assert.equal(R2.input.pendingHid.length, 1); hid2.plug(dev2); await new Promise(r => setTimeout(r, 5)); R2.addHid(dev2); R2.run(500); assert.equal(R2.input.pendingHid.length, 0); verifyPlay(R2, g2);
});

// ---- a confused player -------------------------------------------------------------------------------------------------------------------
const plugged = (name, seed = 1, o = {}) => { const R = rig({ seed: seed + 20, ...o }), g = new Guitar(seed); R.host.plug(0, PADS[name], g); R.run(300); return { R, g, key: R.input.devices.find(d => d.transport === 'gamepad').key }; };
const until = (R, w, state, step, ms = 8000) => assert.ok(R.run(ms, () => w.view.state === state && (!step || w.view.step === step)), `reach ${state}/${step}, at ${w.view.state}/${w.view.step}`);

test('wizard: used frets, chords, holds, back, restart, unplug and cancel', () => {
  const { R, g, key } = plugged('axisStrum'), w = R.input.beginMapping(key), rejects = []; w.on('reject', e => rejects.push(e.code)); let done = 0; w.on('done', () => done++);
  until(R, w, 'listen', 'green'); g.fret(0, R.T.now + 160, 35); until(R, w, 'listen', 'red', 900);
  g.fret(0, R.T.now + 300); R.run(700); assert.equal(w.view.step, 'red'); assert.deepEqual(rejects, ['used']); assert.match(w.view.error.text, /GREEN/);
  // Red and yellow together: ambiguous now, sorted out when yellow is pressed alone.
  g.at(R.T.now + 200, x => x.f[1] = x.f[2] = 1).at(R.T.now + 340, x => x.f[1] = x.f[2] = 0); until(R, w, 'listen', 'yellow', 1500); g.fret(2, R.T.now + 300); until(R, w, 'listen', 'blue', 1500);
  assert.equal(w.controls.red[0].i, 2); assert.equal(w.controls.yellow[0].i, 9);
  // Hold red = back one step, hold green = skip.
  g.fret(1, R.T.now + 200, 1700); until(R, w, 'listen', 'yellow', 3000); R.run(600); g.fret(2, R.T.now + 200); until(R, w, 'listen', 'blue', 1500);
  R.run(300); g.fret(0, R.T.now + 50, 1700); R.run(700); assert.equal(w.hold.action, 'skip'); assert.ok(w.hold.progress > .1 && w.hold.progress < 1); until(R, w, 'listen', 'orange', 1500); assert.ok(w.view.steps[3].status === 'skipped');
  // Dongle pulled in the middle: it resumes on the same step.
  R.host.unplug(0); R.run(50); assert.equal(w.view.state, 'lost'); R.run(2000); g.f = [0, 0, 0, 0, 0]; R.host.plug(0, PADS.axisStrum, g); until(R, w, 'listen', 'orange', 4000); assert.equal(w.controls.green[0].i, 7);
  assert.equal(R.of('fret').length + R.of('strum').length + R.of('nav').length, 0, 'the device being mapped sends nothing to the game');
  w.restart(); until(R, w, 'listen', 'green'); assert.deepEqual(w.controls, {}); w.cancel(); assert.equal(R.input.wizard, null); assert.equal(done, 0); assert.ok(!R.input.devices.find(d => d.key === key).mapped);
});
test('wizard: green still held from the menu, and a guitar that wakes up during the baseline', () => {
  const { R, g, key } = plugged('hatStrum'); g.fret(0, R.T.now + 5, 420); R.run(60); const { w } = learn(R, key, g, PADS.hatStrum); assert.equal(w.controls.green[0].i, 1); verifyPlay(R, g);
});
test('wizard: wrong guess refused, then learned by hand', () => {
  const { R, g, key } = plugged('hatStrum'), odd = { ...PADS.hatStrum, wire: (x) => { const r = PADS.hatStrum.wire(x), b = r.buttons; [b[0], b[7]] = [0, b[0]]; return r; } }; R.host.plug(0, odd, g); const w = R.input.beginMapping(key), p = new Player(g, w); let refused = false;
  assert.ok(R.run(60000, (t) => { if (w.view.state === 'offer' && !refused && t > p.busyUntil) { refused = true; g.fret(1, t + 300, 1600); p.busyUntil = t + 2200; p.did = ''; return false; } return p.step(t); }), 'done'); assert.ok(refused); assert.equal(w.controls.blue[0].i, 7); verifyPlay(R, g);
});
test('wizard: relearn one control only, keep the rest', () => {
  const { R, g, key } = plugged('axisStrum'); learn(R, key, g, PADS.axisStrum); const before = JSON.stringify(R.settings.v.deviceMaps[key].controls.green), w = R.input.beginMapping(key, { only: ['tilt'] }), p = new Player(g, w);
  assert.equal(w.view.steps.length, 1); assert.ok(R.run(20000, t => p.step(t))); assert.equal(JSON.stringify(R.settings.v.deviceMaps[key].controls.green), before); verifyPlay(R, g);
});
test('wizard: guitar jostled the whole time (tilt sensor wandering)', () => { for (let s = 1; s <= 8; s++) { const { R, g, key } = plugged('axisStrum', s); learn(R, key, g, PADS.axisStrum, { shaky: .45 }); verifyPlay(R, g); } });
test('wizard: 40 players per layout', () => {
  for (const [name, o] of PAD_CASES) for (let s = 100; s < 140; s++) { const { R, g, key } = plugged(name, s), w = R.input.beginMapping(key), p = new Player(g, w, { glideStrum: PADS[name].glideStrum, skip: o.skip }); assert.ok(R.run(90000, t => p.step(t)), `${name} ${s} ${w.view.state} ${w.view.step}`); verifyPlay(R, g, { glideStrum: PADS[name].glideStrum, ...o.play }); }
});

// ---- strum bar ---------------------------------------------------------------------------------------------------------------------------
function chatter(R, g, { rate = 14, n = 60, bounce = 0, recoil = 0, single = false }) {
  const step = 1000 / rate; let t = R.T.now + 50; const T0 = [];
  for (let i = 0; i < n; i++, t += step) { const dir = single ? 1 : i & 1 ? 1 : -1, k = dir > 0 ? 'down' : 'up', o = dir > 0 ? 'up' : 'down', hold = Math.min(45, step * .55); T0.push([t, dir]); g.at(t, x => x[k] = 1).at(t + hold, x => x[k] = 0); for (let b = 0; b < bounce; b++) g.at(t + 2 + b * 4, x => x[k] = 0).at(t + 4 + b * 4, x => x[k] = 1).at(t + hold + 2 + b * 5, x => x[k] = 1).at(t + hold + 4.5 + b * 5, x => x[k] = 0); if (recoil) g.at(t + hold + 6, x => x[o] = 1).at(t + hold + 6 + recoil, x => x[o] = 0); }
  R.clear(); R.run(n * step + 300); return { want: T0, got: R.of('strum') };
}
for (const [name, o] of [['14/s alternate', {}], ['20/s alternate', { rate: 20 }], ['10/s one direction', { rate: 10, single: true }], ['14/s alternate with contact bounce', { bounce: 2 }], ['12/s one direction with contact bounce', { rate: 12, single: true, bounce: 2 }]]) test(`strum: ${name}`, () => {
  const { R, g } = plugged('xinput'), hz = 1000; R.host.period = 1000 / hz; const { want, got } = chatter(R, g, o); assert.equal(got.length, want.length); got.forEach((e, i) => { assert.equal(e.dir, want[i][1]); assert.ok(Math.abs(e.time - want[i][0]) < 6); });
});
test('strum: bar that springs past its centre is recognised after a few strokes', () => {
  const { R, g } = plugged('xinput'); R.host.period = 1; const { got } = chatter(R, g, { rate: 5, n: 40, single: true, recoil: 9 }); const ghosts = got.filter(e => e.dir < 0).length; assert.ok(ghosts <= 4, `${ghosts} ghosts before it was caught`); assert.equal(got.filter(e => e.dir > 0).length, 40);
  const fast = chatter(R, g, { rate: 14, n: 40 }); assert.equal(fast.got.length, 40, 'fast alternate strumming still intact afterwards');
});
test('chord pressed within 5 ms and strummed 1 ms later arrives as one chord', () => {
  const { R, g } = plugged('xinput'); for (let k = 0; k < 40; k++) { R.clear(); const t = R.T.now + 20 + k * .37; g.at(t, x => x.f[0] = 1).at(t + 2.2, x => x.f[2] = 1).at(t + 4.8, x => x.f[4] = 1); g.strum(1, t + 5.8, 40); g.at(t + 60, x => x.f = [0, 0, 0, 0, 0]); R.run(110); const s = R.events.findIndex(e => e.type === 'strum'), m = R.events.slice(0, s).filter(e => e.type === 'fret').at(-1).mask; assert.equal(m, 0b10101); assert.ok(R.events.filter(e => e.type === 'fret' && e.down).every(e => Math.abs(e.time - t) < 9.5)); }
});
test('browser without usable pad timestamps', () => { const { R, g } = plugged('xinput'); R.host.slots[0].frozenStamp = true; const { want, got } = chatter(R, g, {}); assert.equal(got.length, want.length); assert.ok(Math.max(...got.map((e, i) => Math.abs(e.time - want[i][0]))) < 8); });

// ---- several devices ---------------------------------------------------------------------------------------------------------------------
test('Steam: the same guitar as a virtual Xbox pad fires once and warns', () => {
  const R = rig(), g = new Guitar(3), warn = []; R.input.on('warning', w => warn.push(w.id)); R.host.plug(0, PADS.hatStrum, g); const late = new Guitar(4); R.host.plug(1, PADS.xinput, late); R.run(200);
  let t = R.T.now + 50; for (let i = 0; i < 20; i++, t += 160) { const l = i % 5; for (const [x, d] of [[g, 0], [late, 6]]) { x.fret(l, t + d, 90); x.strum(i & 1 ? 1 : -1, t + 20 + d, 45); } } R.clear(); R.run(20 * 160 + 200);
  assert.equal(R.of('strum').length, 20); assert.equal(R.of('fret').filter(e => e.down).length, 20); assert.equal(R.of('nav').filter(e => !e.repeat).length, 40); assert.ok(warn.includes('steam-doubled')); assert.equal(R.input.devices.filter(d => d.shadowOf).length, 1);
});
test('Steam desktop layout typing keys next to the pad', () => {
  const { R, g } = plugged('hatStrum'), warn = []; R.input.on('warning', w => warn.push(w.id)); let t = R.T.now + 50; for (let i = 0; i < 12; i++, t += 200) g.fret(0, t, 80); const n0 = R.T.now; let k = 0; R.run(2600, (now) => { const i = Math.floor((now - n0 - 58) / 200); if (i >= k && k < 12) { R.key('Enter', true); R.key('Enter', false); k++; } }); assert.ok(warn.includes('steam-desktop'));
  R.clear(); g.fret(0, R.T.now + 20, 80); R.run(40); R.key('Enter', true); R.key('Enter', false); R.run(100); assert.equal(R.of('strum').length, 0);
});
test('two guitars, two players; one guitar plays for player 0 wherever it sits', () => {
  const R = rig(), a = new Guitar(1), b = new Guitar(2); R.host.plug(0, PADS.xinput, a); R.host.plug(2, PADS.xinput, b); R.run(100); b.fret(1, R.T.now + 10); R.run(200); assert.equal(R.of('fret', 0).length, 2); assert.equal(R.input.devices.filter(d => d.transport === 'gamepad').map(d => d.key).join(), 'gp:xinput,gp:xinput#2');
  R.input.setPlayerCount(2); R.clear(); a.fret(0, R.T.now + 10); b.fret(4, R.T.now + 14); a.strum(1, R.T.now + 30); b.strum(1, R.T.now + 30); R.run(200); assert.equal(R.of('strum', 0).length, 1); assert.equal(R.of('strum', 1).length, 1, 'simultaneous strums of two players both count'); assert.deepEqual([...new Set(R.of('fret', 1).map(e => e.lane))], [0], 'used first = player 0');
  R.input.assign('gp:xinput', 0); R.clear(); a.fret(0, R.T.now + 10); R.run(200); assert.equal(R.of('fret', 0)[0].lane, 0);
});
test('hot plug: pulled dongle releases everything and reports the loss once', () => {
  const { R, g } = plugged('xinput'), lost = []; R.input.on('lost', e => lost.push(e)); g.at(R.T.now + 10, x => { x.f[0] = 1; x.f[1] = 1; }); g.strum(1, R.T.now + 20); g.glide('w', 0, 1, R.T.now + 10, 60); R.run(200); assert.equal(R.input.held[0], 3); assert.ok(R.input.whammy[0] > .5);
  R.host.unplug(0); R.run(30); assert.equal(R.input.held[0], 0); assert.equal(R.input.whammy[0], 0); assert.equal(lost.length, 1); assert.deepEqual([lost[0].player, lost[0].reason, lost[0].inUse], [0, 'unplugged', true]); assert.equal(R.input.status().state, 'none');
  g.f = [0, 0, 0, 0, 0]; g.w = 0; R.host.plug(1, PADS.xinput, g); R.run(50); assert.equal(R.devs.at(-1).type, 'returned'); R.clear(); g.fret(2, R.T.now + 10); R.run(150); assert.equal(R.of('fret').length, 2);
});
test('guitar switches itself off while the dongle stays plugged in', () => { const { R, g } = plugged('xinput'), lost = []; R.input.on('lost', e => lost.push(e.reason)); g.strum(1, R.T.now + 100); R.run(7000); const n = g.noise; g.noise = () => 0; R.run(4500); assert.deepEqual(lost, ['asleep']); assert.equal(R.input.status().state, 'asleep'); g.noise = n; R.run(200); assert.equal(R.input.status().state !== 'asleep', true); });
test('same guitar on Gamepad API and WebHID never fires twice', async () => {
  const hid = new HidHost(), g = new Guitar(5), dev = new HidDeviceFake(HIDS.riffmaster, g), R = rig({ hid }); R.host.plug(0, { ...PADS.hatStrum, id: 'PDP RiffMaster (Vendor: 0e6f Product: 0249)' }, new Guitar(6)); const g2 = R.host.slots[0].guitar; R.run(100); assert.ok(R.input.warnings.some(w => w.id === 'needs-hid'));
  hid.present.push(dev); await R.input.requestHid(); R.addHid(dev); R.run(100); assert.equal(R.input.devices.find(d => d.transport === 'gamepad').shadowOf, 'hid:0e6f:0249'); assert.ok(!R.input.warnings.some(w => w.id === 'needs-hid'));
  R.clear(); for (const [x, d] of [[g, 0], [g2, 3]]) { x.fret(0, R.T.now + 20 + d); x.strum(1, R.T.now + 30 + d); } R.run(250); assert.equal(R.of('strum').length, 1); assert.equal(R.of('fret').length, 2); hid.unplug(dev); R.run(50); assert.equal(R.input.devices.find(d => d.transport === 'gamepad').shadowOf, null);
});
test('HID: busy device, silent Switch-style device gets a handshake, picker filters', async () => {
  const hid = new HidHost(), R = rig({ hid }), dev = new HidDeviceFake({ ...HIDS.packed, vendorId: 0x57e, productId: 0x2099, collections: [{ ...HIDS.packed.collections[0], outputReports: [{ reportId: 0x80, items: [] }, { reportId: 1, items: [] }] }] }, new Guitar(1)); hid.present.push(dev); dev.failOpen = true; assert.equal(await R.input.requestHid(), null); assert.ok(R.input.warnings.some(w => w.id === 'hid-busy')); dev.failOpen = false; hid.present = [dev]; const v = await R.input.requestHid({ all: true }); assert.deepEqual(hid.lastFilters, []); assert.equal(v.key, 'hid:057e:2099');
  R.run(2500); for (let i = 0; i < 100 && dev.sent.length < 5; i++) await new Promise(r => setTimeout(r, 30)); assert.deepEqual(dev.sent.map(s => s[1]), [2, 3, 2, 4, 0]); R.run(2500); assert.ok(R.input.warnings.some(w => w.id === 'hid-silent')); await R.input.requestHid({ key: v.key }); assert.deepEqual(hid.lastFilters, [{ vendorId: 0x57e, productId: 0x2099 }]);
});

// ---- ordinary pads and keyboard ----------------------------------------------------------------------------------------------------------
test('ordinary gamepad: frets strum by themselves, a chord strums once, A confirms', () => {
  const { R, g, key } = plugged('gamepad'); assert.ok(R.input.setLayout(key, 'pad')); R.run(50); R.clear(); const t = R.T.now + 20; g.at(t, x => x.f[0] = 1).at(t + 9, x => x.f[1] = 1).at(t + 130, x => { x.f[0] = 0; x.f[1] = 0; }); g.fret(2, t + 300, 14); R.run(500); const s = R.of('strum'); assert.equal(s.length, 2); assert.ok(s.every(e => e.auto)); assert.ok(Math.abs(s[0].time - (t + 9)) < 6);
  const seq = R.events.filter(e => e.type === 'strum' || e.type === 'fret').map(e => e.type === 'strum' ? 'S' : e.down ? '+' + e.lane : '-' + e.lane).join(''); assert.equal(seq, '+0+1S-0-1+2S-2'); R.clear(); g.fret(4, R.T.now + 20); R.run(200); assert.deepEqual(R.of('nav').map(e => e.dir), ['confirm']);
});
test('keyboard: play, repeat, scrolling, text fields, focus loss, stuck Shift', () => {
  const R = rig(); assert.ok(R.key('Digit1', true).prevented); R.key('KeyA', true); R.key('Digit1', false); assert.equal(R.input.held[0], 1, 'green stays while its other key is down'); assert.ok(R.key('KeyA', true, { repeat: true }).prevented); R.run(20); R.key('KeyA', false); assert.equal(R.input.held[0], 0); assert.equal(R.of('fret').length, 2);
  R.clear(); R.key('KeyS', true); R.key('Enter', true); assert.deepEqual(R.events.map(e => e.type + (e.dir ?? '')), ['fret', 'navback', 'strum1', 'navconfirm']); R.run(20); R.key('Enter', false); R.key('KeyS', false);
  R.clear(); assert.ok(R.key('Space', true).prevented); R.key('Space', false); assert.equal(R.of('star').length, 1); for (const c of ['Space', 'ArrowDown', 'PageDown', 'End']) assert.ok(R.key(c, true).prevented, c); assert.ok(!R.key('KeyW', true).prevented); assert.ok(!R.key('KeyR', true, { ctrlKey: true }).prevented); R.blur();
  R.clear(); const e = R.key('KeyA', true, { target: { tagName: 'INPUT', type: 'text' } }); assert.ok(!e.prevented); assert.equal(R.events.length, 0); assert.ok(R.key('ArrowLeft', true, { target: { tagName: 'INPUT', type: 'range' } }).prevented); R.key('ArrowLeft', false);
  R.key('KeyD', true); R.run(20); R.blur(); assert.equal(R.input.held[0], 0); R.key('KeyD', true); R.run(20); R.key('MetaLeft', false); assert.equal(R.input.held[0], 0, 'macOS swallows releases while Command is down'); R.key('ShiftRight', true); R.key('ShiftLeft', true); R.run(60); R.key('ShiftRight', false); R.run(60); R.clear(); R.key('ShiftRight', true); assert.equal(R.of('strum').length, 1);
});
test('keyboard: rebinding, tap layout, mapping wizard, held whammy and rollover test', () => {
  const R = rig(); R.input.rebind('star', 'KeyA'); R.key('KeyA', true); R.key('KeyA', false); assert.equal(R.of('star').length, 1); assert.equal(R.of('fret').length, 0); assert.deepEqual(R.input.keyLabels().star, ['A']); R.input.setKeyboardPreset('tap'); R.clear(); R.key('Digit1', true); R.key('Digit3', true); R.run(60); assert.equal(R.of('strum').length, 1); R.blur();
  R.input.forget('keyboard'); R.clear(); R.key('Quote', true); R.run(700); const w = R.of('whammy').map(e => e.value); assert.ok(Math.max(...w) > .95 && w.slice(20).some(v => v < .5)); assert.ok(!R.of('whammy').some(e => e.slam)); R.key('Quote', false); R.run(200); assert.equal(R.input.whammy[0], 0);
  const wz = R.input.beginMapping('keyboard'); R.run(300); const keys = ['KeyZ', 'KeyX', 'KeyC', 'KeyV', 'KeyB', 'KeyK', 'KeyM', 'KeyN', 'KeyL', 'KeyO', 'KeyP']; for (const c of keys) { R.run(200); R.key(c, true); R.run(80); R.key(c, false); R.run(60); } assert.equal(wz.view.state, 'test'); wz.finish(); R.clear(); R.key('KeyC', true); R.key('KeyM', true); assert.equal(R.of('strum').length, 1); assert.equal(R.of('fret')[0].lane, 2); R.blur();
  const ro = new RolloverTest(KEYBOARD_PRESETS.solo); while (!ro.done) { if (ro.i === 2) { ro.key({ code: ro.keys[0], down: true }); ro.giveUp(); continue; } for (const c of ro.keys) ro.key({ code: c, down: true }); } assert.equal(ro.result.ok, false); assert.equal(ro.result.failed.length, 1);
});
test('keyboard: two players share one board', () => { const R = rig(); R.input.setPlayerCount(2); R.key('KeyA', true); R.key('KeyJ', true); R.key('KeyB', true); R.key('ArrowDown', true); assert.equal(R.of('fret', 0)[0].lane, 0); assert.equal(R.of('fret', 1)[0].lane, 0); assert.equal(R.of('strum', 0).length, 1); assert.equal(R.of('strum', 1).length, 1); });
test('menus: both events, held strum repeats, play mode does not', () => { const { R, g } = plugged('xinput'); R.clear(); g.strum(1, R.T.now + 10, 1500); R.run(1700); const n = R.of('nav'); assert.equal(n[0].dir, 'down'); assert.ok(!n[0].repeat); assert.ok(n.length > 8 && n.length < 20); assert.equal(R.of('strum').length, 1); R.input.setMode('play'); R.clear(); g.strum(1, R.T.now + 10, 1500); R.run(1700); assert.equal(R.of('nav').length, 1); });

// ---- analog filters ----------------------------------------------------------------------------------------------------------------------
test('whammy learns any rest value without a mapping, and ignores a sleeping dongle', () => {
  for (const [rest, far] of [[-1, 1], [1, -1], [0, 1], [0, -1], [-1, .7]]) { const w = new WhammyAxis(); let t = 0; const go = (v, ms) => { for (let i = 0; i < ms; i += 4) w.update(v, t += 4); return w.value; }; assert.equal(go(rest, 500), 0); for (let k = 0; k <= 10; k++) go(rest + (far - rest) * k / 10, 16); assert.ok(w.value > .97, `${rest}>${far} ${w.value}`); go(rest, 100); assert.ok(w.value < .05); const mid = go(rest + (far - rest) / 2, 40); assert.ok(mid > .4 && mid < .62, `half ${mid}`); }
  const s = new WhammyAxis({ rest: -1, max: 1 }); for (let t = 0; t < 5000; t += 100) assert.equal(s.update(0, t), 0); s.update(-1, 5100); assert.ok(s.update(.5, 5200) > .6);
});
test('tilt: no false star from violent strumming, drift followed, both polarities', () => {
  const r = rng(5); for (const dir of [1, -1]) { const k = new TiltTracker({ rest: .1 * dir, max: .9 * dir }); let t = 0, fires = 0; for (; t < 60000; t += 4) { const shake = (t % 140) < 24 ? 1.1 : 0, drift = t / 60000 * .18; if (k.push(dir * (.1 + drift + shake * .8 * r()) + (r() - .5) * .1, t, .6)) fires++; } assert.equal(fires, 0); for (; t < 60600; t += 4) if (k.push(dir * 1.05 + (r() - .5) * .1, t, .6)) fires++; assert.equal(fires, 1); }
});

// ---- HID parsing and clocks --------------------------------------------------------------------------------------------------------------
test('HID layout: padding, arrays, signed, 12-bit, 1-based hat, broken maximum, raw remainder', () => {
  const it = (o) => ({ usages: [], logicalMinimum: 0, logicalMaximum: 1, reportSize: 1, reportCount: 1, ...o }), l = new HidLayout();
  l.addDevice({ collections: [{ usagePage: 1, usage: 5, inputReports: [{ reportId: 3, items: [it({ isRange: true, usageMinimum: 0x90001, usageMaximum: 0x90003, reportCount: 3 }), it({ isConstant: true, reportCount: 5 }), it({ usages: [0x10039], reportSize: 4, logicalMinimum: 1, logicalMaximum: 8 }), it({ isConstant: true, reportSize: 4 }), it({ usages: [0x10030, 0x10031], reportSize: 12, reportCount: 2, logicalMaximum: 4095 }), it({ usages: [0x10032], reportSize: 16, logicalMinimum: -32768, logicalMaximum: 32767 }), it({ usages: [0x10036], reportSize: 8, logicalMaximum: -1 }), it({ isArray: true, isRange: true, usageMinimum: 0x90001, usageMaximum: 0x90008, reportSize: 8, reportCount: 2, logicalMinimum: 1, logicalMaximum: 8 }), it({ usages: [0xff000001], reportSize: 8, reportCount: 2, logicalMaximum: 255 })] }] }] });
  const x = 0x123, y = 0xabc; l.decode('r3', Uint8Array.of(0b101, 5, x & 255, x >> 8 | (y & 15) << 4, y >> 4, 0x00, 0x80, 255, 2, 7, 0x81, 0)); const f = l.frame, a = (n) => f.a[l.axes.findIndex(q => q.label === n)], near = (p, q) => assert.ok(Math.abs(p - q) < 1e-3, `${p} ${q}`);
  assert.deepEqual([...f.b.slice(0, 11)], [1, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0]); near(a('Hat'), 4 / 3.5 - 1); near(a('X'), x / 4095 * 2 - 1); near(a('Y'), y / 4095 * 2 - 1); near(a('Z'), -1); near(a('Slider'), 1); assert.equal(l.buttonIndex('r3:80:1'), 11); assert.equal(f.b[11], 1); assert.equal(f.b[l.buttonIndex('r3:87:1')], 1); near(f.a[l.axisIndex('r3:80:8')], 0x81 / 127.5 - 1); assert.equal(l.axisIndex('nonsense'), -1); l.decode('r3', Uint8Array.of(0b101, 5, x & 255, x >> 8 | (y & 15) << 4, y >> 4, 0x00, 0x80, 255, 0, 0, 0x80, 0)); assert.equal(f.b[11], 0); assert.equal(f.b[4], 0);
});
test('HID report times survive a 30 ms main-thread stall', () => {
  const c = new ReportClock(); let idle = 0, worst = 0; for (let n = 1; n < 400; n++) { const real = n * 4; let arrive = real + .2; if (real > 1000 && real < 1030) { idle = 1000; arrive = 1030.1 + (real - 1000) * .02; } else idle = arrive - 1; const t = c.stamp(arrive, idle); if (n > 60) worst = Math.max(worst, Math.abs(t - real)); } assert.ok(worst < 1.5, `worst ${worst}`);
  const d = new ReportClock(); for (let n = 1; n < 30; n++) d.stamp(n * 180 + (n % 3) * 40, n * 180 + (n % 3) * 40 - 1); assert.equal(d.period, 0); const t = d.stamp(6030, 6000); assert.equal(t, 6015);
});

// ---- calibration -------------------------------------------------------------------------------------------------------------------------
test('calibration: recovers the true offset from sloppy tapping', (t) => {
  let worst = 0, sum = 0; for (let s = 1; s <= 60; s++) { const r = rng(s), n = () => (r() + r() + r() + r() - 2) * 1.0, truth = -20 + r() * 160, a = new TapTest({ startAt: 5000, intervalMs: 600, count: 24 }); for (let i = 0; i < 24; i++) { if (r() < .1) continue; let x = a.beats[i] + truth + n() * 28; if (r() < .08) x += 150 * (r() < .5 ? -1 : 1); a.tap(x); if (r() < .1) a.tap(x + 130); } const q = a.finish(); assert.ok(q.ok, JSON.stringify(q)); worst = Math.max(worst, Math.abs(q.offsetMs - truth)); sum += Math.abs(q.offsetMs - truth); } t.diagnostic(`60 sloppy players (tap spread 16 ms, 8 % flinches, 10 % misses): mean error ${(sum / 60).toFixed(1)} ms, worst ${worst.toFixed(1)} ms`); assert.ok(sum / 60 < 5 && worst < 18);
  const bad = new TapTest({ startAt: 0 }), r = rng(3); for (let i = 0; i < 20; i++) bad.tap(i * 600 + (r() - .5) * 500); assert.equal(bad.finish().ok, false); const few = new TapTest({ startAt: 0 }); few.tap(2400); assert.match(few.finish().advice, /every beat/); assert.deepEqual(offsetsFrom({ audio: { ok: true, offsetMs: 60 }, visual: { ok: true, offsetMs: 95 } }), { audioOffsetMs: 60, videoOffsetMs: 35 }); assert.deepEqual(offsetsFrom({ audio: { ok: false }, visual: { ok: true, offsetMs: 95 }, currentAudio: 50 }), { videoOffsetMs: 45 }); assert.equal(robustOffset([]).used, 0);
});
test('calibration: taps come from the guitar, one per gesture', () => { const { R, g } = plugged('xinput'), a = new TapTest({ startAt: R.T.now + 500, intervalMs: 500, count: 14 }); a.attach(R.input); for (const b of a.beats) { g.fret(1, b + 38, 120); g.strum(1, b + 45, 45); } R.run(8000); const q = a.finish(); assert.ok(q.ok); assert.equal(q.used, 10); assert.ok(Math.abs(q.offsetMs - 40) < 6, q.offsetMs); });
test('auto-calibration: speaks up for a steady bias only', () => {
  const r = rng(9), n = () => (r() + r() + r() - 1.5) * 26, mk = (f, c = 200) => { const a = new AutoCalibrator(), got = []; a.on('suggest', s => got.push(s)); for (let i = 0; i < c; i++) a.add(f(i)); return { a, got }; };
  assert.equal(mk(n).got.length, 0); const late = mk(() => 22 + n()); assert.equal(late.got.length, 1); assert.ok(Math.abs(late.got[0].deltaMs - 22) <= 5); assert.equal(late.a.suggestion(40).audioOffsetMs, 40 + late.a.suggestion().deltaMs); assert.equal(mk(i => (i < 100 ? 25 : -20) + n()).a.suggestion(), null); late.a.reset(); assert.equal(late.a.suggestion(), null);
});
test('diagnostics and rawState are readable text', () => { const { R, g } = plugged('xinput'); g.fret(1, R.T.now + 10); R.run(200); const s = R.input.diagnostics(); assert.match(s, /gp:xinput/); assert.match(s, /b1 down/); assert.match(s, /guessed xinput-guitar/); const q = R.input.rawState('gp:xinput'); assert.equal(q.axes.length, 4); assert.equal(q.buttonLabels[0], 'A'); });
test('holding GREEN to save does not press "confirm" in the menu behind the wizard', () => {
  const { R, g, key } = plugged('axisStrum'), w = R.input.beginMapping(key), p = new Player(g, w); R.input.on('device', e => { if (e.type === 'mapped') R.clear(); }); assert.ok(R.run(60000, t => p.step(t))); assert.equal(g.f[0], 1, 'still holding green'); R.run(1200); assert.equal(g.f[0], 0); assert.equal(R.of('nav').length, 0); assert.equal(R.of('fret').length, 0); g.fret(0, R.T.now + 20); R.run(200); assert.deepEqual(R.of('nav').map(e => e.dir), ['confirm']);
});
test('HID guitar that sends nothing until touched', async () => {
  const hid = new HidHost(), g = new Guitar(2), dev = new HidDeviceFake(HIDS.onChange, g), R = rig({ hid }); hid.present.push(dev); const v = await R.input.requestHid(); dev.fire(R.T.now); R.input.hid.groups.get(v.key).reports = 0; const w = R.input.beginMapping(v.key); R.addHid(dev); R.run(3500); assert.equal(w.view.state, 'baseline'); assert.match(w.view.hint, /any fret/); g.fret(3, R.T.now + 10); const p = new Player(g, w); R.run(400); assert.ok(R.run(60000, t => p.step(t)), w.view.state + w.view.step); verifyPlay(R, g);
});
test('HID wizard: 12 players per device, some of them fidgeting', async () => { for (const [name] of HID_CASES) for (let s = 200; s < 212; s++) { const hid = new HidHost(), g = new Guitar(s), dev = new HidDeviceFake(HIDS[name], g), R = rig({ hid, seed: s }); hid.present.push(dev); const v = await R.input.requestHid(); R.addHid(dev); R.run(120); learn(R, v.key, g, HIDS[name], { shaky: s % 3 ? 0 : .3 }); try { verifyPlay(R, g); } catch (e) { e.message += ` [${name} #${s} ${JSON.stringify([R.settings.v.deviceMaps[v.key].controls.whammy, R.settings.v.deviceMaps[v.key].controls.tilt])}]`; throw e; } } });
const [PADS_FROM, PADS_N] = (process.env.PADS || '1,60').split(',').map(Number), [BLOBS_FROM, BLOBS_N] = (process.env.BLOBS || '1,25').split(',').map(Number);
test('invented gamepads: every control anywhere', () => {
  const bad = []; for (let s = PADS_FROM; s < PADS_FROM + PADS_N; s++) { const wire = randomPad(s), R = rig({ seed: s }), g = new Guitar(s); R.host.plug(0, wire, g); R.run(200); const key = R.input.devices.find(d => d.transport === 'gamepad').key; try { learn(R, key, g, wire, { glideStrum: wire.glideStrum }); verifyPlay(R, g, { glideStrum: wire.glideStrum }); } catch (e) { bad.push(`#${s} ${e.message.split('\n')[0]} ${JSON.stringify(wire.about)} ${JSON.stringify(R.settings.v.deviceMaps[key]?.controls)}`); } } assert.deepEqual(bad, []);
});
test('invented HID blobs: undescribed bytes with counters, checksums and accelerometers', async () => {
  const bad = []; for (let s = BLOBS_FROM; s < BLOBS_FROM + BLOBS_N; s++) { const spec = randomBlob(s), hid = new HidHost(), g = new Guitar(s), dev = new HidDeviceFake(spec, g), R = rig({ hid, seed: s }); hid.present.push(dev); const v = await R.input.requestHid(); R.addHid(dev); R.run(120); try { learn(R, v.key, g, spec); verifyPlay(R, g); } catch (e) { bad.push(`#${s} ${e.message.split('\n')[0]} ${JSON.stringify(spec.about)} ${JSON.stringify(R.settings.v.deviceMaps[v.key]?.controls)}`); } } assert.deepEqual(bad, []);
});
