// Page for test/ear-live.mjs: the real engine and the real ear, with either Chrome's fake microphone or a microphone made of Web Audio nodes that hears the speakers.
import { createAudio, PARTS } from '../src/audio/index.js';
import { createEar } from '../src/vocals/ear/index.js';
import { settings } from '../src/core/settings.js';
document.body.innerHTML = '<input type=file id=f multiple>'; window.errs = []; addEventListener('error', e => errs.push(String(e.error?.stack || e.message))); addEventListener('unhandledrejection', e => errs.push(String(e.reason?.stack || e.reason)));
const A = window.A = createAudio(); window.S = settings; window.PARTS = PARTS; window.createEar = createEar; A.on('error', e => errs.push('engine: ' + e.message));
window.wait = (s) => new Promise(r => setTimeout(r, s * 1000));
window.fileBuf = (i = 0) => document.querySelector('#f').files[i].arrayBuffer();
window.pcm = async (i) => { const o = new OfflineAudioContext(2, 48000, 48000), b = await o.decodeAudioData(await fileBuf(i)); return Array.from({ length: b.numberOfChannels }, (_, c) => b.getChannelData(c)); };
/** Longest stretch the main thread was not free, sampled every 4 ms. */
window.gaps = () => { let last = performance.now(), worst = 0; const c = new MessageChannel(); let on = true; const long = []; const po = new PerformanceObserver(l => { for (const e of l.getEntries()) long.push(Math.round(e.duration)); }); try { po.observe({ entryTypes: ['longtask'] }); } catch { } const iv = setInterval(() => { const n = performance.now(); worst = Math.max(worst, n - last - 4); last = n; }, 4); return () => { on = false; clearInterval(iv); po.disconnect(); c.port1.close(); return { worst: +worst.toFixed(1), long }; }; };
/**
 * A room in Web Audio: microphones that hear a voice and, `delay` seconds late and `level` dB down, whatever the speakers play. Behaves like navigator.mediaDevices.
 * delay is the way out and in together; the part that is not the output's is the device's own way in, and the voice takes that too.
 */
window.fakeRoom = (mics) => {
  const t = new EventTarget(), here = new Map(); let n = 0;
  t.make = (m) => { const ctx = A.ctx, dest = ctx.createMediaStreamDestination(); dest.channelCount = m.channels || 1; const d = ctx.createDelay(1), g = ctx.createGain(), v = m.voiceGain = ctx.createGain(); d.delayTime.value = m.delay ?? .08; g.gain.value = m.bleed ?? 0; m.bleedGain = g; A.nodes.limiter.connect(d); if (m.ir) { const c = ctx.createConvolver(); c.normalize = false; const b = ctx.createBuffer(1, m.ir.length, 48000); b.copyToChannel(m.ir, 0); c.buffer = b; d.connect(c).connect(g); } else d.connect(g); g.connect(dest); const own = ctx.createDelay(1); m.ownDelay = own; v.connect(own).connect(dest); m.stream = dest.stream; const tr = dest.stream.getAudioTracks()[0]; Object.defineProperty(tr, 'label', { value: m.label }); tr.getSettings = () => ({ deviceId: m.id, latency: .01, echoCancellation: false, noiseSuppression: false, autoGainControl: false }); m.track = tr; m.dest = dest; return dest.stream; };
  for (const m of mics) here.set(m.id, m);
  t.outputs = [{ id: 'o1', label: 'Speakers (Sound Blaster)' }]; const inn = (m, id = m.id, pre = '') => ({ kind: 'audioinput', deviceId: t.shy ? '' : id, groupId: m.id, label: t.shy ? '' : pre + m.label, getCapabilities: () => ({ channelCount: { max: m.channels || 1 } }) }), out = (o, id = o.id, pre = '') => ({ kind: 'audiooutput', deviceId: id, groupId: o.id, label: t.shy ? '' : pre + o.label });
  t.enumerateDevices = async () => { const l = [...here.values()], std = l.find(m => m.std); return [...(std ? [inn(std, 'default', 'Default - ')] : []), ...l.map(m => inn(m)), out(t.outputs[0], 'default', 'Default - '), ...t.outputs.map(o => out(o))]; };
  t.getUserMedia = async (c) => { t.asked = c; t.shy = false; n++; (t.opened ??= []).push(c.audio.deviceId?.exact || 'default'); const id = c.audio.deviceId?.exact, m = id ? here.get(id) : [...here.values()].find(m => m.std) || [...here.values()][0]; if (t.refuse) throw new DOMException(t.refuse[1] || '', t.refuse[0]); if (!m) throw new DOMException('Requested device not found', 'NotFoundError'); return t.make(m); };
  // set when somebody sings, because the output's own delay is not known in the first moments
  t.say = (m, x, at = 0) => { m.ownDelay.delayTime.value = m.own = Math.max(0, (m.delay ?? .08) - A.latencyMs / 1000); const b = A.ctx.createBuffer(1, x.length, 48000), s = A.ctx.createBufferSource(); b.copyToChannel(x, 0); s.buffer = b; s.connect(m.voiceGain); const when = A.ctx.currentTime + .05 + at; s.start(when); const now = performance.now(); /* wall time at which second 0 of x is at the microphone */ return { s, when, at: now + (when - A.clock.at(now)) * 1000 - A.latencyMs }; };
  t.sound = (id, label) => { t.outputs = [{ id, label }, ...t.outputs.filter(o => o.id !== id)]; t.dispatchEvent(new Event('devicechange')); };
  t.unplug = (id) => { const m = here.get(id); here.delete(id); m.track?.stop(); m.track?.onended?.(new Event('ended')); t.dispatchEvent(new Event('devicechange')); return m; }; t.plug = (m) => { here.set(m.id, m); t.dispatchEvent(new Event('devicechange')); };
  return t;
};
/** Left channel of a node, sample for sample. stop() returns it. */
window.tapAt = async (node) => { if (!A.tapped) { const { addWorklet } = await import('../src/core/blob.js'); await addWorklet(A.ctx, `registerProcessor('tapat',class extends AudioWorkletProcessor{constructor(){super();this.on=true;this.port.onmessage=()=>this.on=false}process(i){const x=i[0][0];if(x)this.port.postMessage(x.slice());return this.on}})`); A.tapped = true; } const n = new AudioWorkletNode(A.ctx, 'tapat'), rec = []; n.port.onmessage = e => rec.push(e.data); node.connect(n); n.connect(A.ctx.destination); return () => { n.port.postMessage(0); node.disconnect(n); const y = new Float32Array(rec.length * 128); rec.forEach((r, i) => y.set(r, i * 128)); return y; }; };
document.title = 'ready';
