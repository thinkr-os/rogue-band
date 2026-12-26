import { popcount5 } from '../../core/math.js';
import { iniBool, iniNumber } from './ini.js';
import { TempoMap } from './tempo.js';
import { fillDifficulties, trimSustains } from './reduce.js';
import { rateTracks } from './rating.js';
import { audioEnergy, autoPhrases, buildCues, buildSections, densityEnergy } from './structure.js';

/**
 * Format-neutral parse result, in ticks.
 * @typedef {{format:'chart'|'mid', resolution:number, tempos:{tick:number,bpm:number}[], sigs:{tick:number,num:number,den:number}[], sections:{tick:number,name:string}[],
 *   tracks:Object<string,Object<string,{notes:{tick:number,lanes:number,lens:number[],open:boolean,flip?:boolean,hopo?:boolean,strum?:boolean,tap?:boolean,roll?:boolean}[],star:{tick:number,len:number}[],solo:{tick:number,len:number}[]}>>,
 *   song:object, streams:object, offset:number, endTick:number, end?:number}} RawChart
 */
const r4 = (x) => Math.round(x * 1e4) / 1e4;

export const hopoThreshold = (raw, ini = {}) => {
  const f = iniNumber(ini, 'hopo_frequency', 'hopofreq'); if (f > 0 && 'hopo_frequency' in ini) return f;
  if (iniBool(ini, 'eighthnote_hopo')) return Math.floor(raw.resolution / 2) + 1;
  return raw.format === 'mid' ? Math.floor(raw.resolution / 3) + 1 : Math.floor(65 * raw.resolution / 192);
};
function convertNotes(raw, d, tm, shift, thr, cutoff) {
  const out = []; let prev = null;
  for (const n of d.notes) {
    const lanes = n.open && !(n.lanes && raw.format === 'chart') ? 0 : n.lanes, single = popcount5(lanes) <= 1;
    // GH/RB behaviour in .mid: a single note already held inside the previous chord is never an automatic HOPO
    let hopo = !!prev && single && n.tick - prev.tick <= thr && lanes !== prev.lanes && !(raw.format === 'mid' && popcount5(prev.lanes) > 1 && (prev.lanes & lanes));
    if (n.flip) hopo = !hopo; if (n.hopo) hopo = true; if (n.strum) hopo = false;
    let len = Math.max(...n.lens); if (raw.format === 'mid' && len <= cutoff) len = 0;
    const t = tm.time(n.tick) + shift, dur = len > 0 ? tm.time(n.tick + len) - tm.time(n.tick) : 0;
    if (t >= 0) out.push({ t: r4(t), dur: dur > .06 ? r4(dur) : 0, lanes, kind: n.roll ? 3 : n.tap ? 2 : hopo ? 1 : 0 });
    prev = { tick: n.tick, lanes };
  }
  return trimSustains(out, .03, .06);
}
/** Beats follow time signatures, so an odd bar just gets a short last beat. */
function beatGrid(raw, tm, shift, duration) {
  const sigs = raw.sigs.slice().sort((a, b) => a.tick - b.tick); if (!sigs.length || sigs[0].tick > 0) sigs.unshift({ tick: 0, num: 4, den: 4 });
  const beats = [], bars = [], weight = new Map(); let tick = 0, i = 0;
  for (let guard = 0; guard < 20000; guard++) {
    while (i + 1 < sigs.length && sigs[i + 1].tick <= tick) i++;
    const { num, den } = sigs[i], len = Math.max(1, raw.resolution * 4 * num / den), stop = sigs[i + 1] && sigs[i + 1].tick < tick + len ? sigs[i + 1].tick : tick + len, t0 = tm.time(tick) + shift; if (t0 > duration + 1e-6) break;
    const per = Math.max(1, Math.round(num * 4 / den)); weight.set(per, (weight.get(per) || 0) + 1); bars.push(beats.length); for (let k = 0; tick + k < stop - 1e-6; k += raw.resolution) beats.push(tm.time(tick + k) + shift); tick = stop;
  }
  while (beats.length < 2 || beats.at(-1) < duration) { const n = beats.length, p = n > 1 ? beats[n - 1] - beats[n - 2] : 60 / tm.map[0].bpm; beats.push((beats[n - 1] ?? shift) + Math.max(.05, p)); }
  const beatsPerBar = [...weight].sort((a, b) => b[1] - a[1])[0]?.[0] || 4; let first = 0; const lead = beats[1] - beats[0];
  while (beats[0] - lead > -1e-3 && lead > .05) { beats.unshift(beats[0] - lead); first++; }
  let drop = 0; while (beats.length - drop > 2 && beats[drop] < -1e-3) drop++;
  return { bpm: +tm.mainBpm(raw.endTick || tick).toFixed(3), beats: beats.slice(drop).map(b => Math.max(0, r4(b))), beatsPerBar, firstDownbeat: (((first - drop) % beatsPerBar) + beatsPerBar) % beatsPerBar };
}
/**
 * RawChart -> game Chart. `duration` (audio seconds) may be 0 when unknown; pass `audio` {channels, sampleRate} for a real energy curve.
 * song.ini `delay` (ms) overrides the .chart Offset (s); both mean "higher = notes later against the audio".
 */
