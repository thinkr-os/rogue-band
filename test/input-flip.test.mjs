/** The Stage Tour dongle (seen on real hardware, 2026-12-24) is an Xbox guitar or a Switch "Pro Controller" on the same USB port, and can change between them while the page is open. */
import test from 'node:test'; import assert from 'node:assert/strict';
import { Guitar, PADS, PadHost } from './input-fakes.js';
import { InputManager } from '../src/input/manager.js';

/** Exactly what Chrome reported: 15 buttons, 10 axes, hat on 9 (3.29 at rest), whammy on axis 2 from 0 to -1. */
const SWITCH = { id: 'Pro Controller (Vendor: 3958 Product: 1900)', mapping: '', wire: (g) => { const b = Array(15).fill(0); b[2] = g.f[0]; b[1] = g.f[1]; b[3] = g.f[2]; b[0] = g.f[3]; b[4] = g.f[4]; b[8] = g.star; b[9] = g.pause; return { buttons: b, axes: [0, 0, -g.w, 0, 0, 0, 0, 0, 0, g.up ? -1 : g.down ? .1429 : 3.2857] }; } };
/** 3Dconnexion's driver keeps a virtual game controller plugged in for ever. It never sends anything. */
const GHOST = { id: 'Unknown Gamepad (Vendor: beef Product: 046d)', mapping: '', wire: () => ({ buttons: [0, 0, 0, 0], axes: Array(10).fill(0) }) };
function rig() {
  let now = 1000; const store = {}, g = new Guitar(1), host = new PadHost(() => now), log = [], dev = [], lost = [];
  const input = new InputManager({ navigator: { getGamepads: host.getGamepads }, window: null, ticker: false, now: () => now, settings: { get: k => store[k], set: (k, v) => { store[k] = v; } } });
  input.on('input', e => log.push(e)); input.on('device', e => dev.push(e)); input.on('lost', e => lost.push(e)); input.start();
  return { input, host, g, log, dev, lost, run(ms) { const end = now + ms; while (now < end) { now += 2; input.poll(now); } }, get now() { return now; } };
}
const hit = (r, l, dir = 1) => { r.log.length = 0; r.g.fret(l, r.now + 10); r.g.strum(dir, r.now + 40); r.run(250); return [r.log.find(e => e.type === 'fret' && e.down)?.lane, r.log.find(e => e.type === 'strum')?.dir]; };

for (const [from, to] of [['Xbox', 'Switch'], ['Switch', 'Xbox']]) test(`dongle flips from ${from} to ${to} while the page is open`, () => {
  const W = { Xbox: PADS.xinput, Switch: SWITCH }, r = rig(); r.host.plug(0, GHOST, new Guitar(2)); r.host.plug(1, W[from], r.g); r.run(600);
  for (let round = 0; round < 3; round++) for (const w of [W[from], W[to]]) {
    r.host.unplug(1); r.run(1500); assert.equal(r.input.status().state, 'none', 'with the guitar gone nothing else may pose as it');
    r.host.plug(1, w, r.g); r.run(600);
    const st = r.input.status(); assert.equal(st.state, 'ready', st.text); assert.match(st.text, /guitar/i);
    for (let l = 0; l < 5; l++) for (const dir of [-1, 1]) assert.deepEqual(hit(r, l, dir), [l, dir]);
    r.g.glide('w', 0, .5, r.now + 10, 60); r.run(200); assert.ok(r.input.whammy[0] > .3, 'half a whammy push shows at once: ' + r.input.whammy[0]); r.g.w = 0; r.run(1200); assert.ok(r.input.whammy[0] < .05);
  }
  assert.ok(r.lost.length >= 6 && r.lost.every(e => e.reason === 'unplugged') && r.lost.slice(1).every(e => e.inUse)); assert.equal(r.input.devices.filter(d => d.connected && d.transport === 'gamepad').length, 1);
});
test('the guitar is found when it was in Switch mode from the start, next to the ghost controller', () => { const r = rig(); r.host.plug(0, GHOST, new Guitar(2)); r.run(300); assert.equal(r.input.status().state, 'none'); r.host.plug(2, SWITCH, r.g); r.run(300); assert.equal(r.input.status().state, 'ready'); assert.deepEqual(hit(r, 0), [0, 1]); });
test('Xbox mode: dongle plugged in first, guitar switched on later', () => {
  const r = rig(), W = { ...PADS.xinput, wire: (g) => g.awake ? PADS.xinput.wire(g) : { buttons: Array(17).fill(0), axes: [0, 0, 0, 0] } }; r.host.plug(0, W, r.g); r.run(1500);
  r.g.awake = true; r.run(1200); const st = r.input.status(); assert.equal(st.state, 'ready', st.text); for (let l = 0; l < 5; l++) assert.deepEqual(hit(r, l), [l, 1]);
});
test('an ordinary Xbox pad does not pass for a guitar', () => { const r = rig(); r.host.plug(0, PADS.gamepad, r.g); r.run(1500); assert.notEqual(r.input.status().state, 'ready'); });
