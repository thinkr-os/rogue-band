// The real sound engine and the real ear behind the singing screens, in a room made of Web Audio nodes: microphones that hear a made-up voice and, late and quieter, whatever the
// speakers play. No device is ever asked for: the ear gets this instead of navigator.mediaDevices.
import { createAudio } from '../src/audio/index.js'; import { createEar } from '../src/vocals/ear/index.js';
export function realRoom({ settings, bleed = .1, delay = .08, noise = .0004 }) {
  const A = createAudio(), mics = [{ id: 'r1', label: 'Yeti Stereo Microphone (046d:0ab7)', delay, bleed }, { id: 'r2', label: 'Microphone (USB Karaoke Mic) (0d8c:0014)', delay: delay + .03, bleed: bleed / 2 }], media = new EventTarget();
  media.enumerateDevices = async () => mics.map(m => ({ kind: 'audioinput', deviceId: m.id, groupId: m.id, label: m.label, getCapabilities: () => ({ channelCount: { max: 1 } }) }));
  media.getUserMedia = async (c) => {
    const m = mics.find(x => x.id === c.audio.deviceId?.exact) || mics[0], x = A.ctx, out = x.createMediaStreamDestination(), d = x.createDelay(1), g = x.createGain(), v = m.voice = x.createGain(), n = x.createBufferSource(), b = x.createBuffer(1, 48000, 48000), y = b.getChannelData(0); out.channelCount = 1; for (let i = 0; i < y.length; i++) y[i] = (Math.random() * 2 - 1) * noise;
    n.buffer = b; n.loop = true; n.connect(out); n.start(); d.delayTime.value = m.delay; g.gain.value = m.bleed; A.nodes.limiter.connect(d).connect(g).connect(out); v.connect(out); const tr = out.stream.getAudioTracks()[0]; Object.defineProperty(tr, 'label', { value: m.label }); tr.getSettings = () => ({ deviceId: m.id }); return out.stream;
  };
  const ear = createEar({ audio: A, settings, media });
  /** A made-up voice: a buzz through three vowel resonances, gliding between two notes. */
  ear.sing = (id, midi, ms = 1500, { to = midi + 5, level = .5 } = {}) => {
    const m = mics.find(x => x.id === id); if (!m?.voice) return false; const x = A.ctx, t = x.currentTime + .03, end = t + ms / 1000, f = (k) => 440 * 2 ** ((k - 69) / 12), o = x.createOscillator(), e = x.createGain(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f(midi), t); o.frequency.linearRampToValueAtTime(f(to), end); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(level, t + .05); e.gain.setValueAtTime(level, end - .06); e.gain.linearRampToValueAtTime(0, end);
    for (const [hz, q, a] of [[700, 6, 1], [1150, 8, .6], [2600, 9, .25]]) { const b = x.createBiquadFilter(), g = x.createGain(); b.type = 'bandpass'; b.frequency.value = hz; b.Q.value = q; g.gain.value = a; o.connect(b).connect(g).connect(e); } e.connect(m.voice); o.start(t); o.stop(end + .1); return true;
  };
  return { audio: A, ear, mics };
}
