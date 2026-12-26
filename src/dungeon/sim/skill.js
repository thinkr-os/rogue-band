/** What 85%, 92%, 97% and 99% are made of, per difficulty: [accuracy, slips]. Found by calibrate(), checked by test/dungeonsim.test.mjs. */
import { playPlain } from './play.js';
const TABLE = {
  beginner: [[.7, .3235], [.85, .1551], [.92, .083], [.97, .0296], [.99, .0104]], easy: [[.7, .3286], [.85, .1626], [.92, .0912], [.97, .0392], [.99, .0133]],
  medium: [[.7, .2992], [.85, .148], [.92, .0843], [.97, .0362], [.99, .0104]], hard: [[.7, .2767], [.85, .1348], [.92, .0792], [.97, .0325], [.99, .0118]], expert: [[.7, .2441], [.85, .1266], [.92, .0744], [.97, .033], [.99, .0112]],
};
/** Timing error in seconds (one standard deviation). */
const HANDS = [[.7, .04], [.85, .032], [.92, .026], [.97, .02], [.99, .015]];
const read = (t, x) => { if (x <= t[0][0]) return t[0][1]; for (let i = 1; i < t.length; i++) if (x <= t[i][0]) { const [a, p] = t[i - 1], [b, q] = t[i]; return p * (q / p) ** ((x - a) / (b - a)); } return t[t.length - 1][1]; };
export const handsFor = (accuracy) => read(HANDS, accuracy);
export const slipsFor = (accuracy, difficulty = 'medium') => read(TABLE[difficulty] || TABLE.medium, accuracy);
/** Finds the slips at which somebody hits `accuracy` of these songs. */
export function calibrate(charts, accuracy, difficulty = 'medium', rounds = 9) {
  const hands = handsFor(accuracy), mean = (slips) => charts.reduce((s, chart, i) => s + playPlain({ chart, difficulty, slips, hands, seed: i + 1 }), 0) / charts.length / 100; let lo = .0002, hi = .6;
  for (let k = 0; k < rounds; k++) { const mid = Math.sqrt(lo * hi); if (mean(mid) > accuracy) lo = mid; else hi = mid; } const slips = Math.sqrt(lo * hi); return { slips, accuracy: mean(slips) };
}
