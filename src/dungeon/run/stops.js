import { clamp } from '../../core/math.js';
import { joinClips, pickClip } from '../../game/clip.js';
/**
 * WHAT A STOP IS MADE OF. Clips are cut by the game itself (PlayRequest.clips, see src/game/clip.js); the scouting report cuts the very same ones here.
 *   gig      Riff Job          one clip. Beat the riff score and pick something from the loot
 *   medley   Smash And Grab    three short clips in a row, one score for all of them. Better loot
 *   elite    High Security     one long clip and a guard who owns it. Put them down and the good drawer is yours
 *   boss     The Boss          a whole song. Put them down or come back, three nights at most
 */
export const STOPS = {
  gig: { songs: 1, seconds: 70, goal: true }, medley: { songs: 3, seconds: 36, goal: true }, elite: { songs: 1, seconds: 100, duel: true }, boss: { songs: 1, seconds: 0, duel: true },
};
export const SONG_STOPS = Object.keys(STOPS);
/** PlayRequest.clips for an offer, or undefined when the whole song is played. */
export const clipsOf = (type, offer) => STOPS[type]?.seconds ? [offer.songId, ...(offer.more || [])].map(songId => ({ songId, seconds: STOPS[type].seconds })) : undefined;
/** The chart that will be played. `charts`: the whole songs in the order of `clips`. The same seed and difficulty as in the PlayRequest give the same cut. */
export function cutChart(charts, clips, { seed, difficulty, track = 'guitar' }) {
  if (!clips?.length) return charts[0]; return joinClips(clips.map(({ seconds }, i) => ({ chart: charts[i], ...pickClip(charts[i], { seconds, difficulty, track, seed: seed + i }), title: clips.length > 1 ? charts[i].title || 'Riff' : undefined })), { songId: 'clip:' + clips.map(c => c.songId).join('+') }).chart;
}
/**
 * The riff score, as a hit rate: what this person usually does, with room for more misses early in a run and fewer later. It speaks in misses because
 * one point means nothing at 75% and everything at 98%. `par` is 0..1 (parOf in heat.js).
 */
export const ROOM = { act: [1.35, 1.2, 1.05], medley: 1.08, heat: .015, least: 2.2 };
export const goalPercent = ({ par, act, type, heat = 0, sting = 0 }) => Math.round(clamp(100 - Math.max(ROOM.least, (1 - par) * 100) * ROOM.act[clamp(act, 1, 3) - 1] * (type === 'medley' ? ROOM.medley : 1) * (1 - ROOM.heat * heat) * (1 + .08 * sting), 40, 98) * 2) / 2;

/**
 * A door that leads to more notes, or fewer, must not decide the riff score. From `from` to `to` the score grows `by` times as fast as it was going to:
 * the goal keeps up. Changes `goal` in place, because the counter on the screen reads that very object.
 */
export function bendGoal(goal, { from, to, by }) {
  const c = goal?.curve; if (!c?.length || !(by > 0)) return goal; const old = Array.from(c), k = clamp(by, .3, 3); let shift = 0;
  for (let i = 1; i < old.length; i++) { const t = i / 2; if (t > from && t <= to + .5) shift += (old[i] - old[i - 1]) * (k - 1); c[i] = old[i] + shift; }
  goal.points = Math.max(50, Math.round((goal.points + shift) / 50) * 50); return goal;
}
