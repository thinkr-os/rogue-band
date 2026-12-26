// Stand-ins for the hardware and data the UI needs: a big library with printed covers, a silent audio clock and a fake guitar on the real InputManager.
import { Emitter } from '../src/core/events.js';
import { rng, hash } from '../src/core/rng.js';
import { DIFFICULTIES } from '../src/core/types.js';
import { query, markDuplicates } from '../src/library/search.js';
import { fakeChart } from './lib/fakeChart.js';
import { Guitar, PadHost, HidHost, PADS } from './input-fakes.js';
import { InputManager } from '../src/input/index.js';
import { highwayLayout, boardToScreen, BOARD } from '../src/render/highway/layout.js';

const A = ['Moth Parade', 'The Unpaid Interns', 'Velvet Crowbar', 'DJ Leftovers', 'Sister Diesel', 'Ghost Payroll', 'Ñandú', 'Big Lou & The Receipts', 'Kid Asbestos', 'Mortgage', 'Lady Static', 'Ölüm Diskosu', 'Concrete Uncle', 'Yung Parking Ticket', 'The The Band', 'Saint Bernard', 'Hexa', '砂の城', 'Molly Volta', 'Rubber Priest', 'Cousin Trouble', 'Night Bus 44', 'Paperboy Hex', 'The Slow Elevator'];
const W1 = ['Midnight', 'Cheap', 'Electric', 'Broken', 'Golden', 'Third', 'Last', 'Plastic', 'Sweet', 'Dead', 'Loud', 'Paper', 'Burning', 'Wrong', 'Heavy', 'Empty'], W2 = ['Taxi', 'Teeth', 'Summer', 'Machine', 'Parade', 'Money', 'Kitchen', 'Thunder', 'Letters', 'Tigers', 'Basement', 'Weather', 'Radio', 'Knuckles', 'Halo', 'Engine'];
const LONG = ['A Very Long Title That Somebody Clearly Typed While Angry at a Music Shop Clerk in Rotterdam (Extended Club Version)', 'Supercalifragilisticantidisestablishment', 'I', '100% (feat. Kid Asbestos, Molly Volta & Night Bus 44)', '真夜中のギター', 'Don\'t "Quote" <b>Me</b> & Co.'];
const OFFSET = { beginner: -2.6, easy: -1.5, medium: 0, hard: 1.9, expert: 3.4 };
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

function cover(i) {
  const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'), r = rng(i + 99), h1 = r.int(0, 359), h2 = (h1 + r.int(60, 200)) % 360; const g = x.createLinearGradient(0, 0, 256, 256); g.addColorStop(0, `hsl(${h1} 70% ${r.int(18, 60)}%)`); g.addColorStop(1, `hsl(${h2} 60% ${r.int(10, 50)}%)`); x.fillStyle = g; x.fillRect(0, 0, 256, 256);
  for (let k = 0; k < 9; k++) { x.fillStyle = `hsla(${r.int(0, 359)} 80% ${r.int(20, 85)}% / .8)`; x.beginPath(); if (r() < .5) x.arc(r.int(0, 256), r.int(0, 256), r.int(12, 80), 0, 7); else x.rect(r.int(0, 220), r.int(0, 220), r.int(20, 130), r.int(10, 90)); x.fill(); } x.fillStyle = 'rgba(255,255,255,.9)'; x.font = '900 40px Arial'; x.fillText(A[i % A.length].slice(0, 8), 14, 236); return c.toDataURL('image/jpeg', .8);
}

