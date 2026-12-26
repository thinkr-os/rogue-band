import { INKS, VOICES, inkText } from './lineup.js';
import { PART_NAME } from './words.js';
/**
 * Everybody on stage: {i: session number, n: the number on their card, name, voice, hex, ink, p}. `seats`: the band's own seats ({part, name, …} by session number, ai = nobody's):
 * who walked on in the middle of the song is only in there, and gets the first colour and number nobody has.
 */
export function castOf(rq, you = 'You', seats = []) {
  const L = (rq.players?.length ? rq.players : [{ part: rq.track || 'guitar', track: rq.track }]).map((p, i) => [p, i]); (seats || []).forEach((x, i) => { if (x && !x.ai && !L.some(l => l[1] === i)) L.push([{ part: x.part, track: x.part, name: x.name, device: x.device, input: x.input, difficulty: x.difficulty, late: true }, i]); }); L.sort((a, b) => a[1] - b[1]);
  const used = new Set(L.map(([p]) => p.hex).filter(Boolean)), nums = new Set(L.filter(([p]) => !p.late).map(([p, i]) => (p.place ?? i) + 1)); return L.map(([p, i]) => {
    const part = p.part || p.track || rq.track || 'guitar', voice = part === 'vocals', inks = voice ? VOICES : INKS, c = inks.find(c => !used.has(c[1])) || inks[i % inks.length]; if (!p.hex) used.add(c[1]); let n = (p.place ?? i) + 1; if (p.late) { n = 1; while (nums.has(n)) n++; nums.add(n); }
    return { i, n, voice, part, name: p.name || (L.length > 1 ? PART_NAME[part] || `Player ${i + 1}` : you), hex: p.hex || c[1], ink: inkText(p.color || c[0]), p };
  });
}
