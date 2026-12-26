import { addVocals, wordsReady } from '../vocals/chart/index.js';
/**
 * Listens to a song and writes down what is sung: takes the voice out of the mix, then lets the word recogniser hear it. Both run on this PC, from packs/.
 * The separated parts are kept, so the instruments and the singing chart of the same song do not need the work again.
 */
export function createFinder({ library, stems }) {
  return {
    ready: async () => await stems.available().catch(() => false) && await wordsReady().catch(() => false),
    async find(songId, { signal, tags }) {
      const chart = await library.getChart(songId), a = await new OfflineAudioContext(2, 1, 48000).decodeAudioData(await library.getAudio(songId)); signal.throwIfAborted();
      const mix = [a.getChannelData(0), ...(a.numberOfChannels > 1 ? [a.getChannelData(1)] : [])]; let S = await stems.get(songId, ['vocals'], { touch: false }).catch(() => null);
      if (!S) { S = await stems.separate({ channels: mix, sampleRate: a.sampleRate, songId }, { signal, pace: 'quiet' }); await stems.put(S).catch(e => console.warn('parts not stored', e)); } signal.throwIfAborted();
      return (await addVocals(chart || {}, { vocals: S.parts.vocals, mix, sampleRate: S.sampleRate, tags }, { signal, pace: 'quiet' })).vocals;
    },
  };
}
