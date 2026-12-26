/** 16-bit PCM WAV with light triangular dither. channels: Float32Array[] in -1..1 */
export function encodeWav(channels, sampleRate) {
  const c = channels.length, n = channels[0].length, buf = new ArrayBuffer(44 + n * c * 2), v = new DataView(buf), str = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + n * c * 2, true); str(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, c, true); v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * c * 2, true); v.setUint16(32, c * 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, n * c * 2, true);
  const o = new Int16Array(buf, 44); let s = 1; const rnd = () => ((s = (Math.imul(s, 1103515245) + 12345) | 0) >>> 16 & 0x7fff) / 32768;
  for (let k = 0; k < c; k++) { const x = channels[k]; for (let i = 0, j = k; i < n; i++, j += c) { const y = x[i] * 32767 + rnd() - rnd(); o[j] = y > 32767 ? 32767 : y < -32768 ? -32768 : Math.round(y); } }
  return buf;
}
/** 32-bit float WAV, for signals that may exceed full scale on their own (a backing track without its guitar). */
export function encodeWavFloat(channels, sampleRate) {
  const c = channels.length, n = channels[0].length, head = encodeWav(channels.map(() => new Float32Array(0)), sampleRate), buf = new ArrayBuffer(44 + n * c * 4), v = new DataView(buf); new Uint8Array(buf).set(new Uint8Array(head)); v.setUint32(4, 36 + n * c * 4, true); v.setUint16(20, 3, true); v.setUint32(28, sampleRate * c * 4, true); v.setUint16(32, c * 4, true); v.setUint16(34, 32, true); v.setUint32(40, n * c * 4, true);
  const o = new Float32Array(buf, 44); for (let k = 0; k < c; k++) { const x = channels[k]; for (let i = 0, j = k; i < n; i++, j += c) o[j] = x[i]; } return buf;
}
/** Our own 16-bit WAVs back to floats (no decoder needed, works in Node). */
export function decodeWav16(buf) { const v = new DataView(buf), c = v.getUint16(22, true), sampleRate = v.getUint32(24, true), d = new Int16Array(buf, 44), n = d.length / c, channels = []; for (let k = 0; k < c; k++) { const x = new Float32Array(n); for (let i = 0, j = k; i < n; i++, j += c) x[i] = d[j] / 32768; channels.push(x); } return { channels, sampleRate }; }
