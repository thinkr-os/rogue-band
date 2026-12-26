/**
 * The kits as numbers. Frequencies in Hz, times in seconds (decay = time constant), amounts 0..1.
 * electric: 0 = wood, skin and brass, 1 = a drum machine. grit = how hard the whole kit leans on its microphones.
 */
export const KITS = {
  house: {
    name: 'House kit', blurb: 'The club\'s own drums. Dry, warm and never in the way.', electric: 0, grit: 1.1, box: 0,
    kick: { f: 54, top: 175, drop: .012, decay: .062, click: .75, clickF: 3500 }, snare: { f: 192, body: .7, ring: .042, wires: .075, air: 11000, crack: .9 }, hat: { decay: .026, lo: 4800, noise: .5 },
    tom: { f: 130, decay: .1, skin: .7 }, floor: { f: 84, decay: .13, skin: .7 }, crash: { decay: .42, lo: 700, bright: .95 }, room: { time: .3, size: .5, mix: .14, damp: .5 },
  },
  rock: {
    name: 'Arena kit', blurb: 'Deep snare, big room. Made for the back row.', electric: 0, grit: 1.5, box: 0,
    kick: { f: 51, top: 200, drop: .013, decay: .078, click: 1, clickF: 4100 }, snare: { f: 176, body: .85, ring: .055, wires: .1, air: 12000, crack: 1.1 }, hat: { decay: .036, lo: 4300, noise: .6 },
    tom: { f: 118, decay: .13, skin: .85 }, floor: { f: 74, decay: .17, skin: .85 }, crash: { decay: .6, lo: 600, bright: 1.1 }, room: { time: .9, size: 1.05, mix: .26, damp: .35 },
  },
  808: {
    name: '808', blurb: 'A box of transistors with a bad attitude.', electric: 1, grit: 1.3, box: 0,
    kick: { f: 48, top: 135, drop: .02, decay: .2, click: .45, clickF: 2600 }, snare: { f: 185, body: .6, ring: .035, wires: .055, air: 13000, crack: 1 }, hat: { decay: .02, lo: 7000, noise: .15 },
    tom: { f: 135, decay: .11, skin: .2 }, floor: { f: 88, decay: .15, skin: .2 }, crash: { decay: .36, lo: 5200, bright: 1 }, room: { time: .35, size: .5, mix: .05, damp: .4 },
  },
  garage: {
    name: 'Garage kit', blurb: 'Dented cymbals, taped-up snare, one microphone.', electric: 0, grit: 2.6, box: 4,
    kick: { f: 62, top: 150, drop: .016, decay: .05, click: .6, clickF: 2500 }, snare: { f: 218, body: 1, ring: .085, wires: .08, air: 7600, crack: .8 }, hat: { decay: .06, lo: 3200, noise: .8 },
    tom: { f: 148, decay: .08, skin: 1 }, floor: { f: 98, decay: .105, skin: 1 }, crash: { decay: .36, lo: 480, bright: .7 }, room: { time: .38, size: .35, mix: .3, damp: .6 },
  },
};
export const STYLES = ['song', ...Object.keys(KITS).sort((a, b) => ['house', 'rock', 'garage', '808'].indexOf(a) - ['house', 'rock', 'garage', '808'].indexOf(b))];
/** Weighted mix of kits: {house: .7, 808: .3}. Frequencies and times mix on a log scale. */
export function blend(weights) {
  const list = Object.entries(weights).filter(([k, w]) => KITS[k] && w > 0), sum = list.reduce((s, [, w]) => s + w, 0); if (!list.length) return structuredClone(KITS.house);
  const mix = (get) => { const v = list.map(([k]) => get(KITS[k])); if (typeof v[0] === 'object') return Object.fromEntries(Object.keys(v[0]).map(key => [key, mix(k => get(k)[key])])); if (typeof v[0] !== 'number') return undefined; const log = v.every(x => x > 0); let s = 0; list.forEach(([, w], i) => { s += (log ? Math.log(v[i]) : v[i]) * w / sum; }); return log ? Math.exp(s) : s; };
  return mix(k => k);
}
