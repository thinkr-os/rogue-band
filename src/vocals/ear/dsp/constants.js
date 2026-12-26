/** The ear works at a third of the audio context's 48 kHz. One hop = 3 render quanta = 8 ms, so 125 frames a second. */
export const FS = 16000, HOP = 128, DECIMATE = 3, HOP48 = HOP * DECIMATE;
export const F_LO = 65, F_HI = 1150;
export const hzToMidi = (f) => 69 + 12 * Math.log2(f / 440), midiToHz = (m) => 440 * 2 ** ((m - 69) / 12);
export const dB = (p) => 10 * Math.log10(p + 1e-14);
