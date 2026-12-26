/**
 * The drum screens and the drum HUD inside the real App and UI, in front of a made-up drummer. Takes every parameter of test/ui.js, plus:
 *   &eyes=ok|ask|denied|dismissed|none|busy|model|card|frozen|dark|close|far|nofeet|waist|side|nobody   &slow=1   &miss=tom,kick   &new=1 (never set up)   &nodrums=1
 *   &groove=1 plays along with whatever is on: the song's drum part, or a plain beat on the practice pad
 */
import './drums-ui-register.js';
import './ui.js';
import { DIFFICULTIES } from '../src/core/types.js'; import { DRUM_PADS, KICK, SNARE, HAT, CRASH } from '../src/drums/lanes.js'; import { rng } from '../src/core/rng.js'; import { drumPlugin, drumSeat } from '../src/ui/drums/index.js'; import { EXTRA } from '../src/ui/screens/menu.js'; import { MockDrums } from './drums-ui-mock.js';
const q = new URLSearchParams(location.search), { app, ui, settings, library, audio } = window;
if (!q.has('new')) { settings.set('drumCamera', 'Camo'); settings.set('drumOffsetMs', 118); settings.set('drumCheck', { at: Date.now() - 2 * 864e5, offsetMs: 118, spreadMs: 14, grade: 'great', camera: 'Camo', kick: 'foot', weak: [] }); } if (q.has('set')) for (const [k, v] of Object.entries(JSON.parse(q.get('set')))) settings.set(k, v);
/** A drum part on top of the made-up chart: a beat out of the pads each difficulty allows. */
const chartOf = library.chartOf.bind(library); library.chartOf = (s) => { const c = chartOf(s), r = rng(5), drums = {}; for (const d of DIFFICULTIES) { const p = DRUM_PADS[d], n = [], add = (t, l) => n.push({ t, dur: 0, lanes: 1 << l, kind: 0, vel: .8 }); c.tempo.beats.forEach((t, i) => { if (t < 2 || t > c.duration - 2) return; add(t, i % 4 === 0 && i % 16 === 0 && p.includes(CRASH) ? CRASH : HAT); add(t, i % 2 ? SNARE : KICK); if (p.length > 4 && i % 8 === 7) add(t + 30 / c.tempo.bpm, r.pick(p.filter(x => x > 1 && x < KICK))); }); drums[d] = n.sort((a, b) => a.t - b.t); } return { ...c, tracks: { ...c.tracks, drums } }; };
const eyes = q.get('eyes') || 'ok', mock = q.has('nodrums') ? null : app.drums = new MockDrums({ input: app.input, audio, settings, mode: eyes, fps: q.has('slow') ? 15 : 30, miss: (q.get('miss') || '').split(','), autoAllow: q.has('allow') ? +q.get('allow') : null, eyes: globalThis.realEyes });
if (mock && !globalThis.realEyes) { const ask = navigator.permissions.query.bind(navigator.permissions); navigator.permissions.query = (o) => o.name === 'camera' ? Promise.resolve({ state: mock.permission }) : ask(o); }
EXTRA.splice(0, EXTRA.length, drumPlugin.menu); const hud = ui.ctx.drumHud; Object.assign(window, { mock, drumHud: hud, drig: hud.rig });
if (mock && q.has('groove')) {
  let upTo = 0; setInterval(() => {
    const now = performance.now(), seat = drumSeat(app.request); if (app.state === 'playing' && seat >= 0) { const d = app.request.players?.[seat]?.difficulty || app.request.difficulty, st = app.audio.songTime; for (const n of app.chart?.tracks.drums?.[d] || []) if (n.t > st && n.t < st + .5 && n.t > upTo) { mock.hit(Math.log2(n.lanes), now + (n.t - st) * 1000, n.vel); } upTo = Math.max(upTo, st + .5); return; }
    upTo = 0; if (ui.router.id !== 'drumpad' || drumHud.hands.awake) return; const b = 300; let k = Math.ceil((now + 260) / b); while (k * b < now + 620) { if (k > (mock.k || 0)) { mock.k = k; mock.hit(k % 16 === 0 ? CRASH : HAT, k * b, .7); if (k % 4 === 0) mock.hit(KICK, k * b, .8); if (k % 4 === 2) mock.hit(SNARE, k * b, .95); } k++; }
  }, 60);
}
