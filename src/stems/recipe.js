/**
 * Which nets take a song apart, in which order. Each hears the mix; less: without these parts, as far as they are known by then.
 * want: parts to take from that net; a part wanted from several nets becomes the mean of their answers. share: how much of the time it takes, for the progress bar. A net used twice keeps one overlap and one edge.
 * Why this order (test/stems-mix.py, SDR over 9 songs / 8 held-out mixes): guitar 3.1 / 8.1 dB as the mean of both, 2.5 / 7.8 and 2.6 / 7.1 from one alone; voice 8.9 / 11.3 without that guitar, 8.6 / 10.8 straight from the mix.
 * overlap: how much neighbouring chunks share, edge: how much of a chunk's ends is thrown away, both in samples at 44.1 kHz.
 */
export const PASSES = [
  { pack: 'stems-guitar', want: ['guitar'], overlap: 97020, edge: 8820, share: 3 },
  { pack: 'stems-band', want: ['guitar'], overlap: 85995, edge: 0, share: 1 },
  { pack: 'stems-band', less: ['guitar'], want: ['drums', 'bass', 'vocals', 'keys'], overlap: 85995, edge: 0, share: 1 },
];
/** Demucs alone, for somebody who does not have the guitar net (its page may close one day). A little less guitar, everything else nearly the same. */
export const ALONE = [{ pack: 'stems-band', want: ['guitar', 'drums', 'bass', 'vocals', 'keys'], overlap: 85995, edge: 0, share: 1 }];
/** Without a graphics device: Demucs alone, on one CPU thread. `pack` holds the runtime, `weights` is the pack the GPU uses too. */
export const CPU_PASS = { pack: 'stems-cpu', weights: 'stems-band', want: ['guitar', 'drums', 'bass', 'vocals', 'keys'], overlap: 85995, edge: 0, share: 1 };
/** Raise it when the parts of a song would come out differently: other nets, another order, another mixture. Kept with the stored parts, so older ones can be found and done again. */
export const SEPARATOR = 2;
export const MODEL = 'melband-guitar+htdemucs-6s';
export const LONGEST = 15 * 60; // seconds; a 60-minute mix would need 10 GB of memory
