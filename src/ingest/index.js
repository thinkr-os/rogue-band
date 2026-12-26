import { ANALYSER, chartFromStems } from '../analysis/parts/index.js';
import { SEPARATOR } from '../stems/index.js';
import { addDrums, DRUMS_VERSION } from '../drums/chart/index.js';
import { addVocals, freeWords, VOCALS_VERSION } from '../vocals/chart/index.js';
import { Ingest } from './flow.js';
export { apartOf, choose, isStale, mixed, SOURCES, STAMP } from './rules.js';
/** Taking songs apart, see flow.js, with the real listeners. */
export const createIngest = (o) => new Ingest({ write: { parts: chartFromStems, vocals: addVocals, drums: addDrums }, versions: { stems: SEPARATOR, parts: ANALYSER, vocals: VOCALS_VERSION, drums: DRUMS_VERSION }, decode: decodeSong, release: freeWords, ...o });
async function decodeSong(buf) { const a = await new OfflineAudioContext(2, 1, 48000).decodeAudioData(buf); return { channels: [a.getChannelData(0), ...(a.numberOfChannels > 1 ? [a.getChannelData(1)] : [])], sampleRate: a.sampleRate }; }
