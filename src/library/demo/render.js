import { SR, mixInto } from './dsp.js';
import { partsOf, renderPart } from './band.js';
import { master } from './master.js';
import { encodeWav } from '../wav.js';
import { SONGS } from './songs/index.js';
export const songById = (id) => SONGS.find(s => s.meta.id === id);
export const jobsOf = (id) => partsOf(songById(id).mix);
const scores = new Map(), scoreOf = (id) => scores.get(id) || scores.set(id, songById(id).build()).get(id); let bus = null;
/** Worker-side operations. `add` sums pieces as they arrive so only a few are ever in memory; `finish` masters the sum. */
export const OPS = {
  part({ id, part }) { return renderPart(scoreOf(id), songById(id).mix.stems, part); },
  add({ id, part, piece: { l, r, at } }) { bus ??= Array.from({ length: 4 }, () => new Float32Array(Math.ceil(scoreOf(id).duration * SR))); const s = songById(id).mix.stems[part.stem], g = s.gain ?? 1; mixInto(bus[0], l, at, g); mixInto(bus[1], r, at, g); if (s.lead) { mixInto(bus[2], l, at, g); mixInto(bus[3], r, at, g); } },
  finish({ id }) { const b = bus, fade = Math.round(1.2 * SR); bus = null; for (const x of b) for (let i = 0, n = x.length; i < fade; i++) x[n - 1 - i] *= (i / fade) ** 1.5; const r = master(b, songById(id).mix); return { mix: encodeWav(r.mix, SR), lead: encodeWav(r.lead, SR), loudness: r.loudness, duration: r.mix[0].length / SR }; }
};
