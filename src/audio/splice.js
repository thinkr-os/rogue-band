/** Cuts pieces out of songs and lays them one after the other. `parts` as made by joinClips (src/game/clip.js); each has the decoded `audio` of its song. The answer is a WAV file, so it can go wherever a song goes. */
export function splice(parts, { sampleRate = 44100, seconds } = {}) {
  const n = Math.ceil((seconds ?? parts.at(-1).at + parts.at(-1).to - parts.at(-1).from) * sampleRate), out = [new Float32Array(n), new Float32Array(n)];
  for (const p of parts) for (let c = 0; c < 2; c++) {
    const src = p.audio.getChannelData(Math.min(c, p.audio.numberOfChannels - 1)), a = Math.round(p.from * sampleRate), len = Math.min(Math.round((p.to - p.from) * sampleRate), src.length - a), at = Math.round(p.at * sampleRate), fi = Math.max(1, p.in * sampleRate), fo = Math.max(1, p.out * sampleRate), to = out[c];
    for (let i = 0; i < len && at + i < n; i++) to[at + i] += src[a + i] * Math.min(1, (p.in ? i / fi : 1), (p.out ? (len - i) / fo : 1));
  }
  return wav(out, sampleRate);
}
/** 32 bit float, so nothing is clipped or rounded on the way. */
function wav(ch, rate) {
  const n = ch[0].length, bytes = n * 8, b = new ArrayBuffer(44 + bytes), v = new DataView(b), w = (o, s) => { for (let i = 0; i < 4; i++) v.setUint8(o + i, s.charCodeAt(i)); }; w(0, 'RIFF'); v.setUint32(4, 36 + bytes, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 3, true); v.setUint16(22, 2, true); v.setUint32(24, rate, true); v.setUint32(28, rate * 8, true); v.setUint16(32, 8, true); v.setUint16(34, 32, true); w(36, 'data'); v.setUint32(40, bytes, true);
  const f = new Float32Array(b, 44, n * 2), [l, r] = ch; for (let i = 0; i < n; i++) { f[i * 2] = l[i]; f[i * 2 + 1] = r[i]; } return b;
}
