// Page for test/training-sound-live.mjs: the real AudioEngine, the real worklet and workers, opened from file://.
import { createAudio } from '../src/audio/index.js'; import { createRiffPlayer } from '../src/training/sound/index.js'; import { settings } from '../src/core/settings.js'; import { addWorklet } from '../src/core/blob.js'; import { encodeWav } from '../src/library/wav.js';
import { RIFFS } from './training-sound-riffs.mjs'; import { onset } from './training-sound-lib-onset.mjs';
document.body.innerHTML = '<input type=file id=f>'; window.errs = []; addEventListener('error', e => errs.push(String(e.error?.stack || e.message))); addEventListener('unhandledrejection', e => errs.push(String(e.reason?.stack || e.reason)));
const A = window.A = createAudio(); A.on('error', e => errs.push('engine: ' + e.message)); Object.assign(window, { S: settings, RIFFS, onset, encodeWav, makePlayer: (o) => { const p = window.P = createRiffPlayer({ audio: A, seed: 5, ...o }); p.on('error', e => errs.push('player: ' + e.message)); return p; } });
window.tap = async (node) => {
  if (!A.tapReady) { await addWorklet(A.ctx, `registerProcessor('tap',class extends AudioWorkletProcessor{constructor(){super();this.on=true;this.port.onmessage=()=>this.on=false}process(i){const x=i[0][0];if(x)this.port.postMessage([currentFrame,x.slice(),(i[0][1]||x).slice()]);return this.on}})`); A.tapReady = true; }
  const n = new AudioWorkletNode(A.ctx, 'tap', { numberOfOutputs: 1 }), rec = []; n.port.onmessage = e => rec.push(e.data); node.connect(n); n.connect(A.ctx.destination);
  return () => { n.port.postMessage(0); node.disconnect(n); const f0 = rec[0]?.[0] ?? 0, len = rec.length ? rec.at(-1)[0] - f0 + 128 : 0, L = new Float32Array(len), R = new Float32Array(len); for (const [f, a, b] of rec) { L.set(a, f - f0); R.set(b, f - f0); } return { f0, L, R }; };
}; window.b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 32768) s += String.fromCharCode(...u8.subarray(i, i + 32768)); return btoa(s); };
document.title = 'ready';
