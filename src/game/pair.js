import { Emitter } from '../core/events.js';
import { STEP, LATE } from './constants.js';
import { GameSession } from './session.js';
import { Rival } from './rival.js';
/**
 * Two sessions on one clock. They advance in lockstep on the simulation grid, so what one player does to the other never
 * depends on the frame rate. Base of Battle, DuelScore and Coop.
 * App loop: pair.input(ev, songTime) for every InputEvent (routed by ev.player), pair.update(songTime) once per frame. That one
 * call drives both sessions and their rivals. Calling input/update on the sessions instead lands here too, so either way works.
 */
export class Pair {
  /** Pair({sessions:[a,b], rivals?, chart?, seed?}) or Pair(a, b, opts). Rivals that already play one of the sessions are found by themselves. */
  constructor(a, b, opts = {}) {
    const { sessions, rivals, chart = sessions[0].chart, seed = 1 } = this.opts = a.sessions ? a : { ...(opts.tracks ? { chart: opts } : opts), sessions: [a, b] };
    this.sessions = sessions; this.rivals = sessions.map((s, i) => rivals?.[i] || s.rival || null); this.chart = chart; this.seed = seed; this.bus = new Emitter(); this.queue = []; this.spare = []; this.now = sessions[0].now; this.tickI = Math.ceil(this.now / STEP);
    this.running = false; for (const s of sessions) s.owner = this;
  }
  /** Shared session construction. `players[i]` = {difficulty, loadout, modifiers, assist, tuning, track, rival:{skill,personality}}. */
  static build({ chart, players = [{}, {}], seed = 1, session = {} }) {
    const sessions = players.map((p, i) => { const { rival, ...o } = p; return new GameSession({ chart, seed: seed + i * 7919, player: i, ...session, ...o, tuning: { ...session.tuning, ...o.tuning } }); });
    return { sessions, chart, seed, rivals: players.map((p, i) => p.rival ? new Rival({ session: sessions[i], target: sessions[1 - i], seed: seed + i, ...p.rival }) : null) };
  }
  on(type, fn) { return this.bus.on(type, fn); }
  /** Same contract as GameSession.drainEvents(). Session events stay on the sessions. */
  drainEvents() { const q = this.queue; this.queue = this.spare; this.queue.length = 0; this.spare = q; return q; }
  emit(type, e, t = this.now) { e.type = type; e.t = t; if (this.queue.length > 4096) this.queue.length = 0; this.queue.push(e); this.bus.emit(type, e); }
  input(ev, t) { const p = ev.player === 1 ? 1 : 0; if (this.rivals[p]) return; this.advance(t); this.sessions[p].input(ev, t); }
  update(songTime) { this.advance(songTime - LATE); for (const s of this.sessions) s.present(songTime); this.present?.(songTime); }
  advance(T) {
    if (this.running) return; this.running = true;
    try {
      for (let t; (t = this.tickI * STEP) < T;) {
        this.tickI++; this.now = t; for (let i = 0; i < 2; i++) { this.rivals[i]?.update(t); this.sessions[i].advance(t); }
        this.step(t);
      }
    } finally { this.running = false; }   // a listener that throws must not freeze the song
  }
  /** Play the last bars out if the caller stops a moment early. */
  flush() { const end = Math.max(...this.sessions.map(s => s.notes[s.notes.length - 1]?.holdEnd ?? 0)); if (end - this.now < 1.5) this.advance(end + 1.2); }
}
