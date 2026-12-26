// The real App + AudioEngine + GameSession on live mode, without 3D. Drives itself with a bot. Used by test/live-app.mjs.
import { App } from '../src/app.js';
import { createAudio } from '../src/audio/index.js';
import { createLibrary } from '../src/library/index.js';
import { createInput } from '../src/input/index.js';
import { createLive } from '../src/live/index.js';
import * as game from '../src/game/index.js';
import * as modes from '../src/modes/index.js';
document.title = 'GVGAME'; const library = createLibrary(), input = createInput(), audio = createAudio(), profile = modes.createProfile();
const app = window.app = new App({ stage: document.body, library, input, audio, profile, createLive, game, career: new modes.Career({ profile, library }), heist: new modes.Heist({ profile, library }), practice: new modes.Practice({ profile, library }) }); app.modes = modes; app.game = game; app.boot();
const T = window.T = { log: [], bot: true, errs: [] }, t0 = performance.now(), log = (k, v) => T.log.push([Math.round(performance.now() - t0), k, v]); app.on('state', s => log('state', s)); app.on('toast', t => log('toast', t.text)); app.on('results', r => { T.results = r; log('results'); }); addEventListener('error', e => T.errs.push(e.message)); addEventListener('unhandledrejection', e => T.errs.push(String(e.reason?.stack || e.reason)));
const b = Object.assign(document.body.appendChild(document.createElement('button')), { id: 'go', textContent: 'live' }); b.onclick = () => app.playLive({ difficulty: 'medium', source: 'tab' });
let ni = 0, mask = 0, cur = null; (function bot() { setTimeout(bot, 4); const s = app.sessions?.[0]; if (!s || app.state !== 'playing' || !T.bot) return; if (s !== cur) { cur = s; ni = 0; mask = 0; } const t = app.clock.songTime, l = s.notes; while (ni < l.length && l[ni].t <= t) { const n = l[ni++]; if (n.leader) continue; for (let i = 0; i < 5; i++) { const q = 1 << i; if ((mask ^ n.mask) & q) { mask ^= q; s.input({ player: 0, type: 'fret', lane: i, down: !!(mask & q), mask }, n.t); } } s.input({ player: 0, type: 'strum', dir: 1 }, n.t); } })();
