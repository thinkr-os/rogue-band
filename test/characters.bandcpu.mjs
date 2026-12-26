// Main-thread cost of the four on stage in Node, no GPU: half a song at 60 a second, best of three.  SRC=<other src> node test/characters.bandcpu.mjs [villain]
import { makeBand, play } from './characters.lab.mjs'; const band = await makeBand({ villain: process.argv[2] || 'vane' }); let best = 1e9;
for (let r = 0; r < 4; r++) { let ms = 0, n = 0; const u = band.update.bind(band), b = Object.assign(Object.create(band), { update: (s) => { const t = performance.now(); u(s); ms += performance.now() - t; n++; } }); play(b, { from: 0, to: 32 }); if (r) best = Math.min(best, ms / n); }
console.log(process.env.SRC || 'src', best.toFixed(4), 'ms a frame');
