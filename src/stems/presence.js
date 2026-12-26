/** Does this instrument play in the song at all? A net always answers something; what it finds in a song without that instrument is faint, or only follows the loud parts now and then. */
const FRAME = 24000;
const energy = (ch) => { const n = Math.ceil(ch[0].length / FRAME), e = new Float64Array(n); for (const c of ch) for (let f = 0; f < n; f++) { let s = 0; const end = Math.min(c.length, (f + 1) * FRAME); for (let i = f * FRAME; i < end; i++) s += c[i] * c[i]; e[f] += s / (FRAME * ch.length); } return e; };
export const frameEnergy = energy;
/** @returns {{level:number, present:number, seconds:number}} level: RMS over the song. seconds: how long the part is really heard */
export function presence(part, mixEnergy) {
  const e = energy(part), loud = [...mixEnergy].sort((a, b) => a - b)[Math.floor(mixEnergy.length * .9)] || 0; let sum = 0, on = 0, share = 0, all = 0;
  for (let f = 0; f < e.length; f++) { sum += e[f]; all += mixEnergy[f]; if (e[f] > loud * 10 ** -2.6 && e[f] > mixEnergy[f] * 10 ** -2.2 && e[f] > 1e-7) on++; share += e[f]; }
  const level = Math.sqrt(sum / Math.max(1, e.length)), rel = 10 * Math.log10(share / Math.max(all, 1e-12) + 1e-12), secs = on * FRAME / 48000, ramp = (x, a, b) => Math.min(1, Math.max(0, (x - a) / (b - a)));
  return { level, present: Math.min(ramp(secs, 2, 12), ramp(rel, -36, -24)), seconds: secs, rel };
}
