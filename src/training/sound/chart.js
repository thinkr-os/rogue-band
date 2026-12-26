import { bisect } from '../../core/math.js';
import { DIFFICULTIES } from '../../core/types.js';
const KIND = { count: 'intro', turn: 'build', vamp: 'breakdown', end: 'outro', listen: 'verse', play: 'verse', song: 'chorus' }, LEVEL = [.35, .5, .7, .9];
/**
 * The endless chart of a training session (Chart in core/types.js, source 'live'): everything only ever grows at the end, so a GameSession,
 * the highway and the ShowState can hold on to it for the whole session. All difficulties share one list, because a riff is already written
 * for the player. Extras: `ghosts` are the notes of a listen-first pass (to show, never to judge), `riffs` one entry per stretch of music.
 */
export class RiffChart {
  constructor() {
    this.version = 1; this.songId = 'training'; this.source = 'live'; this.live = true; this.title = 'The Woodshed'; this.duration = 0; this.tempo = { bpm: 120, beats: [], beatsPerBar: 4, firstDownbeat: 0 }; this.sections = [{ t: 0, end: 0, name: 'Count-in', kind: 'intro', energy: .4 }]; this.cues = []; this.phrases = []; this.energy = { hop: .1, values: [] };
    const notes = []; this.tracks = { guitar: Object.fromEntries(DIFFICULTIES.map(d => [d, notes])) }; this.rating = Object.fromEntries(DIFFICULTIES.map(d => [d, 0])); this.ghosts = []; this.riffs = [];
  }
  get notes() { return this.tracks.guitar.expert; }
  /** Appends one stretch: item {kind, name, t0, t1, beats, beatsPerBar, bpm, level 0..3, phrase}, notes in chart time. */
  add(item, notes = [], ghosts = []) {
    const { t0, t1, beats } = item, b = this.tempo.beats, len = (t1 - t0) / beats; for (let i = 0; i < beats; i++) b.push(t0 + i * len); this.duration = t1;
    const s = this.sections.at(-1), kind = item.kind === 'play' && item.level > 2 ? 'chorus' : KIND[item.kind], energy = LEVEL[item.level ?? 1] ?? .5; if (t0 > 0) s.end = t0; if (this.sections.length === 1 && t0 === 0) Object.assign(s, { end: t1, name: item.name, kind, energy }); else this.sections.push({ t: t0, end: t1, name: item.name, kind, energy });
    const v = this.energy.values; while (v.length * .1 < t1) { const t = v.length * .1, ph = ((t - t0) / len) % 1; v.push(+(energy * (.86 + .14 * Math.exp(-Math.max(0, ph) * 4))).toFixed(3)); }
    if (notes.length) { this.notes.push(...notes); if (item.phrase) this.phrases.push({ t: t0 - .02, end: t1 - .03 }); if (item.kind === 'play' || item.kind === 'song') this.cues.push({ t: t0, type: 'hit', strength: .5 }); } if (ghosts.length) this.ghosts.push(...ghosts);
    this.riffs.push({ id: item.id, kind: item.kind, name: item.name, t: t0, end: t1, bpm: item.bpm, hidden: item.hidden || false }); if (this.ghosts.length > 400) this.ghosts.splice(0, 200); if (this.riffs.length > 400) this.riffs.splice(0, 200);
  }
  /** The tempo fields describe one meter at a time: called when the music being heard changes. */
  now(item) { const t = this.tempo; t.bpm = +item.bpm.toFixed(3); if (item.beatsPerBar !== t.beatsPerBar || (item.beat0 - t.firstDownbeat) % item.beatsPerBar) { t.beatsPerBar = item.beatsPerBar; t.firstDownbeat = item.beat0 % item.beatsPerBar; } }
  beatIndex(t) { return Math.max(0, bisect(this.tempo.beats, t + 1e-4)); }
}
