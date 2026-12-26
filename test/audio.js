// Page for test/audio-live.mjs. Exposes the engine and a recorder that taps the final mix with exact frame numbers.
import { createAudio, SFX_NAMES } from '../src/audio/index.js';
import { settings } from '../src/core/settings.js';
import { addWorklet } from '../src/core/blob.js';
document.body.innerHTML = '<input type=file id=f multiple>'; window.errs = []; addEventListener('error', e => errs.push(String(e.error?.stack || e.message))); addEventListener('unhandledrejection', e => errs.push(String(e.reason?.stack || e.reason)));
const A = window.A = createAudio(); window.S = settings; window.SFX_NAMES = SFX_NAMES; A.on('error', e => errs.push('engine: ' + e.message));
window.tap = async (node) => {
  if (!A.tapReady) { await addWorklet(A.ctx, `registerProcessor('tap',class extends AudioWorkletProcessor{constructor(){super();this.on=true;this.port.onmessage=()=>this.on=false}process(i){const x=i[0][0];if(x)this.port.postMessage([currentFrame,x.slice(),(i[0][1]||x).slice()]);return this.on}})`); A.tapReady = true; }
  const n = new AudioWorkletNode(A.ctx, 'tap', { numberOfOutputs: 1 }), rec = []; n.port.onmessage = e => rec.push(e.data); node.connect(n); n.connect(A.ctx.destination);
  return () => { n.port.postMessage(0); node.disconnect(n); const f0 = rec[0]?.[0] ?? 0, len = rec.length ? rec.at(-1)[0] - f0 + 128 : 0, L = new Float32Array(len), R = new Float32Array(len); for (const [f, a, b] of rec) { L.set(a, f - f0); R.set(b, f - f0); } return { f0, L, R }; };
};
/** 16-bit WAV of a synthetic song: sharp clicks at known times over a pad. */
window.clickSong = (dur, every = .5) => { const sr = 48000, n = dur * sr, b = new ArrayBuffer(44 + n * 4), v = new DataView(b), s = (o, t) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0))); s(0, 'RIFF'); v.setUint32(4, 36 + n * 4, true); s(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true); v.setUint32(24, sr, true); v.setUint32(28, sr * 4, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true); s(36, 'data'); v.setUint32(40, n * 4, true); const x = new Float32Array(n); for (let t = every; t < dur - .1; t += every) { const o = Math.round(t * sr); let q = 1; for (let i = 0; i < 90; i++) { q = (q * 16807) % 2147483647; x[o + i] = i ? (q / 1073741823.5 - 1) * .7 * Math.exp(-i / 22) : .9; } } for (let i = 0; i < n; i++) { v.setInt16(44 + i * 4, x[i] * 32767, true); v.setInt16(46 + i * 4, x[i] * 32767, true); } return b; };
window.fileBuf = (i = 0) => document.querySelector('#f').files[i].arrayBuffer();
document.title = 'ready';
