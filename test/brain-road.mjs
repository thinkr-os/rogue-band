// The whole road without a browser: the real Trainer, the real riff player on a simulated clock (training-sound-lib), a real GameSession, and a simulated guitarist's hands.
import { GameSession } from '../src/game/session.js';
import { Trainer } from '../src/training/trainer.js';
import { chartArrays } from '../src/training/brain/features.js';
import { gridClass, stepClass } from '../src/training/brain/log.js';
import { TempoMap } from '../src/game/tempo.js';
import { memoryStorage, SaveStore } from '../src/modes/storage.js';
import { handsFor } from './brain-sim.mjs';
import { make, run } from './training-sound-lib.mjs';

/** Timers that live on the simulated clock. */
export class Clock { constructor() { this.t = 0; this.q = []; this.n = 0; } setTimeout = (f, ms) => { const id = ++this.n; this.q.push({ id, at: this.t + ms, f }); return id; }; setInterval = (f, ms) => { const id = ++this.n; this.q.push({ id, at: this.t + ms, f, every: ms }); return id; }; clearTimeout = (id) => { this.q = this.q.filter(x => x.id !== id); }; clearInterval = (id) => this.clearTimeout(id); go(t) { this.t = t; for (const x of [...this.q]) if (x.at <= t && this.q.includes(x)) { if (x.every) x.at = t + x.every; else this.clearTimeout(x.id); x.f(); } } }
export function room({ seed = 1, day = 20000, library = null, profile = null, store = new SaveStore({ key: 't', local: memoryStorage(), backup: null }), getSong } = {}) {
  const clock = new Clock(), base = { day }, player = make({ silent: true, seed, getSong }), trainer = new Trainer({ createPlayer: () => player, library, profile, store, now: () => base.day * 864e5 + 10 * 36e5 + clock.t, timers: clock, seed }); return { clock, player, trainer, base, store };
}
/** Plays a whole training session. hands: a SimPlayer. Returns {summary, lines, results, vamps, session}. */
export async function evening(R, hands, plan, { max = 1200, watch } = {}) {
  const { trainer, player, clock } = R, lines = [], results = [], riffs = [], steps = []; let vamps = 0, summary = null, ev = [], k = 0, held = 0, last = null; const offs = [trainer.on('coach', e => lines.push(e.line)), trainer.on('result', e => results.push(e)), trainer.on('riff', e => riffs.push(e)), trainer.on('summary', s => { summary = s; }), trainer.on('error', e => { throw e; }), player.on('vamp', () => { vamps++; })];
  const started = trainer.start(plan); let go = null; started.then(x => { go = x; }, e => { throw e; }); let session = null, at = null; const err = []; let planned = 0, fails = 0;
  offs.push(player.on('notes', (e) => { const A = chartArrays(e.notes, new TempoMap(player.chart.tempo), 1, { gridClass, stepClass }), h = handsFor(e.notes, (i) => { const x = hands.note(A, i); planned++; if (x.out && x.out !== 8) fails++; return x; }, { win: .08 }); ev.push(...h.ev); }));
  for (let sec = 0; sec < max + 60 && !summary; sec += 4) { if (sec >= max) trainer.finish(); await run(player, 4, { audio: false, keep: false, each: (h) => { clock.go(h.now()); if (go && !session) { session = new GameSession({ chart: go.chart, difficulty: go.difficulty, assist: { noFail: true }, mode: 'practice' }); at = trainer.attach(session, { mode: 'training' }); } if (!session) return; const t = player.songTime; for (; k < ev.length && ev[k].t <= t; k++) { const e = ev[k]; if (e.k) session.input({ type: 'strum', dir: 1, player: 0, time: 0 }, e.t); else for (let pass = 0; pass < 2; pass++) for (let l = 0; l < 5; l++) { const w = e.m >> l & 1; if (w === (held >> l & 1) || (pass === 0) !== (w === 1)) continue; held ^= 1 << l; session.input({ type: 'fret', lane: l, down: w === 1, mask: held, player: 0, time: 0 }, e.t); } } session.update(t); watch?.(t, session, trainer); } }); }
  at?.detach(); for (const f of offs) f(); return { summary, lines, results, riffs, vamps, session, planned, fails, seconds: player.songTime };
}
