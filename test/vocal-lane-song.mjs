// A synthetic song for the singing lane, and people to sing it. No recordings, no real voices: everything here is made up.
import { rng } from '../src/core/rng.js';
export const BPM = 100, BEAT = 60 / BPM;
/** "Mid-night on the mo-tor-way" → [{text, join}] : hyphens part syllables, a lone + carries the last one on. */
const split = (line) => line.split(' ').flatMap(w => w === '+' ? [{ text: '', join: true }] : w.split('-').map((s, i) => ({ text: s, join: i > 0 })));
/** A sung line: beats and pitches per syllable; `slides` {i: [[beat, semitones]…]} bends syllable i. */
function sung(t, line, beats, tune, { slides = {}, gap = .10, vibrato = true, up = 0 } = {}) {
  const s = split(line), notes = []; let at = t; s.forEach((x, i) => { const b = beats[i % beats.length] * BEAT, midi = tune[i % tune.length] + up, dur = Math.max(.08, b - gap * BEAT), n = { t: +at.toFixed(4), dur: +dur.toFixed(4), midi, text: x.text, kind: 'sung', join: x.join };
    if (slides[i]) n.curve = slides[i].map(([q, c]) => [+(q * BEAT).toFixed(4), c * 100]); else if (vibrato && dur > .7) n.curve = Array.from({ length: Math.floor(dur / .03) }, (_, k) => [k * .03, k * .03 < .25 ? -60 * Math.exp(-k * .03 / .05) : 34 * Math.sin(k * .03 * 2 * Math.PI * 5.6)]); notes.push(n); at += b; }); return notes;
}
function said(t, line, beats, { r = () => .5 } = {}) { let at = t; return split(line).map((x, i) => { const b = beats[i % beats.length] * BEAT, n = { t: +(at + (r() - .5) * .02).toFixed(4), dur: +(b * .82).toFixed(4), midi: 0, text: x.text, kind: 'spoken', join: x.join }; at += b; return n; }); }
/** Voices are lists of lines; each line becomes a phrase. */
function voice(name, lines) { const notes = [], phrases = []; for (const l of lines) { const first = notes.length; notes.push(...l.notes); const a = l.notes[0], z = l.notes.at(-1); phrases.push({ t: a.t, end: +(z.t + z.dur).toFixed(4), first, last: notes.length - 1, star: !!l.star }); } return { name, notes, phrases }; }
const B = (b) => b * BEAT, L = (notes, star = false) => ({ notes, star });

