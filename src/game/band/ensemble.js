import { Emitter } from '../../core/events.js';
import { LATE, STEP } from '../constants.js';
import { withFrets } from '../frets.js';
import { POOLS } from '../powers.js';
import { RobotDrummer } from '../drums/index.js';
import { Rival } from '../rival.js';
import { GameSession } from '../session.js';
import { RobotSinger, VocalSession, singable } from '../vocals/index.js';

export const PARTS = ['guitar', 'bass', 'drums', 'vocals'];
const TRACK = { guitar: 'guitar', guitar2: 'guitar', rhythm: 'guitar', bass: 'bass', drums: 'drums' };
const has = (t) => !!t && Object.values(t).some(n => n?.length);
/** Which parts of this song somebody can play: {guitar, bass, drums, vocals}. A bass without a chart of its own plays the guitar's, so it only needs one of them. */
export const partsOf = (chart) => ({ guitar: has(chart?.tracks?.guitar), bass: has(chart?.tracks?.bass) || has(chart?.tracks?.guitar), drums: has(chart?.tracks?.drums), vocals: singable(chart) });
const SOLO_POOL = POOLS.solo.filter(id => id !== 'timeHeist');   // one player's power must not slow down everybody's song

/** The session for one place in a band. spec = {part, difficulty, noFail, modifiers, loadout, assist, tuning, handling: {tiltDeploys, whammySlam, lookahead}, voice, key, frets}. frets: 3, 4 or 5 for this person alone, whatever the others play on; without it the chart as it comes. */
export function sessionFor(chart, spec, { player = 0, seed = 1, mode = '', loot, crowded = true } = {}) {
  if (spec.frets) chart = withFrets(chart, spec.frets); const { part = 'guitar', difficulty = 'medium', modifiers = [], tuning = {}, handling = {}, voice, key, noFail } = spec, assist = { ...spec.assist }, loadout = (spec.loadout || []).filter(id => id !== 'timeHeist'); if (noFail !== undefined) assist.noFail = !!noFail;
  const own = { ...handling, chart, difficulty, modifiers, loadout, tuning, assist, player, seed: seed + player * 7919, mode }; if (!partsOf(chart)[TRACK[part] || part]) throw new Error(`This song has no ${part} part`);
  if (part === 'vocals') return new VocalSession({ ...own, voice, key }); let track = TRACK[part]; if (track === 'bass' && !has(chart.tracks.bass)) track = 'guitar';
  return new GameSession({ ...own, track, ...(loot ? { loot } : {}), ...(crowded && loot !== 'battle' ? { lootPool: SOLO_POOL } : {}) });
}
/** Somebody made of numbers for any kind of session. */
export const robotFor = (session, o) => session.singer ? new RobotSinger({ session, ...o }) : session.drums ? new RobotDrummer({ session, ...o }) : new Rival({ session, ...o });

/**
 * Any number of sessions on one clock. They advance in lockstep on the simulation grid, so what one player does to another never depends on the frame rate.
 * Same surface as Pair (Coop, Battle, DuelScore), for one to four: input(ev, t), frame(voiceFrame, t), shout(player, t), update(t), on, drainEvents, sessions[], rivals[].
 * sessions[i] belongs to player i and stays there; a place nobody ever took is null.
 */
export class Ensemble {
  constructor(chart, seed = 1) { this.chart = chart; this.seed = seed; this.bus = new Emitter(); this.queue = []; this.spare = []; this.sessions = []; this.rivals = []; this.now = -5; this.tickI = Math.ceil(this.now / STEP); this.running = false; }
  put(i, session, rival = null) { while (this.sessions.length < i) { this.sessions.push(null); this.rivals.push(null); } this.sessions[i] = session; this.rivals[i] = rival; session.owner = this; }
  on(type, fn) { return this.bus.on(type, fn); }
  /** Same contract as GameSession.drainEvents(). Session events stay on the sessions. */
  drainEvents() { const q = this.queue; this.queue = this.spare; this.queue.length = 0; this.spare = q; return q; }
  emit(type, e, t = this.now) { e.type = type; e.t = Math.max(t, this.now); if (this.queue.length > 4096) this.queue.length = 0; this.queue.push(e); this.bus.emit(type, e); }
  clear() { this.bus.clear(); for (const s of this.sessions) s?.clear(); this.queue.length = this.spare.length = 0; }
  /** Is there a person at this place whose hands count right now? */
  hears(i) { return !!this.sessions[i] && !this.rivals[i]; }
  /** The place an InputEvent belongs to, -1 = nobody's. */
  whose(ev) { return ev.player | 0; }
  input(ev, t) {
    const i = this.whose(ev); if (this.hears(i)) { this.advance(t); this.sessions[i].input(ev, t); return; }
    const s = this.sessions[i]; if (s && !this.rivals[i] && ev.type === 'fret' && !s.singer && !s.drums) s.judge.mask = typeof ev.mask === 'number' ? ev.mask & 31 : ev.down ? s.judge.mask | 1 << ev.lane : s.judge.mask & ~(1 << ev.lane);   // nobody is judged now, but fingers move
  }
  /** One frame of a microphone, with the chart time at which it was sung. */
  frame(f, t) { const i = f.player | 0; if (this.hears(i) && this.sessions[i].singer) this.sessions[i].frame(f, t); }
  shout(i, t) { if (this.hears(i) && this.sessions[i].singer) this.sessions[i].shout(t); }
  get frozen() { return false; }
  update(songTime) { this.advance(songTime - LATE); for (const s of this.sessions) s?.present(songTime); this.present?.(songTime); }
  advance(T) {
    if (this.running || this.frozen) return; this.running = true;
    try {
      for (let t; (t = this.tickI * STEP) < T && !this.frozen;) {
        this.tickI++; this.now = t; for (let i = 0; i < this.sessions.length; i++) { const s = this.sessions[i]; if (s === null) continue; this.rivals[i]?.update(t); s.advance(t); } this.step(t);
      }
    } finally { this.running = false; }   // a listener that throws must not freeze the song
  }
  step() { }
  /** Play the last bars out if the caller stops a moment early. */
  flush() {
    let end = 0; for (const s of this.sessions) end = Math.max(end, s?.notes[s.notes.length - 1]?.holdEnd ?? 0); if (end - this.now >= 1.5) return;
    for (const s of this.sessions) if (s?.singer) s.closing = true;   // nobody waits for the last ad-lib
    this.advance(Math.max(end + 2, this.now + 1));
  }
}
