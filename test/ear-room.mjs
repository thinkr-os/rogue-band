// One singer half a metre from the microphone, music from the speakers, a plastic guitar and a stamping foot beside them. All synthetic. node test/ear-room.mjs [settings as JSON]; ROOMS=guitar,all picks columns
// Four processes, one per group of voices; about a minute.
import { spawn } from 'node:child_process'; import { fileURLToPath } from 'node:url'; import { add, bleed, clicks, convolve, noise, room, rap, sing, stomps, tune, voicedRms, SR } from './ear-lib.mjs'; import { judge, listen } from './ear-eval.mjs'; import { song } from './audio-parts-lib.mjs';
const GROUPS = [['bass', 'man', 'rap man'], ['woman', 'soprano', 'rap woman'], ['breathy', 'falsetto', 'rap quiet'], ['quiet man', 'quiet woman', 'nobody']], ROOMS = process.env.ROOMS?.split(',') || ['alone', 'guitar', 'foot', 'music', 'all', 'worst'], sec = 16, me = Number(process.env.EAR_GROUP ?? NaN), opt = JSON.parse(process.argv[2] || '{}');
// against the voice's loudness (RMS): peak of a knock, peak of a stamp, RMS of the music at the microphone, in dB. "worst" is a loud room.
const LEVELS = { alone: {}, guitar: { c: -6 }, foot: { f: 0 }, music: { m: -12 }, all: { c: -6, f: 0, m: -12 }, worst: { c: 3, f: 6, m: -6 } }, g = (d) => 10 ** (d / 20);
if (me === me) {
  const b = song(sec, 5), bed = [b.L.subarray(0, sec * SR), b.R.subarray(0, sec * SR)], out = [];
  for (const who of GROUPS[me]) {
    const isRap = who.startsWith('rap'), soft = who.includes('quiet'), voice = who === 'nobody' ? 'man' : who === 'rap quiet' ? 'man' : who.split(' ').pop(), base = .125, s = sing((isRap ? rap : tune)({ voice, dur: sec, seed: 21 }), sec, { voice, seed: 21, level: soft ? .25 * g(-14) : .25 });
    for (const r of ROOMS) {
      // the others are as loud as they are, however softly somebody sings: levels go by a normal voice
      const L = LEVELS[r], parts = [noise(s.x.length, .0015, 5)]; if (who !== 'nobody') parts.push(s.x); if (L.c !== undefined) parts.push(await convolve(clicks(sec, base * g(L.c), { seed: 3 }).x, room({ seed: 11, delay: 0, dist: .8, rt: .4 }))); if (L.f !== undefined) parts.push(stomps(sec, base * g(L.f), { seed: 4 }).x); if (L.m !== undefined) parts.push(await bleed(bed, { level: base * g(L.m), seed: 6, delay: .07, dist: 1.2 }));
      const f = listen(add(...parts), L.m !== undefined ? bed : null, opt); if (who === 'nobody') { const q = f.filter(f => f.t > 3); out.push([who, r, { voice: 100 * q.filter(f => f.voiced && f.clarity > .35).length / q.length, on: q.filter(f => f.onset > 0).length / (sec - 3) * 60, shout: q.filter(f => f.shout).length }]); } else out.push([who, r, judge(f, s, L.m !== undefined ? 3 : .5)]);
    }
  }
  console.log(JSON.stringify(out)); process.exit(0);
}
const all = (await Promise.all(GROUPS.map((_, i) => new Promise((ok, no) => { const p = spawn(process.execPath, [fileURLToPath(import.meta.url), ...process.argv.slice(2)], { env: { ...process.env, EAR_GROUP: String(i) }, windowsHide: true }); let s = '', e = ''; p.stdout.on('data', d => s += d); p.stderr.on('data', d => e += d); p.on('exit', c => c ? no(new Error(e)) : ok(JSON.parse(s.trim().split('\n').pop()))); })))).flat();
console.log('right pitch class % / missed % / false voice % / syllables found % (extra %)'); console.log(''.padEnd(13) + ROOMS.map(r => r.padEnd(27)).join(''));
for (const who of GROUPS.flat()) console.log(who.padEnd(13) + ROOMS.map(r => { const v = all.find(a => a[0] === who && a[1] === r)[2]; return (who === 'nobody' ? `voice ${v.voice.toFixed(1)}% on ${v.on.toFixed(0)}/min sh ${v.shout}` : `${v.chroma.toFixed(1)} ${v.missed.toFixed(1)} ${v.falseOn.toFixed(1)} ${v.found.toFixed(0)}(+${v.extra.toFixed(0)})`).padEnd(27); }).join(''));