export class MockLibrary extends Emitter {
  folders = [{ key: 'f1', name: 'MUSIC', state: 'granted', count: 0 }]; needsPermission = false; canPickFolders = true;
  constructor({ count = 240, analyzed = .55, dur = 0, locked = false } = {}) {
    super(); this.dur = dur; const r = rng(4), covers = Array.from({ length: count ? 18 : 0 }, (_, i) => cover(i)); this.songs = [];
    for (let i = 0; i < count; i++) {
      const art = r() < .72, artist = i % 41 === 7 ? '' : r.pick(A), seconds = i % 53 === 9 ? 4210 : r.int(135, 330), bpm = r.int(68, 178), hard = r.range(-1.6, 1.6);
      this.songs.push({ id: 's' + i, title: i % 37 === 5 ? LONG[(i / 37 | 0) % LONG.length] : `${r.pick(W1)} ${r.pick(W2)}${i % 9 === 4 ? ' (Remix)' : ''}`, artist, album: r() < .8 ? `${r.pick(W2)} ${r.pick(W2)}` : '', year: r.int(1988, 2026), duration: seconds, path: `MUSIC/${artist || 'misc'}/${i}.mp3`, folder: artist || 'misc', size: 5e6 + i, kind: i % 60 === 3 ? 'chartfolder' : 'file', artUrl: art ? r.pick(covers) : null, analyzed: false, available: !locked, addedAt: Date.now() - i * 864e5, truth: { dur: seconds, bpm, hard } });
    }
    this.songs.forEach((s, i) => { if (i % Math.round(1 / Math.max(.01, analyzed)) === 0 || r() < analyzed) this.analyze(s.id, true); }); markDuplicates(this.songs); this.folders[0].count = count; if (!count) this.folders = []; if (locked) { this.needsPermission = true; this.folders[0].state = 'prompt'; }
  }
  analyze(id, quiet) { const s = this.songs.find(x => x.id === id); if (!s || s.analyzed) return; s.analyzed = true; s.bpm = s.truth.bpm; s.rating = Object.fromEntries(DIFFICULTIES.map(d => [d, clamp(4.4 + OFFSET[d] + s.truth.hard, .5, 10)])); if (!quiet) this.emit('change', {}); }
  query(q) { return query(this.songs, q); }
  get(id) { return this.songs.find(s => s.id === id) || null; }
  async restore() { } async getAudio() { return WAV.slice(0); }
  async getChart(id) { const s = this.get(id); if (!s?.analyzed) return null; return this.chartOf(s); }
  chartOf(s) { const c = fakeChart({ bpm: s.bpm || 120, duration: this.dur || Math.min(260, s.duration || 60), seed: hash(s.id) % 1000 + 1 }); return { ...c, songId: s.id, rating: s.rating || c.rating }; }
  async putChart() { } async updateMeta(id, m) { Object.assign(this.get(id) || {}, m); this.emit('change', {}); }
  async reconnect() { this.needsPermission = false; for (const f of this.folders) f.state = 'granted'; for (const s of this.songs) s.available = true; this.emit('folders', this.folders); this.emit('change', {}); }
  async pickFolder() { const n = this.songs.length, r = rng(n + 1); for (let i = 0; i < 12; i++) this.songs.push({ id: 'n' + n + i, title: `${r.pick(W1)} ${r.pick(W2)}`, artist: r.pick(A), album: '', duration: 200, path: `NEW/${i}.mp3`, folder: 'NEW', size: 1, kind: 'file', artUrl: null, analyzed: false, available: true, addedAt: Date.now(), truth: { dur: 200, bpm: 120, hard: 0 } }); this.folders = [...this.folders, { key: 'f' + n, name: 'NEW', state: 'granted', count: 12 }]; this.emit('folders', this.folders); this.emit('change', {}); return { added: 12 }; }
  async pickFiles() { return this.pickFolder(); } async addDrop() { return this.pickFolder(); } async addFiles() { return this.pickFolder(); } async rescan() { } prioritize() { }
  async removeFolder(k) { this.folders = this.folders.filter(f => f.key !== k); this.emit('folders', this.folders); this.emit('change', {}); }
  exportChart(meta) { return new Blob([meta.title], { type: 'application/zip' }); }
}

