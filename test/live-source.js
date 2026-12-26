// The "other tab": plays synthesised music with known onsets when told to. window.S.play({...synth options})
import { synth } from './live-synth.mjs';
document.title = 'GVSOURCE';
const S = window.S = { ctx: new AudioContext({ sampleRate: 48000 }), log: [], node: null, play(o = {}) { const s = synth(o), b = S.ctx.createBuffer(2, s.L.length, 48000); b.copyToChannel(s.L, 0); b.copyToChannel(s.R, 1); S.stop(); const n = S.node = new AudioBufferSourceNode(S.ctx, { buffer: b }); n.connect(S.ctx.destination); n.start(); return { duration: s.duration, at: S.ctx.currentTime }; }, stop() { try { S.node?.stop(); } catch { } S.node = null; } };
document.body.append(Object.assign(document.createElement('h1'), { textContent: 'Test source', style: 'color:#efe6d2;font:24px sans-serif' }));
