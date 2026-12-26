import { styleOf } from '../core/frets.js';
import { TOP } from './save.js';
import { when } from './text.js';
/** Boards are separate per difficulty and mode, because Heist perks and head-to-head sabotage make scores incomparable. */
export const UNSCORED = new Set(['practice', 'tutorial', 'demo', 'live']);
/** Never mixed into "your best" on the guitar: other rules, or another instrument. */
const APART = new Set(['heist', 'band', 'karaoke']);
/** A fourth part when the song was played on another number of frets than the difficulty has: that is a mode of its own, with its own records. */
const boardKey = (difficulty, mode, track, frets = 0) => `${difficulty}|${mode}${track === 'bass' ? '|bass' : frets ? '|guitar' : ''}${frets ? '|' + frets : ''}`;
const fretsIn = (key) => +(key.split('|')[3] || 0);
const row = (r, key) => { const [difficulty, mode, track = 'guitar'] = key.split('|'); return { ...r, difficulty, mode, track, frets: fretsIn(key), when: when(r.at) }; };

export function addScore(v, songId, { difficulty, mode, track, frets = 0, name = null }, r, at) {
  const song = v.scores[songId] ??= {}, key = boardKey(difficulty, mode, track, frets), board = song[key] ??= [], previous = board[0] ? row(board[0], key) : null;
  if (r.failed || !r.score) return { rank: null, isBest: false, first: false, previous, gain: 0, text: '' };
  const entry = { score: r.score, stars: r.stars, percent: r.percent, fc: r.fc, streak: r.bestStreak, modifiers: [...r.modifiers], at, name };
  let i = board.findIndex(b => r.score > b.score); if (i < 0) i = board.length; board.splice(i, 0, entry); board.length = Math.min(board.length, TOP);
  const rank = i < TOP ? i + 1 : null, isBest = i === 0, first = !previous, gain = previous ? r.score - previous.score : r.score;
  return { rank, isBest, first, previous, gain, text: first ? 'First score on the board' : isBest ? `New best, by ${gain.toLocaleString('en-US')}` : rank ? `Number ${rank} on your board` : `${(-gain).toLocaleString('en-US')} short of your best` };
}
export function scoresFor(v, songId, difficulty, mode, track = 'guitar', frets = mode === 'karaoke' || mode === 'band' || track !== 'guitar' && track !== 'bass' ? 0 : styleOf(difficulty)) {
  const song = v.scores[songId] || {}; if (mode) return (song[boardKey(difficulty, mode, track, frets)] || []).map(r => row(r, boardKey(difficulty, mode, track, frets)));
  return Object.entries(song).filter(([k]) => k.split('|')[0] === difficulty && (k.split('|')[2] || 'guitar') === track && fretsIn(k) === frets).flatMap(([k, b]) => b.map(r => row(r, k))).sort((a, b) => b.score - a.score).slice(0, TOP);
}
/** Best run of a song without Heist perks. */
export function bestScore(v, songId, difficulty) {
  let best = null; for (const [k, b] of Object.entries(v.scores[songId] || {})) { const [d, m] = k.split('|'); if (APART.has(m) || (difficulty && d !== difficulty) || fretsIn(k) !== styleOf(d) || !b[0]) continue; if (!best || b[0].score > best.score) best = row(b[0], k); }
  return best;
}
export function starsFor(v, songId) { const o = {}; for (const [k, b] of Object.entries(v.scores[songId] || {})) { const [d, m] = k.split('|'); if (APART.has(m) || fretsIn(k) !== styleOf(d)) continue; for (const r of b) o[d] = Math.max(o[d] || 0, r.stars); } return o; }