/** Silent player: the same transport calls as src/audio/index.js on a wall clock. `speed` makes songs pass quicker. */
export class MockAudio extends Emitter {
  bands = { bass: 0, mid: 0, high: 0, rms: 0 }; state = 'idle'; sounds = []; #t = 0; #at = 0; #rate = 1; #loop = null;
  constructor({ speed = 1 } = {}) { super(); this.speed = speed; }
  async init() { this.ctx ??= new AudioContext(); }
  async load(b, { onProgress } = {}) { for (let i = 1; i <= 5; i++) { await new Promise(r => setTimeout(r, this.loadDelay ?? 30)); onProgress?.(i / 5); } return { analysis: {} }; }
  play({ at = 0, leadIn = 3, rate = 1 } = {}) { this.#t = at - leadIn / this.speed; this.#at = performance.now(); this.#rate = rate; this.state = 'playing'; }
  pause() { this.#t = this.songTime; this.state = 'paused'; } resume({ leadIn = 0 } = {}) { this.#t -= leadIn / this.speed; this.#at = performance.now(); this.state = 'playing'; } stop() { this.#t = this.songTime; this.state = 'idle'; }
  seek(t) { this.#t = t; this.#at = performance.now(); } setRate(r) { this.#t = this.songTime; this.#at = performance.now(); this.#rate = r; } loop(a, b) { this.#loop = [a, b]; }
  songTimeAt(ms) { return this.state === 'playing' ? this.#t + (ms - this.#at) / 1000 * this.#rate * this.speed : this.#t; } get songTime() { return this.songTimeAt(performance.now()); }
  sfx(n) { this.sounds.push(n); if (this.sounds.length > 400) this.sounds.splice(0, 200); } crowd() { } starFx() { } whammy() { } setGuitarMuted() { } setAcoustics() { } updateListener() { } menuMusic(on) { this.music = on; }
}

export class MockLive extends Emitter {
  state = 'idle'; stats = { latencyMs: 640, level: .5 }; bands = { bass: .4, mid: .4, high: .3, rms: .4 };
  constructor({ error } = {}) { super(); this.error = error; }
  async listInputs() { return [{ deviceId: 'a', label: 'Line In (USB Interface)' }, { deviceId: 'b', label: 'Stereo Mix' }]; }
  async start() { if (this.error) throw new Error('Chrome shared the tab without its sound.'); this.state = 'listening'; this.emit('state', { state: 'listening' }); this.t0 = performance.now() + 3000; this.chart = { ...fakeChart({ duration: 600 }), source: 'live', songId: 'live' }; }
  stop() { this.state = 'idle'; } pause() { } resume() { } setDifficulty() { } get songTime() { return (performance.now() - this.t0) / 1000; } songTimeAt(ms) { return (ms - this.t0) / 1000; } whammy() { }
}

/** One or two fake guitars plugged into the real InputManager through navigator stand-ins. */
export function makeInput({ kind = 'xinput', two = false } = {}) {
  const pads = new PadHost(() => performance.now(), { period: 4 }), hid = new HidHost(), guitar = new Guitar(1), second = new Guitar(2);
  const input = new InputManager({ navigator: { getGamepads: pads.getGamepads, hid, userAgent: navigator.userAgent }, window });
  if (kind !== 'none') pads.plug(0, PADS[kind], guitar); if (two) pads.plug(1, PADS[kind] || PADS.xinput, second);
  const now = () => performance.now(), LANE = { green: 0, red: 1, yellow: 2, blue: 3, orange: 4 };
  const press = (g) => ({ fret: (l, ms = 60) => g.fret(LANE[l] ?? l, now(), ms), strum: (d, ms = 40) => g.strum(d === 'up' || d === -1 ? -1 : 1, now(), ms), tap: (k, ms = 60) => g.tap(k, now(), ms), whammy: (v) => g.at(now(), x => { x.w = v; }), tilt: (v) => g.at(now(), x => { x.t = v; }) });
  return { input, pads, guitar, second, one: press(guitar), two: press(second), plug: (k = kind) => pads.plug(0, PADS[k], guitar), unplug: () => pads.unplug(0) };
}

/** A flat drawing of the stage and highway so HUD placement can be judged without the 3D engine. */
export function paintStage(canvas, { mode = 'solo', busy = true } = {}) {
  const w = canvas.width = innerWidth, h = canvas.height = innerHeight, x = canvas.getContext('2d'), L = highwayLayout({ aspect: w / h, mode }), r = rng(3); const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#1b0e14'); g.addColorStop(.5, '#4a1a12'); g.addColorStop(1, '#070508'); x.fillStyle = g; x.fillRect(0, 0, w, h);
  for (let i = 0; i < 40; i++) { const a = r() * w, y = r() * h * .6, s = r() * h * .2; const q = x.createRadialGradient(a, y, 0, a, y, s); const c = r.pick(['255,120,40', '255,230,190', '255,40,20', '90,140,255']); q.addColorStop(0, `rgba(${c},${.1 + r() * .5})`); q.addColorStop(1, `rgba(${c},0)`); x.fillStyle = q; x.fillRect(a - s, y - s, s * 2, s * 2); } x.fillStyle = '#050406'; for (let i = 0; i < 160; i++) { const a = r() * w; x.beginPath(); x.arc(a, h * (.86 + r() * .1), h * .03, 0, 7); x.fill(); }
  if (!busy) return; const col = ['#18d24b', '#ff2a2a', '#ffd21a', '#1f8bff', '#ff8a14'];
  for (const v of L.boards) { const P = (a, d) => { const o = boardToScreen(v, a, 0, d); return [o.x * w, o.y * h, o.scale * h]; }, quad = (a0, a1, d0, d1, c) => { x.fillStyle = c; x.beginPath(); for (const [a, d] of [[a0, d0], [a1, d0], [a1, d1], [a0, d1]]) { const p = P(a, d); x.lineTo(p[0], p[1]); } x.fill(); }; quad(-BOARD.fullW / 2, BOARD.fullW / 2, -BOARD.behind, BOARD.length, '#120e10'); for (let i = 0; i < 6; i++) quad(-2.5 + i - .02, -2.5 + i + .02, -BOARD.behind, BOARD.length, '#5a4a40'); quad(-BOARD.fullW / 2, -BOARD.half, -BOARD.behind, BOARD.length, '#777'); quad(BOARD.half, BOARD.fullW / 2, -BOARD.behind, BOARD.length, '#777'); for (let l = 0; l < 5; l++) { const p = P(l - 2, 0); x.strokeStyle = col[l]; x.lineWidth = 5; x.beginPath(); x.ellipse(p[0], p[1], p[2] * .42, p[2] * .16, 0, 0, 7); x.stroke(); } for (let i = 0; i < 26; i++) { const l = r.int(0, 4), p = P(l - 2, 1 + i * .75); x.fillStyle = col[l]; x.beginPath(); x.ellipse(p[0], p[1], p[2] * .4, p[2] * .17, 0, 0, 7); x.fill(); } }
}
/** Half a second of silence, so previews and background analysis have something real to decode. */
const WAV = (() => { const n = 4000, b = new ArrayBuffer(44 + n * 2), v = new DataView(b), s = (o, t) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0))); s(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); s(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint32(28, 16000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); s(36, 'data'); v.setUint32(40, n * 2, true); return b; })();
/** A believable GameSession.finish() for a player of the given skill (0..1 on medium), to fill a save without playing. */
export function perform(lib, request, skill, r) {
  lib.analyze(request.songId, true); const m = lib.get(request.songId), d = request.difficulty, dur = m.duration || 200, total = Math.max(12, Math.round(dur * { beginner: .65, easy: 1.15, medium: 2, hard: 3, expert: 4 }[d])), lift = { beginner: .3, easy: .16, medium: 0, hard: -.14, expert: -.28 }[d];
  const percent = clamp(.5 + (skill + lift) * .5 + r.range(-.05, .05), .3, .998), missed = percent > .985 ? 0 : Math.max(1, Math.round(total * (1 - percent))), failed = percent < .6 && r() < .6, end = failed ? r.range(.3, .9) : 1, hits = Math.round((total - missed) * end);
  return { songId: request.songId, track: 'guitar', difficulty: d, completed: !failed, failed, failedAt: failed ? dur * end : -1, assisted: false, score: Math.round(total * end * 120 * percent ** 4), stars: failed ? 0 : percent > .95 ? 5 : percent > .88 ? 4 : percent > .76 ? 3 : 2, percent: percent * 100, total, hits, misses: Math.round(missed * end), perfects: Math.round(hits * .6), overstrums: r.int(0, 8), bestStreak: missed ? Math.round(Math.min(hits, total / (missed + 1) * 3.2)) : total, fc: !failed && !missed, starUses: r.int(0, 5), powersFired: r.int(0, 5), lootBanked: r.int(0, 6), rollsHit: r.int(0, 6), drops: r.int(0, 3), phrasesHit: 6, phrasesTotal: 8, whammySeconds: 14, lowRock: .3, endRock: .7, duration: dur, modifiers: request.modifiers || [], sections: [], missTimes: [] };
}
