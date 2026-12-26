// The Woodshed on a simulated clock: the real Trainer, riff player, GameSession and the game's own Rival as the guitarist.
import { GameSession } from '../src/game/session.js';
import { settings } from '../src/core/settings.js';
import { room } from './brain-road.mjs';
import { run } from './training-sound-lib.mjs';
import { Student, record } from './woodshed-bot.js';
export { room, run };
/** Plays a whole song in the normal game, observed by the trainer. rate > 1 is only how fast the test runs, not the song. */
export function playSong(trainer, chart, { difficulty = 'hard', skill = .93, seed = 1, mode = 'quickplay', student = {}, hz = 60, songId = chart.songId } = {}) {
  const s = new GameSession({ chart, difficulty, mode, seed, assist: { noFail: true } }), at = trainer.attach(s, { songId, mode }), bot = new Student({ session: s, skill, seed, ...student }); for (let t = -1; t < chart.duration + 1; t += 1 / hz) { bot.update(t); s.update(t); } const r = s.finish(); at.detach(); return { session: s, bot, results: r, observer: at.observer };
}
/** One training session from start() to its summary. Everything an app would do, on the simulated clock. */
export async function train(R, plan, { skill = .93, seed = 5, student = {}, max = 900, act = null, bot = null } = {}) {
  const { trainer, player, clock } = R, log = record(trainer, player); let go = null, fail = null, session = null, at = null, B = null, over = false; trainer.start(plan).then(x => { go = x; }, e => { fail = e; }); const off = trainer.on('summary', () => { over = true; }); let sec = 0;
  for (; sec < max + 40 && !over && !fail; sec += 2) { if (sec >= max) trainer.finish(); await run(player, 2, { audio: false, keep: false, each: (h) => { clock.go(h.now()); if (go && !session) { session = new GameSession({ chart: go.chart, difficulty: go.difficulty, assist: { noFail: true }, mode: 'practice', loot: 'off' }); at = trainer.attach(session, { mode: 'training' }); B = new Student({ session, skill, seed, ...student, ...(bot ? { troubles: bot.troubles } : {}) }); if (bot) B.troubles = bot.troubles; } if (!session || trainer.state !== 'playing') return; const t = go.clock.songTime; act?.(t, trainer, session); B.update(t); session.update(t - settings.v.audioOffsetMs / 1000); trainer.tick(); } }); }
  off(); log.stop(); at?.detach(); if (fail) throw fail; return { log, session, bot: B, chart: go?.chart, summary: log.find(e => e.type === 'summary')?.summary || null, seconds: sec };
}