export function makeSong(kind = 'show') {
  const r = rng(11); let voices = [], sections = [], duration = 70;
  if (kind === 'show') {
    const lead = [
      L(sung(B(8), 'Mid-night on the mo-tor-way', [.5, .5, .5, .5, .5, .5, 1.5], [57, 60, 62, 64, 62, 60, 57])),
      L(sung(B(13.5), 'head-lights run-ning home to you', [.5, .5, .5, .5, 1, .5, 2], [57, 60, 64, 67, 65, 64, 62], { slides: { 4: [[0, 0], [.3, 0], [.6, 2], [.9, 2]], 6: [[0, 2], [.25, 0], [1.1, 0], [1.5, -3], [1.9, -3]] } }), true),
      L(sung(B(20.5), 'un-for-get-ta-ble + + night', [.5, .5, .5, .5, .75, .5, 1, 1.5], [60, 62, 64, 65, 67, 69, 67, 64], { slides: { 5: [[0, -2], [.2, 0], [.5, 0]] } })),
      // rap: words, no tune
      L(said(B(28), 'Pull up in the whip with the win-dows down low', [.5, .25, .25, .25, .5, .25, .25, .25, .25, .5, .5], { r })),
      L(said(B(32), 'count it by the hour while the eng-ine runs slow', [.25, .25, .25, .25, .5, .25, .25, .25, .25, .5, .5], { r })),
      L(said(B(36), 'ev-ery-bo-dy talk-ing but no-bo-dy real-ly know what I am on', [.25], { r }), true),
      L(said(B(40), 'click clack back to the block where it all be-gan', [.5, .5, .5, .25, .25, .5, .25, .25, .25, .25, .5], { r })),
      // sung again after a rest, now with two more voices
      L(sung(B(54), 'Hold me through the fire', [1, 1, .5, .5, 1.5, 1], [64, 67, 69, 67, 72, 71])),
      L(sung(B(61), 'burn the whole sky down', [1, .5, 1, 1, 2.5], [69, 67, 69, 72, 76]), true),
      L(sung(B(70), 'one more time', [1, 1, 3], [67, 69, 64])),
    ];
    const high = [L(sung(B(54), 'Hold me through the fire', [1, 1, .5, .5, 1.5, 1], [67, 71, 72, 71, 76, 74])), L(sung(B(61), 'burn the whole sky down', [1, .5, 1, 1, 2.5], [72, 71, 72, 76, 79])), L(sung(B(71), 'ooh all night', [1, .5, 2.5], [72, 74, 71]))];
    const low = [L(sung(B(61), 'burn the whole sky down', [1, .5, 1, 1, 2.5], [64, 62, 64, 67, 71]))];
    voices = [voice('Lead', lead), voice('High', high), voice('Low', low)]; sections = [['Intro', 'intro', 0], ['Verse', 'verse', 8], ['Rap', 'verse', 28], ['Break', 'breakdown', 44], ['Chorus', 'chorus', 54]]; duration = B(82);
  } else if (kind === 'rap') { // dense: eight syllables a second at the end
    const words = 'mon-ey on the ta-ble got my peo-ple on the way and we nev-er go-ing home to-day but the cit-y nev-er sleeps so we are up a-gain'.split(' '), lines = []; let k = 0; const take = (n) => Array.from({ length: n }, () => words[k++ % words.length]).join(' ');
    for (let i = 0; i < 12; i++) lines.push(L(said(B(6 + i * 4), take(i < 4 ? 7 : i < 8 ? 9 : 14), [i < 4 ? .4 : i < 8 ? .28 : .2], { r }), i % 4 === 3)); voices = [voice('Lead', lines)]; duration = B(60); sections = [['Verse', 'verse', 0]];
  } else if (kind === 'scripts') {
    const P = [['Für dich, gar-çon, Ža-lu-dy', 0], ['Señ-or-i-ta, ¿dón-de es-tás?', 0], ['Мил-ли-он а-лых роз', 0], ['Τα παι-διά του Πει-ραι-ά', 0], ['よ-る の ひ-か-り', 0], ['사-랑 해-요 그-대', 0], ['月-亮 代-表 我-的 心', 0], ['يا لي-ل يا عي-ن', 0], ['तुम ही हो', 0], ['ความ-รัก ของ เรา', 0], ['Đường về nhà xa', 0], ['Donau-dampf-schiff-fahrts-ge-sell-schafts-ka-pi-tän', 0], ['שלום על-יכם', 1]];
    voices = [voice('Lead', P.map(([s, sp], i) => L(sp ? said(B(6 + i * 6), s, [1]) : sung(B(6 + i * 6), s, s.length > 40 ? [.5] : [.75], [60, 62, 64, 65, 64, 62], {}))))]; duration = B(6 + P.length * 6 + 4); sections = [['Verse', 'verse', 0]];
  } else if (kind === 'nowords') {
    voices = [voice('Lead', [0, 1, 2, 3].map(i => L(sung(B(6 + i * 7), 'a a a a a', [1, .5, .5, 1, 2], [60, 64, 67, 65, 62], { up: i, slides: { 3: [[0, 0], [.4, 0], [.8, -3]] } }).map(n => ({ ...n, text: '' })), i === 2)))]; duration = B(40); sections = [['Verse', 'verse', 0]];
  } else if (kind === 'duet') { // a rapper over a singer, and a harmony with words of its own
    voices = [voice('Lead', [L(sung(B(6), 'All the lights are go-ing out', [1, .5, .5, 1, .5, .5, 2], [60, 62, 64, 67, 65, 64, 62])), L(sung(B(14), 'and we will nev-er be a-lone', [.5, .5, .5, .5, .5, 1, .5, 2], [60, 62, 64, 65, 67, 69, 67, 64])), L(sung(B(22), 'All the lights are go-ing out', [1, .5, .5, 1, .5, .5, 2], [60, 62, 64, 67, 65, 64, 62]))]), voice('Rap', [L(said(B(7), 'yeah turn them off one by one', [.5], { r })), L(said(B(15), 'no-bo-dy no-bo-dy no', [.4], { r })), L(sung(B(23), 'ooh la la la', [1, .5, .5, 2], [67, 69, 71, 72]))])]; duration = B(32); sections = [['Chorus', 'chorus', 0]];
  } else if (kind === 'long') { // an 80-minute mix, mostly rap
    const words = Array.from({ length: 2600 }, (_, i) => { const c = 'bcdfghklmnprstvw', v = 'aeiou'; let s = ''; const n = r.int(1, 3); for (let k = 0; k < n; k++) s += c[r.int(0, 15)] + v[r.int(0, 4)] + (r() < .4 ? c[r.int(0, 15)] : ''); return s; }), lines = []; for (let t = 8; t < 4780; t += 3) lines.push(L((r() < .75 ? said(t, Array.from({ length: 9 }, () => words[Math.floor(r() * r() * words.length)]).join(' '), [.45], { r }) : sung(t, Array.from({ length: 5 }, () => words[Math.floor(r() * r() * words.length)]).join(' '), [.8], [60, 64, 62, 67, 65], {})), r() < .1)); voices = [voice('Lead', lines)]; duration = 4800; sections = [['Mix', 'verse', 0]];
  }
  const beats = []; for (let t = 0; t <= duration; t += BEAT) beats.push(+t.toFixed(5)); const all = voices.flatMap(v => v.notes).filter(n => n.kind === 'sung').map(n => n.midi);
  const S = sections.map(([name, k, b], i) => ({ t: B(b), end: i + 1 < sections.length ? B(sections[i + 1][2]) : duration, name, kind: k, energy: k === 'chorus' ? .9 : .55 })); S[0].t = 0;
  return { version: 1, songId: 'vocal-' + kind, source: 'demo', duration, tempo: { bpm: BPM, beats, beatsPerBar: 4, firstDownbeat: 0 }, sections: S, cues: [], energy: { hop: .1, values: Array(Math.ceil(duration * 10)).fill(.6) }, phrases: [], tracks: { guitar: {} }, rating: {}, vocals: { voices, lyrics: kind === 'nowords' ? 'none' : 'lrc', lang: 'en', range: all.length ? [Math.min(...all), Math.max(...all)] : [48, 72] } };
}

