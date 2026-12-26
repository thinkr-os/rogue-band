// Page for test/drums-sound-live.mjs: the engine, the kit and a recorder on any node with exact frame numbers.
import { createAudio } from '../src/audio/index.js'; import { settings } from '../src/core/settings.js'; import { addWorklet } from '../src/core/blob.js'; import { createKit, KITS, STYLES } from '../src/drums/sound/index.js';
document.body.innerHTML = '<input type=file id=f multiple>'; window.errs = []; addEventListener('error', e => errs.push(String(e.error?.stack || e.message))); addEventListener('unhandledrejection', e => errs.push(String(e.reason?.stack || e.reason)));
const A = window.A = createAudio(); Object.assign(window, { S: settings, createKit, KITS, STYLES }); let tapped = false;
window.tap = async (node) => {
  if (!tapped) { await addWorklet(A.ctx, `registerProcessor('tap',class extends AudioWorkletProcessor{constructor(){super();this.on=true;this.port.onmessage=()=>this.on=false}process(i){const x=i[0][0];if(x)this.port.postMessage([currentFrame,x.slice(),(i[0][1]||x).slice()]);return this.on}})`); tapped = true; }
  const n = new AudioWorkletNode(A.ctx, 'tap', { numberOfOutputs: 1 }), rec = []; n.port.onmessage = e => rec.push(e.data); node.connect(n); n.connect(A.ctx.destination);
  return () => { n.port.postMessage(0); node.disconnect(n); const f0 = rec[0]?.[0] ?? 0, len = rec.length ? rec.at(-1)[0] - f0 + 128 : 0, L = new Float32Array(len), R = new Float32Array(len); for (const [f, a, b] of rec) { L.set(a, f - f0); R.set(b, f - f0); } return { f0, L, R }; };
};
document.title = 'ready';
