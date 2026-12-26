/** Pitches, scales and hand positions. A position is five rising pitches, one per fret button: while it lasts, higher on the neck always sounds higher. */
const STEP = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }, NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
export const midi = (s) => { const m = /^([A-G])([#b]?)(-?\d)$/.exec(s); if (!m) throw new Error('bad pitch ' + s); return STEP[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + (+m[3] + 1) * 12; };
export const pitchName = (p) => NAMES[p % 12] + (Math.floor(p / 12) - 1), className = (pc) => NAMES[((pc % 12) + 12) % 12];
export const tonicOf = (key) => { const m = /^([A-G][#b]?)/.exec(key); return m ? midi(m[1] + '0') % 12 : 4; };
export const SCALES = {
  minor: [0, 2, 3, 5, 7, 8, 10], major: [0, 2, 4, 5, 7, 9, 11], dorian: [0, 2, 3, 5, 7, 9, 10], phrygian: [0, 1, 3, 5, 7, 8, 10], mixolydian: [0, 2, 4, 5, 7, 9, 10], lydian: [0, 2, 4, 6, 7, 9, 11],
  harmonic: [0, 2, 3, 5, 7, 8, 11], phrygianDominant: [0, 1, 4, 5, 7, 8, 10], pentMinor: [0, 3, 5, 7, 10], pentMajor: [0, 2, 4, 7, 9], blues: [0, 3, 5, 6, 7, 10], hirajoshi: [0, 2, 3, 7, 8],
  majorRoots: [0, 2, 5, 7, 9], mixoRoots: [0, 2, 5, 7, 10], phrygianRoots: [0, 1, 3, 5, 8, 10], harmonicRoots: [0, 3, 5, 7, 8],   // where power chords may stand: their fifths stay in key
};
export const ROOTS = { major: 'majorRoots', pentMajor: 'majorRoots', lydian: 'majorRoots', mixolydian: 'mixoRoots', phrygian: 'phrygianRoots', phrygianDominant: 'phrygianRoots', harmonic: 'harmonicRoots' };
export const SCALE_NAME = { minor: 'minor', major: 'major', dorian: 'Dorian', phrygian: 'Phrygian', mixolydian: 'Mixolydian', lydian: 'Lydian', harmonic: 'harmonic minor', phrygianDominant: 'Phrygian dominant', pentMinor: 'minor pentatonic', pentMajor: 'major pentatonic', blues: 'blues', hirajoshi: 'Hirajoshi' };
export const inScale = (p, tonic, scale) => SCALES[scale].includes((((p - tonic) % 12) + 12) % 12);
/** The scale tone nearest to p (ties go down). */
export function snap(p, tonic, scale) { for (let d = 0; d < 7; d++) { if (inScale(p - d, tonic, scale)) return p - d; if (inScale(p + d, tonic, scale)) return p + d; } return p; }
/** Moves p by n scale steps. */
export function stepBy(p, n, tonic, scale) { let q = snap(p, tonic, scale); const s = Math.sign(n); for (let k = Math.abs(n); k > 0; k--) do q += s; while (!inScale(q, tonic, scale)); return q; }
/** n rising scale tones from `from` up. skip leaves tones out (1 = every tone, 2 = thirds: an arpeggio). */
export function climb(from, n, tonic, scale, skip = 1) { const out = [snap(from, tonic, scale)]; while (out.length < n) out.push(stepBy(out[out.length - 1], skip, tonic, scale)); return out; }