/** Somebody at a microphone. skill 1 = a professional, 0 = the last guest at a wedding. Produces the voice frames of docs/BAND.md, 100 a second, `delay` seconds late. */
export class Singer {
  constructor(chart, { voice = 0, skill = .9, octave = 0, seed = 1, delay = .045 } = {}) { this.v = chart.vocals.voices[Math.min(voice, chart.vocals.voices.length - 1)]; this.lead = chart.vocals.voices[0]; this.r = rng(seed); this.skill = skill; this.octave = octave; this.delay = delay; this.t = -5; this.i = 0; this.off = 0; this.want = 0; this.pitch = 60; this.f = { t: 0, player: 0, midi: 0, clarity: 0, level: 0, onset: 0, voiced: false }; }
  seek(t) { this.t = t; this.i = 0; }
  /** Calls fn(frame, songTime) for every frame that has arrived by `now`. */
  run(now, fn) {
    while (this.t + this.delay < now) {
      const t = this.t += .01, own = this.v.notes, N = own.some(n => Math.abs(n.t - t) < 6) ? own : this.lead.notes, lag = (1 - this.skill) * .11; if (N !== this.N) { this.N = N; this.i = 0; } while (this.i + 1 < N.length && N[this.i + 1].t + lag <= t) this.i++;
      const n = N[this.i], inside = n && t >= n.t + lag && t < n.t + n.dur - .01, f = this.f; if (inside && this.last !== n) { this.last = n; this.want = (this.r() + this.r() - 1) * (1 - this.skill) * 5; this.off += -1.6 * (1 - this.skill * .8); f.onset = 1; if (n.kind === 'spoken' && this.r() > .55 + this.skill * .45) this.mute = n; } else f.onset = 0;
      this.off += (this.want - this.off) * .05; f.t = t * 1000; if (inside && this.mute !== n) { const c = n.curve; let b = 0; if (c) { const dt = t - n.t; let k = 0; while (k + 1 < c.length && c[k + 1][0] <= dt) k++; const a = c[k], z = c[k + 1]; b = (z ? a[1] + (z[1] - a[1]) * Math.min(1, Math.max(0, (dt - a[0]) / (z[0] - a[0] || 1))) : a[1]) / 100; }
        const goal = n.kind === 'spoken' ? 50 + 3 * Math.sin(t * 9) : n.midi + b + this.off + this.octave * 12; this.pitch += (goal - this.pitch) * (Math.abs(goal - this.pitch) > 8 ? 1 : .35); f.midi = this.pitch + .12 * Math.sin(t * 36); f.voiced = true; f.clarity = .92; f.level = Math.min(1, .5 + .25 * Math.min(1, (t - n.t) * 8) + .05 * Math.sin(t * 50)); } else { f.midi = 0; f.voiced = false; f.clarity = 0; f.level = Math.max(0, f.level - .08); }
      fn(f, t);
    }
  }
}
