import { settings } from './settings.js';
/** How many frets a difficulty uses when nobody says otherwise. The setting `frets` (0 = this, or 3, 4, 5) puts every difficulty on the same number. */
export const OWN_FRETS = { beginner: 3, easy: 3, medium: 4, hard: 5, expert: 5 };
export const FRET_STYLES = [3, 4, 5];
export const fretsOf = (difficulty) => FRET_STYLES.includes(settings.v.frets) ? settings.v.frets : OWN_FRETS[difficulty] || 5;
/** The style as records count it: 0 = the difficulty's own number. */
export const styleOf = (difficulty, frets = settings.v.frets) => FRET_STYLES.includes(frets) && frets !== OWN_FRETS[difficulty] ? frets : 0;
/** FRETS[difficulty] as it is set right now. */
export const FRETS = Object.defineProperties({}, Object.fromEntries(Object.keys(OWN_FRETS).map(d => [d, { enumerable: true, get: () => fretsOf(d) }])));
