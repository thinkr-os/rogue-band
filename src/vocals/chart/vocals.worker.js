import { Ear, writeVocals } from './core.js';
/** Hears one voice in pieces, answers what it heard, then writes the part. PCM at the song's rate is dropped as it comes in; only 16 kHz mono stays. */
let ear = null, H = null; const tell = (from, span) => (p, phase) => postMessage({ type: 'progress', progress: from + span * p, phase });
onmessage = ({ data: m }) => {
  try {
    if (m.type === 'start') { H = null; ear = new Ear(m); }
    else if (m.type === 'pcm') { ear.push(m.l, m.r); postMessage({ type: 'ack' }); }
    else if (m.type === 'end') { H = ear.finish({ mixLevel: m.mixLevel, onProgress: tell(0, 1) }); ear = null; const x = m.wantSound ? H.x.slice() : null; postMessage({ type: 'heard', runs: H.runs, voiced: H.voiced, x }, x ? [x.buffer] : []); }
    else if (m.type === 'write') { const vocals = writeVocals(H, m); H = null; postMessage({ type: 'vocals', vocals }); }
  } catch (e) { ear = H = null; postMessage({ type: 'error', message: e?.message || String(e), stack: e?.stack }); }
};