export function rawToChart(raw, { songId, ini = {}, duration = 0, audio } = {}) {
  const tm = new TempoMap(raw.resolution, raw.tempos), delay = iniNumber(ini, 'delay'), shift = delay ? delay / 1000 : raw.offset || 0;
  const g = raw.tracks.guitar || raw.tracks.coop || raw.tracks.rhythm || raw.tracks.keys || raw.tracks.bass; if (!g) throw new Error('chart has no guitar part');
  const b = raw.tracks.bass && raw.tracks.bass !== g ? raw.tracks.bass : raw.tracks.rhythm && raw.tracks.rhythm !== g ? raw.tracks.rhythm : null;
  const lastT = tm.time(raw.endTick) + shift, endT = raw.end ? tm.time(raw.end) + shift : 0; duration = duration > 1 ? duration : Math.max(lastT + 2, endT);
  const thr = hopoThreshold(raw, ini), cutoff = iniNumber(ini, 'sustain_cutoff_threshold') ?? Math.floor(raw.resolution / 3), tempo = beatGrid(raw, tm, shift, duration);
  const conv = (inst) => Object.fromEntries(Object.entries(inst).map(([d, x]) => [d, convertNotes(raw, x, tm, shift, thr, cutoff).filter(n => n.t < duration)]));
  const charted = Object.keys(g), guitar = fillDifficulties(conv(g), tempo.beats), tracks = { guitar }; if (b) tracks.bass = fillDifficulties(conv(b), tempo.beats);
  const main = g.expert || g.hard || g.medium || g.easy || Object.values(g)[0], span = (p) => ({ t: tm.time(p.tick) + shift, end: tm.time(p.tick + p.len) + shift });
  const energy = audio ? audioEnergy(audio.channels, audio.sampleRate) : densityEnergy(guitar.expert, duration);
  const sections = buildSections(raw.sections.map(s => ({ t: Math.max(0, tm.time(s.tick) + shift), name: s.name })), duration, energy, main.solo.map(span), tempo.beats);
  const star = (Object.values(g).find(d => d.star.length) || main).star; let phrases = [];
  for (const p of star.map(span)) { const q = phrases.at(-1), a = Math.max(p.t, q ? q.end : 0) - 1e-3; if (p.end - a > .1) phrases.push({ t: r4(a), end: r4(p.end - 2e-3) }); }
  if (!phrases.length) phrases = autoPhrases(guitar, tempo, duration);
  const cues = raw.cues?.length ? raw.cues.map(c => ({ t: r4(tm.time(c.tick) + shift), type: c.type, strength: c.strength })) : buildCues(sections);
  return { version: 1, songId, source: raw.format === 'mid' ? 'midi' : 'chart', duration: r4(duration), tempo, sections, cues, energy, phrases, tracks, rating: rateTracks(guitar), charted };
}
/** Replaces the density-based energy of an imported chart by the real loudness once its audio is decoded. */
export function enrichChart(chart, { channels, sampleRate }) {
  const energy = audioEnergy(channels, sampleRate), at = (a, b) => { const v = energy.values.slice(Math.floor(a / energy.hop), Math.max(Math.floor(a / energy.hop) + 1, Math.ceil(b / energy.hop))); return v.length ? +(v.reduce((x, y) => x + y, 0) / v.length).toFixed(3) : .5; };
  const sections = chart.sections.map(s => ({ ...s, energy: at(s.t, s.end) })); return { ...chart, energy, sections, cues: buildCues(sections) };
}
