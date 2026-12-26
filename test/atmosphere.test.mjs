// node --test test/atmosphere.test.mjs   Light, clock, weather and wind without a GPU.
import test from 'node:test'; import assert from 'node:assert/strict';
import { solve, dayLength, starRotation } from '../src/render/atmosphere/sky/ephemeris.js';
import { transmittance, luminance, ATM } from '../src/render/atmosphere/sky/physics.js';
import { Weather, WEATHERS, PRESETS } from '../src/render/atmosphere/weather.js';
import { WIND, GUST_TILE, sampleWind, FAR } from '../src/render/atmosphere/shared.js';
import { createHeadland } from '../src/render/atmosphere/nature/headland.js';
const close = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, `${m ?? ''} ${a} vs ${b} (±${e})`), len = v => Math.hypot(...v), run = (w, s, o = {}, f = () => { }) => { for (let t = 0; t < s; t += 1 / 60) { w.update(1 / 60, o); f(w, t); } };

test('sunlight loses the right share to clean air', () => {
  const T = transmittance(0, 1); // 550 nm: Rayleigh .108 + aerosol .010 + ozone .028
  close(T[1], Math.exp(-(ATM.rayleigh[1] * 8 + ATM.mieExtinct * 1.2 + ATM.ozone[1] * 15)), .01, 'zenith green'); assert.ok(T[0] > T[1] && T[1] > T[2]);
  const low = transmittance(0, Math.sin(2 * Math.PI / 180)); assert.ok(low[0] / low[2] > 25, `2 degrees up the sun is deep orange, r/b ${low[0] / low[2]}`); assert.equal(transmittance(0, -.05)[0], 0);
});
test('the sun rises, culminates and sets where it should', () => {
  const { sunrise, sunset } = dayLength(); close(solve(sunrise).sunDir[1], 0, .003); close(solve(sunset).sunDir[1], 0, .003); close(Math.asin(solve(12).sunDir[1]) * 180 / Math.PI, 90 - 36 + 11, .1, 'noon elevation');
  assert.ok(solve(sunset).sunDir[2] < -.95, 'sets out at sea, behind the stage'); for (let h = 0; h < 24; h += .37) { const s = solve(h); close(len(s.sunDir), 1, 1e-6); close(len(s.moonDir), 1, 1e-6); }
});
test('light is finite, positive and continuous through the whole day, in every weather', () => {
  let worst = 0; for (const gloom of [0, .97]) { let last = null; for (let h = 0; h <= 24; h += 1 / 60) { const s = solve(h, { gloom }), v = [...s.key, ...s.ambient, ...s.horizon, s.unit, s.sunE, s.moonE]; assert.ok(v.every(x => Number.isFinite(x) && x >= 0), `hour ${h}: ${v}`); const l = luminance(s.key) * Math.max(0, s.keyDir[1]) / Math.PI + luminance(s.ambient); if (last !== null) worst = Math.max(worst, Math.abs(l / last - 1)); last = l; } }
  assert.ok(worst < .2, `ground light changes by ${worst} within one minute of the day`);
});
test('sun hands over to moon while neither lights the ground', () => {
  let before = null; for (let h = 17; h < 24; h += .005) { const s = solve(h); if (before && s.useMoon && !before.useMoon) { assert.ok(luminance(before.key) < .03 && luminance(s.key) < .03, `key at handover ${luminance(before.key)} -> ${luminance(s.key)}`); return; } before = s; } assert.fail('no handover');
});
test('star rotation is a rotation', () => { const r = starRotation(1.3); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) close(r[i].reduce((a, x, k) => a + x * r[j][k], 0), i === j ? 1 : 0, 1e-9); });

