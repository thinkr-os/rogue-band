/** Reusable villain iconography, drawn around the origin at roughly unit-100 size. `P` is a Painter (or anything with fill/stroke/emboss). */
const mirror = (half) => { const p = new Path2D(); const q = new Path2D(half); p.addPath(q); p.addPath(q, new DOMMatrix([-1, 0, 0, 1, 0, 0])); return p; };

export function skull(P, { bone = '#cdbf9f', dark = '#0b0908', m = 0, i = 0, r = .45, up = .30, crack = true } = {}) {
  const B = { c: bone, m, i, r };
  P.emboss(mirror('M0 -100C52 -102 84 -66 82 -22C81 -2 72 10 68 22C78 24 74 42 60 46L52 48L48 74L0 78Z'), B, up, 9);
  P.emboss(mirror('M0 74L44 70L38 104Q20 116 0 116Z'), B, up - .06, 6); // jaw
  P.fill(mirror('M12 6C18 -20 52 -26 62 -4C66 16 48 30 32 28C16 26 8 22 12 6Z'), { c: dark, h: .22, r: .9, m: 0, i: 0 });
  P.fill(mirror('M0 26L10 48Q5 54 0 47Z'), { c: dark, h: .24, r: .9, m: 0, i: 0 });
  P.stroke(mirror('M8 -34Q30 -52 66 -28'), 5, { c: dark, a: .5, h: .42 }); P.stroke(mirror('M60 34Q48 36 40 52'), 3, { c: dark, a: .6, h: .38 });
  for (const x of [-34, -23, -12, 0, 12, 23, 34]) P.stroke(new Path2D(`M${x} 62V${96 - Math.abs(x) * .25}`), 3.4, { c: dark, a: .85, h: .25 }); P.stroke(new Path2D('M-46 74Q0 84 46 74'), 5, { c: dark, a: .9, h: .2 });
  if (crack) P.stroke(new Path2D('M20 -98L14 -78L26 -66L18 -48L28 -38'), 2.6, { c: dark, a: .8, h: .25 });
  for (let k = 0; k < 9; k++) P.stroke(mirror(`M${70 - k * 3} ${-52 + k * 5}q-10 6 -12 18`), 1.4, { c: dark, a: .35 });
}
export function coffin(P, { wood = '#241812', edge = '#c79a4b', m = 1 } = {}) {
  const o = 'M-34 -150L34 -150L74 -84L44 150L-44 150L-74 -84Z', n = 'M-28 -140L28 -140L63 -82L37 140L-37 140L-63 -82Z';
  P.emboss(o, { c: edge, m, r: .32 }, .28, 8); P.fill(n, { c: wood, m: 0, r: .5, h: .62 }); P.stroke('M-22 -128L22 -128L52 -80L30 128L-30 128L-52 -80Z', 3, { c: edge, m, h: .74, r: .3 });
  for (const [x, y] of [[-30, -138], [30, -138], [66, -84], [-66, -84], [40, 142], [-40, 142]]) P.fill(circle(x, y, 5), { c: '#f0d9a0', m: 1, h: .9, r: .25 });
}
export const circle = (x, y, r) => { const p = new Path2D(); p.arc(x, y, r, 0, 7); return p; };
export const ringPath = (x, y, r, r2) => { const p = new Path2D(); p.arc(x, y, r, 0, Math.PI * 2); p.moveTo(x + r2, y); p.arc(x, y, r2, 0, Math.PI * 2, true); return p; };
export function dagger(P, { blade = '#b9b4aa', hilt = '#c79a4b', grip = '#3a0d0a', i = 0 } = {}) {
  P.emboss('M0 130L-13 104L-11 -40L11 -40L13 104Z', { c: blade, m: 1, r: .22, i }, .24, 5); P.stroke('M0 118V-34', 2.4, { c: '#2b2826', h: .55 }); P.emboss(mirror('M0 -40L0 -54L34 -58Q50 -60 52 -70L56 -54Q46 -38 30 -40Z'), { c: hilt, m: 1, r: .3 }, .3, 4);
  P.emboss('M-8 -54L-10 -104L10 -104L8 -54Z', { c: grip, m: 0, r: .6 }, .22, 3); for (let k = 0; k < 6; k++) P.stroke(`M-9 ${-60 - k * 8}L9 ${-64 - k * 8}`, 1.6, { c: hilt, m: 1, h: .8 }); P.emboss(circle(0, -114, 12), { c: hilt, m: 1, r: .25 }, .34, 4); P.fill(circle(0, -114, 5.5), { c: '#c01a0c', r: .1, m: 0, i: .8 });
}
export function eye(P, { line = '#c79a4b', iris = '#b3170a', white = '#d9cbae', rays = 18, m = 1 } = {}) {
  for (let k = 0; k < rays; k++) { const a = k / rays * Math.PI * 2, r0 = 74, r1 = k % 2 ? 98 : 118; P.stroke(`M${Math.cos(a) * r0} ${Math.sin(a) * r0}L${Math.cos(a) * r1} ${Math.sin(a) * r1}`, k % 2 ? 2.5 : 4.5, { c: line, m, r: .3, h: .7, i: .35 }); }
  P.emboss('M-86 0Q-44 -56 0 -56Q44 -56 86 0Q44 52 0 52Q-44 52 -86 0Z', { c: line, m, r: .3 }, .28, 6); P.fill('M-72 0Q-38 -44 0 -44Q38 -44 72 0Q38 41 0 41Q-38 41 -72 0Z', { c: white, m: 0, r: .3, h: .6 });
  P.fill(circle(0, -2, 36), { c: iris, r: .12, h: .72, i: .9 }); for (let k = 0; k < 28; k++) { const a = k / 28 * 6.283; P.stroke(`M${Math.cos(a) * 14} ${-2 + Math.sin(a) * 14}L${Math.cos(a) * 34} ${-2 + Math.sin(a) * 34}`, 1.5, { c: '#2a0300', a: .7 }); } P.fill('M0 -32Q11 -2 0 28Q-11 -2 0 -32Z', { c: '#050404', i: 0, h: .5 }); P.fill(circle(12, -15, 6), { c: '#fff4dc', r: .1 });
}
export function moon(P, { c = '#cdbf9f', m = 0, i = .3 } = {}) { P.emboss('M10 -80A82 82 0 1 0 10 80A62 62 0 1 1 10 -80Z', { c, m, r: .4, i }, .26, 6); P.stroke('M-30 -52Q-58 -10 -32 50', 2, { c: '#1a1410', a: .6, h: .5 }); }
export function batwing(P, side, { c = '#1c1514', edge = '#8a1a10' } = {}) { const s = side; const d = `M0 0Q${40 * s} -70 ${150 * s} -92Q${136 * s} -50 ${166 * s} -6Q${128 * s} -30 ${108 * s} 14Q${84 * s} -16 ${58 * s} 30Q${40 * s} 2 0 26Z`; P.emboss(d, { c, r: .55 }, .18, 6); for (const [x, y] of [[166, -6], [108, 14], [58, 30]]) P.stroke(`M${150 * s} -92Q${x * .9 * s} ${y - 50} ${x * s} ${y}`, 3, { c: edge, h: .76, i: .25 }); P.stroke(d, 2.4, { c: edge, h: .7, i: .3 }); }
export function rose(P, { petal = '#8f130b', dark = '#2c0403', leaf = '#20261a' } = {}) { for (const a of [.4, 2.6, 4.4]) P.at(0, 0, 1, a, q => { q.emboss('M34 0Q64 -30 104 0Q64 30 34 0Z', { c: leaf, r: .6 }, .1, 4); q.stroke('M38 0H96', 2, { c: '#0a0c07', h: .45 }); }); for (let k = 0; k < 14; k++) { const a = k * 2.4, d = 44 - k * 3.1, s = 1 - k * .055; P.at(Math.cos(a) * d * .62, Math.sin(a) * d * .62, s, a, q => { q.emboss('M-6 -34Q34 -34 34 0Q34 34 -6 34Q-22 0 -6 -34Z', { c: petal, r: .42 }, .08 + k * .018, 5); q.stroke('M-4 -32Q32 -30 32 0Q32 30 -4 32', 2.6, { c: dark, a: .85, h: .5 + k * .01 }); }); } }
export function web(P, R, n = 9, { c = '#8b8580', a = .55 } = {}) { const an = []; for (let k = 0; k < n; k++) an.push(k / (n - 1) * Math.PI / 2); for (const t of an) P.stroke(`M0 0L${Math.cos(t) * R} ${Math.sin(t) * R}`, 1.8, { c, a, h: .62 }); for (let q = 1; q < 7; q++) { const r = R * q / 7; let d = `M${r} 0`; for (let k = 1; k < n; k++) { const t0 = (an[k] + an[k - 1]) / 2, rr = r * .86; d += `Q${Math.cos(t0) * rr} ${Math.sin(t0) * rr} ${Math.cos(an[k]) * r} ${Math.sin(an[k]) * r}`; } P.stroke(d, 1.5, { c, a, h: .6 }); } }
export function chain(P, x, y0, y1, { c = '#5d5952', s = 22 } = {}) { let k = 0; for (let y = y0; y < y1; y += s * 1.45, k++) P.at(x, y, 1, 0, q => k % 2 ? q.emboss(new Path2D(`M-4 ${-s * .95}h8v${s * 1.9}h-8z`), { c, m: 1, r: .35 }, .32, 3) : q.stroke(new Path2D(`M${-s * .42} ${-s * .45}a${s * .42} ${s * .42} 0 0 1 ${s * .84} 0v${s * .9}a${s * .42} ${s * .42} 0 0 1 ${-s * .84} 0z`), s * .28, { c, m: 1, r: .35, h: .72 })); }
export function rivet(P, x, y, r = 9, c = '#8c867c') { P.fill(circle(x, y, r * 1.35), { h: .40, c: '#0c0b0b', a: .7 }); P.emboss(circle(x, y, r), { c, m: 1, r: .34 }, .34, r * .4); P.fill(circle(x - r * .25, y - r * .3, r * .35), { c: '#d9d2c4', a: .5 }); }
/** Jagged hairline with branches. */
export function crack(P, x, y, ang, len, w, s, depth = 0) { const r = P.r; let d = `M${x} ${y}`; const n = Math.max(3, len / 26 | 0); for (let k = 0; k < n; k++) { ang += r.range(-.55, .55); x += Math.cos(ang) * len / n; y += Math.sin(ang) * len / n; d += `L${x} ${y}`; if (depth < 2 && r() < .22) crack(P, x, y, ang + r.range(-1.2, 1.2), len * .45, w * .6, s, depth + 1); } P.stroke(d, w, s); }
export { mirror };
