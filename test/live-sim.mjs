// The whole live chain (real worklet and worker code) in Node, faster than real time. node --expose-gc test/live-sim.mjs [minutes] [difficulty]
import { synth, score } from './live-synth.mjs';
import { bisect } from '../src/core/math.js';
import { LiveChart } from '../src/live/live-chart.js';
import { SongTracker } from '../src/live/songs.js';
const minutes = +(process.argv[2] || 10), difficulty = process.argv[3] || 'expert', SR = 48000, B = 128, DELAY = 4.14;
// ── tiny stand-ins for the two threads ──
let Tap; Object.assign(globalThis, { sampleRate: SR, currentFrame: 0, AudioWorkletProcessor: class { constructor() { this.port = { postMessage: (m) => fromTap(m) }; } }, registerProcessor: (n, c) => { Tap = c; } });
const wire = () => { const a = { peer: null, onmessage: null, postMessage(d) { this.peer.onmessage?.({ data: d }); } }, b = { ...a, peer: a }; a.peer = b; b.postMessage = a.postMessage; return [a, b]; };
globalThis.onmessage = null; globalThis.postMessage = (m) => fromWorker(m); await import('../src/live/tap.worklet.js'); await import('../src/live/live.worker.js');
const chart = new LiveChart([difficulty]), songs = [], tracker = new SongTracker((k, e) => songs.push(e)), notes = []; let head = -DELAY, late = 0, look = Infinity, begun = 0, stat = null, evs = 0, load = 0;
let session = null; try { const { GameSession } = await import('../src/game/index.js'); session = new GameSession({ chart, difficulty, live: true, seed: 1, assist: { noFail: true } }); tracker.attach(session); } catch (e) { console.log('no GameSession:', e.message.slice(0, 120)); }
function fromTap(m) { if (m.type === 'begin') begun = currentFrame; else if (m.type === 'stat') { stat = m; head = m.r; } }
function fromWorker(m) { if (m.type === 'batch') { load = m.load; const a = chart.add(m.batch, head); late += a.late; for (const n of a.notes) { look = Math.min(look, n.t - head); if (notes.length < 4000) notes.push(n); } if (a.notes.length) session?.extend(); } else if (m.type === 'segment') { evs++; if (m.event.type === 'song' && !m.event.late) chart.newSong(m.event.t); tracker.event(m.event); } else if (m.type !== 'ready') console.log(m); }
const tap = new Tap({ processorOptions: { delay: DELAY } }), [p1, p2] = wire(); tap.command({ type: 'port', port: p1 }); globalThis.onmessage({ data: { type: 'init', difficulties: [difficulty], sampleRate: SR, port: p2, lead: process.argv[4] !== 'nolead', fallback: process.argv[5] === 'fallback' } }); tap.command({ type: 'arm' });
const mk = (o) => synth(o), lib = [mk({ bpm: 124, bars: 40, seed: 1, style: 'drop', gain: .8 }), mk({ bpm: 142, bars: 44, seed: 2, style: 'trap', gain: .8 }), mk({ bpm: 92, bars: 32, seed: 3, gain: .8 })];
// a bot that plays the newest song perfectly and every third one badly
let ni = 0, mask = 0; const bot = (t) => { const l = session.notes; while (ni < l.length && l[ni].t <= t) { const n = l[ni++]; if (n.leader || (Math.floor(n.t / 80) % 3 === 2 && ni % 2)) continue; for (let i = 0; i < 5; i++) { const b = 1 << i; if ((mask ^ n.mask) & b) { mask ^= b; session.input({ player: 0, type: 'fret', lane: i, down: !!(mask & b), mask }, n.t); } } session.input({ player: 0, type: 'strum', dir: 1 }, n.t); } };
const oL = new Float32Array(B), oR = new Float32Array(B), o1 = new Float32Array(B), o2 = new Float32Array(B), z = new Float32Array(B); let si = 0, sp = 0, gap = 0; const total = minutes * 60 * SR, marks = [], t0 = performance.now(); let worst = 0, over = 0, blocks = 0, playT = -DELAY;
const mem = () => { globalThis.gc?.(); const m = process.memoryUsage(); return +((m.heapUsed + m.arrayBuffers) / 1048576).toFixed(1); };
for (let f = 0; f < total; f += B) {
  globalThis.currentFrame = f; const s = lib[si % 3]; let l = z, r = z; if (gap > 0) gap -= B; else { l = s.L.subarray(sp, sp + B); r = s.R.subarray(sp, sp + B); sp += B; if (sp + B > s.L.length) { sp = 0; si++; gap = 3 * SR; } }
  const a = performance.now(); tap.process([[l, r]], [[oL, oR], [o1], [o2]]); const d = performance.now() - a; if (d > worst) worst = d; blocks++;
  if (f % 512 === 0 && session) { const t = (f - begun) / SR - DELAY; bot(t); session.update(t); session.drainEvents(); }
  if (f % 4096 === 0) tracker.tick(head, (t) => bisect(chart.tracks.guitar[difficulty], t, n => n.t) + 1); if (f % (SR * 4) < B) chart.trim(head); if (f % (SR * 60) < B) marks.push(mem());
}
const el = performance.now() - t0; console.log(JSON.stringify({ minutes, difficulty, memMBperMinute: marks, end: mem(), notes: chart.tracks.guitar[difficulty].length, trimmed: chart.trimmed[difficulty], beats: chart.tempo.beats.length, sections: chart.sections.length, cues: chart.cues.length, late, minLookahead: +look.toFixed(2), segments: evs, songs: songs.filter(s => s.phase === 'end').length, workerLoad: +(load * 100).toFixed(1) + '%', wholeChainPctOfRealTime: +(el / (minutes * 600)).toFixed(2), stat }));
console.log(songs.filter(s => s.phase === 'end').slice(0, 4).map(s => `${s.title} ${s.start.toFixed(1)}-${s.end.toFixed(1)} notes ${s.notes} hits ${s.hits} missed ${s.misses} ${s.percent.toFixed(0)}% stars ${s.stars} best ${s.bestStreak} score ${s.score}`).join('\n'));
if (session) { session.live = false; const r = session.finish(); console.log('session', r.judged, 'judged,', r.hits, 'hit,', r.percent.toFixed(1) + '%, villainy', r.villainy.ok, 'of', session.notes.length, 'phrases', r.villainy.total); }