test('weather crosses over smoothly and rain waits for the clouds', () => {
  const w = new Weather({ name: 'clear' }); w.set('rain', { transition: 10 }); let last = { ...w.now }, first = null;
  run(w, 10.2, {}, () => { for (const k in w.now) { const span = Math.abs(PRESETS.rain[k] - PRESETS.clear[k]) || 1; assert.ok(Math.abs(w.now[k] - last[k]) <= span * .01 + 1e-9, `${k} jumped`); } last = { ...w.now }; if (first === null && w.now.rain > .02) first = w.now.gloom; });
  assert.ok(first > .55, `sky ${first} closed when the first drop fell`); for (const k in PRESETS.rain) close(w.now[k], PRESETS.rain[k], 1e-9, k);
  assert.throws(() => w.set('hail'), /Unknown weather/);
});
test('the ground soaks slowly, dries slower, and snow settles then melts', () => {
  const w = new Weather({ name: 'clear' }); assert.equal(w.wetness, 0); w.set('rain', { transition: 2 }); run(w, 8); const early = w.wetness; run(w, 40); assert.ok(early < .5 && w.wetness > .95 && w.puddles > .4, `${early} ${w.wetness} ${w.puddles}`);
  w.set('clear', { transition: 2 }); run(w, 20); assert.ok(w.wetness > .6, 'still wet 20 s after'); run(w, 240); assert.ok(w.wetness < .05);
  w.set('snow', { transition: 2 }); run(w, 20); const s = w.snowpack; run(w, 80); assert.ok(s > .1 && s < .5 && w.snowpack > .95); w.set('rain', { transition: 1 }); run(w, 60); assert.ok(w.snowpack < .05, 'rain washes snow away');
  for (const n of WEATHERS) { const v = new Weather({ name: n }); assert.ok(v.wetness >= 0 && v.wetness <= 1); }
});
test('thunder follows lightning at the speed of sound', () => {
  const w = new Weather({ name: 'storm', seed: 5 }), flashes = [], claps = []; let t = 0; w.on('lightning', b => flashes.push({ t, b })); w.on('thunder', c => claps.push({ t, c })); for (; t < 240; t += 1 / 60) w.update(1 / 60, { energy: .6 });
  assert.ok(flashes.length > 15 && flashes.length < 80, `${flashes.length} bolts in 4 minutes`); assert.ok(claps.length >= flashes.length - 3);
  for (const { t: at, c } of claps) { const f = flashes.find(f => f.b.azimuth === c.azimuth && f.b.km === c.km); close(at - f.t, c.km * 1000 / 343, .06, 'delay'); assert.ok(c.gain > 0 && c.gain <= 1 && Math.abs(c.pan) <= 1); }
});
test('energy brings the storm closer together and a drop always lands a bolt', () => {
  const count = energy => { const w = new Weather({ name: 'storm', seed: 9 }); let n = 0; w.on('lightning', () => n++); run(w, 300, { energy }); return n; }; assert.ok(count(1) > count(0) * 1.5, `${count(0)} quiet, ${count(1)} loud`);
  const w = new Weather({ name: 'storm', seed: 1 }); let n = 0; w.on('lightning', () => n++); w.nextStrike = 20; w.update(1 / 60, { dropped: true }); assert.equal(n, 1); assert.ok(w.front.k > .9, 'gust front leaves the stage'); const c = new Weather({ name: 'clear' }); c.on('lightning', () => assert.fail('bolt from the blue')); run(c, 60, { energy: 1, dropped: true });
});
test('reduced flashing: dim, single, slow, rare', () => {
  const peak = calm => { const w = new Weather({ name: 'storm', seed: 4 }); w.calmFlash = calm; let max = 0, rise = 0, last = 0, ups = 0, wasUp = false, bolts = 0; w.on('lightning', () => bolts++); run(w, 300, { energy: 1 }, () => { max = Math.max(max, w.flash); rise = Math.max(rise, w.flash - last); const up = w.flash > last + 1e-4; if (up && !wasUp) ups++; wasUp = up; last = w.flash; }); return { max, rise, ups, bolts }; };
  const a = peak(false), b = peak(true); assert.ok(a.max > .8 && b.max < .25, `peaks ${a.max} ${b.max}`); assert.ok(b.rise < .05, `largest step ${b.rise}`); assert.ok(b.ups <= b.bolts && b.bolts < a.bolts / 1.5, `${b.ups} rises for ${b.bolts} bolts, ${a.bolts} normally`);
});
test('wind on the CPU: bounded, moving, stronger inside a gust front', () => {
  WIND.speed.value = 5; WIND.gust.value = .6; WIND.offset.value.set(0, 0); WIND.front.value.set(0, 0, -100, 0); const a = sampleWind(3, 4, {}), again = sampleWind(3, 4, {}); assert.deepEqual(a, again); let lo = 9, hi = 0; for (let i = 0; i < 400; i++) { const w = sampleWind(i * .7, i * .31, {}), s = Math.hypot(w.x, w.z); lo = Math.min(lo, s); hi = Math.max(hi, s); } assert.ok(lo > .5 && hi < 16 && hi / lo > 1.4, `${lo}..${hi}`);
  WIND.offset.value.set(5, 0); const moved = sampleWind(8, 4, {}); close(moved.x, a.x, .35, 'pattern travels with the wind'); WIND.front.value.set(0, 0, 5, 1); const f = sampleWind(3, 4, {}); assert.ok(f.gust > moved.gust + .5 && Math.hypot(f.x, f.z) > 8); WIND.front.value.set(0, 0, -100, 0); WIND.offset.value.set(0, 0); assert.ok(GUST_TILE > 0);
});
test('the headland holds a stage: flat where it stands, sea beyond the edge', () => {
  const l = createHeadland({ tier: 'low' }); for (let x = -12; x <= 12; x += 3) for (let z = -11; z <= 20; z += 4) close(l.height(x, z), 0, .16, `height at ${x},${z}`); assert.equal(l.height(0, -60), l.seaLevel); assert.equal(l.grassMask(0, -60), 0); assert.ok(l.edge(0, 0) > 10 && l.shore(0, -300) > 50); assert.ok(l.plants.every(p => l.edge(p.x, p.z) > 0)); l.dispose(); FAR.set(2500); close(FAR.start.value, 1375, .01);
});
