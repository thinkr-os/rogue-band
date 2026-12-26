import workletSource from './riff.worklet.js?worklet';
import makeWorker from './sound.worker.js?worker';
import { addWorklet } from '../../core/blob.js';
import { OutputClock } from '../../audio/clock.js';
import { SR } from '../../audio/dsp/constants.js';
import { LIMITER_DELAY } from '../../audio/dsp/limiter.js';
/** The browser side of the riff player: an AudioWorklet on the song bus of the AudioEngine, two render threads, and the output clock. */
export class Host {
  #jobs = new Map(); #n = 0; #offs = [];
  constructor(audio) { this.audio = audio; this.stats = { late: 0, lost: 0 }; this.ready = false; }
  async open(onError) {
    const a = this.audio; await a.init(); const ctx = this.ctx = a.ctx; if (!a.riffWorklet) a.riffWorklet = addWorklet(ctx, workletSource); await a.riffWorklet; if (this.closed) return;
    const node = this.node = new AudioWorkletNode(ctx, 'gv-riffs', { numberOfInputs: 0, numberOfOutputs: 2, outputChannelCount: [2, 2] }), split = this.split = ctx.createChannelSplitter(2);
    node.connect(a.liveInput, 0); node.connect(split, 1); split.connect(a.leadSend, 0); split.connect(a.shimmerSend, 1);
    node.port.onmessage = ({ data: m }) => { if (m.t === 'late') this.stats.late++; else if (m.t === 'lost') this.stats.lost += m.quanta; else if (m.t === 'stat') { this.#asked?.(m); this.#asked = null; } }; node.onprocessorerror = () => onError(new Error('The riff player stopped. Reload the page.'));
    this.clock = new OutputClock(ctx);
    this.workers = [0, 1].map(() => { const w = makeWorker(), c = new MessageChannel(); w.load = 0; w.postMessage({ op: 'port', port: c.port1 }, [c.port1]); node.port.postMessage({ t: 'port', port: c.port2 }, [c.port2]); w.onmessage = ({ data: d }) => { const j = this.#jobs.get(d.n); if (!j) return; this.#jobs.delete(d.n); w.load--; d.err ? j.rej(new Error(d.err)) : j.res(d.ok); }; w.onerror = (e) => { e.preventDefault?.(); for (const [n, j] of this.#jobs) if (j.w === w) { this.#jobs.delete(n); j.rej(new Error(e.message || 'The sound worker failed')); } w.load = 0; }; return w; });
    this.ready = true;
  }
  /** Songs stay with the first worker, which holds the file; everything else goes where there is less to do. */
  run(job, transfer = []) { const [a, b] = this.workers, w = job.songId ? a : a.load < b.load || a.load === b.load && job.op === 'lead' ? a : b; return new Promise((res, rej) => { const n = ++this.#n; w.load++; this.#jobs.set(n, { res, rej, w }); w.postMessage({ ...job, n }, transfer); }); }
  warm(style) { for (const w of this.workers) w.postMessage({ op: 'warm', style, later: true, n: 0 }); }
  post(m) { this.node?.port.postMessage(m); }
  /** Frame the audio thread is about to render. */
  get frame() { return this.ctx.currentTime * SR; }
  poll(hold) { this.clock.holdSnap = hold; this.clock.poll(performance.now()); }
  /** Frame of the player's output that reaches the ear at performance.now() == ms. */
  heard(ms) { return this.clock.at(ms) * SR - LIMITER_DELAY; }
  get latency() { return Math.max(0, this.ctx.currentTime - this.clock.at(performance.now())) + LIMITER_DELAY / SR; }
  now() { return performance.now(); }
  async wake() { if (this.ctx.state !== 'running') await this.ctx.resume(); }
  async decode(buffer) { const b = await this.ctx.decodeAudioData(buffer); return { rate: b.sampleRate, channels: Array.from({ length: Math.min(2, b.numberOfChannels) }, (_, c) => b.getChannelData(c).slice()) }; }
  every(ms, fn) { const t = setInterval(fn, ms); return () => clearInterval(t); }
  #asked = null; inspect() { return new Promise(r => { this.#asked = r; this.post({ t: 'stat' }); }); }
  close() { this.closed = true; for (const w of this.workers || []) w.terminate(); this.node?.port.postMessage({ t: 'close' }); this.node?.disconnect(); this.split?.disconnect(); }
}
