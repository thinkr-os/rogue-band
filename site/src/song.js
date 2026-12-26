// "Use my song": the game's own ear (src/analysis), on one song, in the visitor's browser. Nothing here can send anything:
// the page's security policy only lets it talk to the site it came from.
import { analyzeSong } from '../../src/analysis/index.js';

const LONGEST = 12 * 60; // seconds
const PASSAGE = [16, 36]; // seconds: long enough to get going, short enough to try again

export class SongError extends Error {}

/** @param {File} file  @param {AudioContext} ctx  @param {(p: number, what: string) => void} progress */
export async function readSong(file, ctx, progress) {
  if (file.size > 150e6) throw new SongError('That file is too big for this page. The game itself takes it.');
  progress(0, 'Opening it');
  let buffer;
  try {
    buffer = await ctx.decodeAudioData(await file.arrayBuffer());
  } catch {
    throw new SongError('This browser cannot play that file. Try an MP3, M4A, WAV or FLAC.');
  }
  if (buffer.duration < 12) throw new SongError('That one is too short to play. Try a whole song.');
  if (buffer.duration > LONGEST) throw new SongError('That one is over 12 minutes. The game itself takes long mixes, this page does not.');
  const channels = [buffer.getChannelData(0)];
  if (buffer.numberOfChannels > 1) channels.push(buffer.getChannelData(1));
  const peaks = outline(channels[0]);
  progress(0, 'Listening to it', peaks);
  const chart = await analyzeSong({ channels, sampleRate: buffer.sampleRate, songId: 'visitor' }, { onProgress: ({ progress: p }) => progress(p, p < 0.6 ? 'Listening to it' : 'Writing your part', peaks) });
  const { from, to } = bestPassage(chart);
  const notes = Object.fromEntries(['easy', 'medium', 'hard'].map((d) => [d, chart.tracks.guitar[d].filter((n) => n.lanes && n.t >= from && n.t < to - 0.1).map((n) => [n.t, n.dur > 0.2 ? Math.min(n.dur, to - n.t) : 0, n.lanes])]));
  if (notes.easy.length < 6) throw new SongError('There is not much to play in that one. Try something with a beat.');
  return { title: tidy(file.name), own: true, from, to, beats: chart.tempo.beats, firstBar: chart.tempo.beats[chart.tempo.firstDownbeat] ?? chart.tempo.beats[0], notes, tracks: [{ buffer, at: 0 }], peaks, duration: buffer.duration, passage: [from, to], all: Object.fromEntries(Object.keys(notes).map((d) => [d, chart.tracks.guitar[d].filter((n) => n.lanes).map((n) => [n.t, n.lanes])])) };
}

/** The loudest chorus or drop, with a bar in front of it. */
export function bestPassage({ sections, tempo, duration, tracks }) {
  const beats = tempo.beats, bar = beats.length > 8 ? (beats[8] - beats[0]) / 2 : 2;
  const playable = (s) => tracks.guitar.medium.filter((n) => n.t >= s.t && n.t < s.t + PASSAGE[1]).length;
  const worth = (s) => s.energy + (s.kind === 'chorus' || s.kind === 'drop' ? 0.5 : 0) + Math.min(0.4, playable(s) / 100) - (duration - s.t < PASSAGE[0] ? 1 : 0);
  const best = sections.reduce((a, b) => (worth(b) > worth(a) ? b : a), sections[0] || { t: 0, end: duration, energy: 0 });
  const from = Math.max(0, best.t - bar);
  const to = Math.min(duration - 0.3, Math.max(from + PASSAGE[0], Math.min(best.end, from + PASSAGE[1])));
  return { from, to };
}

/** How loud the song is along its way, in 200 steps from 0 to 1. */
function outline(x) {
  const size = Math.floor(x.length / 200), rms = Array.from({ length: 200 }, (_, i) => { let sum = 0; for (let j = i * size, end = j + size; j < end; j += 16) sum += x[j] * x[j]; return Math.sqrt(sum / (size / 16)); }), top = Math.max(...rms) || 1;
  return rms.map((v) => v / top);
}

const tidy = (name) => name.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/^\d{1,2}[\s._-]+/, '').replace(/[_]+/g, ' ').trim().slice(0, 60) || 'Your song';
