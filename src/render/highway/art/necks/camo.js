// The plain neck everybody starts with, and the ones that are earned by playing.
import { AW, AH, CX, LANE, BRASS, binding, circle, poly, stains } from './tools.js';
import { mirror, skull } from '../motifs.js';

/** Overlapping blobs that wrap round the tile. */
const blob = (r, R, n = 11) => { const p = []; for (let k = 0; k < n; k++) { const a = k / n * 6.2832, d = R * r.range(.55, 1.15); p.push([Math.cos(a) * d * 1.25, Math.sin(a) * d]); } let d = ''; for (let k = 0; k < n; k++) { const [x, y] = p[k], [u, v] = p[(k + 1) % n]; d += `${k ? 'Q' : `M${(p[n - 1][0] + x) / 2} ${(p[n - 1][1] + y) / 2}Q`}${x} ${y} ${(x + u) / 2} ${(y + v) / 2}`; } return d + 'Z'; };

export const PLAIN = {
  rosewood: { paint(P) { // one plank of dark rosewood, oiled, nothing on it
    P.rect(0, 0, AW, AH, { c: '#28130a', r: .6 });
    for (let k = 0; k < 46; k++) { const x = P.r() * AW, a = P.r.range(12, 46), f = P.r.int(1, 2), ph = P.r() * 7; const d = new Path2D(); for (let y = 0; y <= AH; y += 64) { const X = x + Math.sin(ph + y / AH * 6.2832 * f) * a; y ? d.lineTo(X, y) : d.moveTo(X, y); } P.stroke(d, P.r.range(14, 70), { c: P.r.pick(['#3a1c0f', '#170a05', '#442312', '#1f0e07']), a: .34, blur: 12, once: 1 }); }
    P.grain(0, AW, { n: 760, light: '#6a3a1e', dark: '#080302', a: .46, depth: .045 }); P.grain(0, AW, { n: 220, light: '#84502c', dark: '#050302', a: .26, depth: .07 });
    for (const s of [-1, 1]) { P.rect(CX + s * 2.545 * LANE - 13, 0, 26, AH, { c: '#8f8064', r: .5, h: .6 }); P.rect(CX + s * 2.545 * LANE - s * 13 - 2, 0, 4, AH, { c: '#060302', h: .34 }); }
  } },
};
export const EARNED = {
  woodland: { paint(P) {
    P.rect(0, 0, AW, AH, { c: '#26301c', r: .95 }); const cols = ['#11150d', '#3a2c1a', '#4b5232', '#1b2414']; for (const c of cols) for (let k = 0; k < 24; k++) P.at(P.r() * AW, P.r() * AH, [1, 1.2], P.r() * 6.3, q => q.fill(blob(q.r, q.r.range(70, 160)), { c, r: .95, h: q.r.range(.46, .54) }));
    for (let k = 0; k < 13; k++) P.at(P.r.range(90, AW - 90), (k + P.r()) * AH / 13, P.r.range(.8, 1.5), P.r.range(-.6, .6), q => skull(q, { bone: k % 2 ? '#4b5232' : '#3a2c1a', dark: '#11150d', up: .05, r: .95, crack: false }));
    const w = new Path2D(); for (let y = 0; y < AH; y += 8) { w.moveTo(0, y); w.lineTo(AW, y); } for (let x = 0; x < AW; x += 8) { w.moveTo(x, 0); w.lineTo(x, AH); } P.stroke(w, 1.6, { c: '#000', a: .24, h: .42, once: 1 }); for (const x of [150, AW - 150]) { P.rect(x - 5, 0, 10, AH, { c: '#0a0d07', a: .7, h: .4 }); for (let y = 0; y < AH; y += 32) P.rect(x - 2, y + 5, 4, 20, { c: '#6a7048', h: .7 }); }
  } },
  hotrod: { paint(P) {
    P.rect(0, 0, AW, AH, { c: '#09090b', r: .12 }); for (let k = 0; k < 1400; k++) P.fill(circle(P.r() * AW, P.r() * AH, P.r.range(.8, 2)), { c: '#5a5f70', a: .5, m: 1, once: 1 });
    // Two rows of long licks, each a belly, a waist and a tip that curls over; layers get smaller and hotter towards the middle.
    const lick = (x, y, h, w, l) => `M${x - w} ${y}C${x - w * 1.5} ${y - h * .22} ${x - w * 1.1} ${y - h * .42} ${x - w * .25} ${y - h * .52}C${x + w * .35} ${y - h * .62} ${x + w * .1 + l * .4} ${y - h * .8} ${x + l} ${y - h}C${x + l * .8 + w * .75} ${y - h * .84} ${x + w * 1.25} ${y - h * .62} ${x + w * .72} ${y - h * .46}C${x + w * .45} ${y - h * .34} ${x + w * 1.35} ${y - h * .2} ${x + w} ${y}Z`;
    const ROW = [[-440, 900, 92, 60], [-300, 1240, 104, -70], [-128, 860, 96, 70], [28, 1330, 112, -64], [196, 940, 98, 66], [350, 1200, 104, -60], [480, 820, 84, 40]];
    for (let b = 2; b >= 0; b--) { const y = 1536 * b + 1300; for (const [c, s, i] of [['#c9b070', 1.05, .3], ['#6d0d05', 1, .5], ['#b83a06', .78, .65], ['#d8901a', .5, .8], ['#f0d080', .24, .85]]) for (const [x, h, w, l] of ROW) P.fill(new Path2D(lick(CX + x, y + 30, h * s, w * (s > 1 ? 1.14 : .3 + s * .7), l * s)), { c, i, r: .1, h: .5 + s * .08 }); const g = P.L.c.createLinearGradient(0, y - 520, 0, y + 30); g.addColorStop(0, 'rgba(9,9,11,0)'); g.addColorStop(.92, 'rgba(9,9,11,1)'); g.addColorStop(1, 'rgba(9,9,11,1)'); const g2 = P.L.i.createLinearGradient(0, y - 520, 0, y + 30); g2.addColorStop(0, 'rgba(0,0,0,0)'); g2.addColorStop(.92, 'rgba(0,0,0,1)'); g2.addColorStop(1, 'rgba(0,0,0,1)'); P.rect(0, y - 520, AW, 552, { c: g, i: g2 }); }
    for (const y of [1210, 2746]) P.at(CX, y, [1.5, 1.8], 0, q => skull(q, { bone: '#c9b070', m: .8, r: .2, i: .2 })); binding(P, '#c9b070', 1, 7, .3);
  } },
  gold: { paint(P) {
    P.rect(0, 0, AW, AH, { c: '#8f6212', m: 1, r: .2 }); P.brushed(0, 0, AW, AH, { c: '#e8bf5a', a: .12, n: 700 }); const G = { c: '#e0b048', m: 1, r: .14 }, D = { c: '#2c1a03', m: 1, r: .5 };
    const scroll = 'M0 0C60 -10 96 -60 70 -100C50 -128 8 -116 14 -84C20 -62 50 -70 46 -88M0 0C-14 -50 -70 -66 -92 -34C-104 -6 -72 16 -54 -4M70 -100C96 -140 130 -150 150 -138';
    for (let j = 0; j < 12; j++) for (const s of [-1, 1]) P.at(CX + s * (j % 2 ? 270 : 190), j * 256 + 128, [s * 1.35, j % 2 ? 1.5 : -1.5], j % 3 * .2, q => { q.stroke(scroll, 17, { ...D, h: .3 }); q.stroke(scroll, 9, { ...G, h: .8, i: .12 }); for (const [x, y] of [[150, -138], [-54, -4], [46, -88]]) q.emboss(circle(x, y, 8), G, .36, 3); });
    for (const y of [512, 2048]) P.at(CX, y, [2.2, 2.6], 0, q => { q.fill(circle(0, 0, 122), { c: '#1c1002', m: 1, a: .8, blur: 14, h: .3 }); for (let k = 0; k < 36; k++) q.at(0, 0, 1, k / 36 * 6.2832, w => w.emboss('M-7 -92L0 -126L7 -92Z', { ...G, i: .15 }, .3, 2)); q.emboss(circle(0, 0, 92), { ...G, c: '#a87618' }, .2, 6); q.at(0, -4, .74, 0, w => skull(w, { bone: '#edc566', m: 1, r: .12, dark: '#1c1002', i: .12 })); });
    for (const y of [1280, 2816]) P.at(CX, y, [2.0, 2.2], 0, q => { q.fill('M0 -90L96 0L0 90L-96 0Z', { ...D, h: .28 }); q.emboss('M0 -80L84 0L0 80L-84 0Z', G, .3, 6); q.fill('M0 -56L58 0L0 56L-58 0Z', { c: '#6a0b08', i: .9, r: .04, m: 0, h: .8 }); q.fill('M0 -56L58 0L0 0Z', { c: '#c4241a', i: 1, m: 0, h: .9 }); q.fill('M0 56L-58 0L0 0Z', { c: '#38050a', i: .5, m: 0, h: .7 }); });
    binding(P, '#f0cd74', 1, 14, .3); P.scratches(120, { a: .3, c: '#ffe9a8' });
  } },
  diamond: { paint(P) {
    const nx = 8, ny = 24, w = AW / nx, h = AH / ny, r = P.r, pt = []; for (let j = 0; j <= ny; j++) { pt.push([]); for (let i = 0; i <= nx; i++) pt[j].push(j === ny ? [pt[0][i][0], AH + pt[0][i][1]] : [i * w + (i % nx ? r.range(-30, 30) : 0), j * h + r.range(-32, 32)]); }
    const cols = ['#5f7c8c', '#8fb0c0', '#2c3f4c', '#b8d4de', '#1c2a34', '#6d8f9e', '#45606e', '#a4c4d0']; P.rect(0, 0, AW, AH, { c: '#2c3f4c', m: .75, r: .05 });
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = pt[j][i], b = pt[j][i + 1], c = pt[j + 1][i + 1], d = pt[j + 1][i], m = [(a[0] + b[0] + c[0] + d[0]) / 4 + r.range(-18, 18), (a[1] + b[1] + c[1] + d[1]) / 4 + r.range(-18, 18)]; [[a, b], [b, c], [c, d], [d, a]].forEach(([p, q]) => { const k = r.int(0, 7), t = new Path2D(poly(p, q, m)); P.fill(t, { c: cols[k], m: .7, r: r.range(.02, .16), h: r.range(.3, .8), i: k === 3 ? .8 : k === 1 ? .3 : .05 }); P.stroke(t, 2, { c: '#dff2f8', a: .55, h: .85, i: .25 }); }); }
    for (let k = 0; k < 40; k++) P.at(r() * AW, r() * AH, r.range(.2, .6), 0, q => q.fill('M0 -100L9 -9L100 0L9 9L0 100L-9 9L-100 0L-9 -9Z', { c: '#ffffff', i: 1, h: .9, m: 0 })); binding(P, '#dff2f8', 1, 8, .5);
  } },
  blackopal: { paint(P) {
    P.rect(0, 0, AW, AH, { c: '#04030a', r: .08 }); const r = P.r, hues = ['#3a0f7a', '#0b3fa0', '#8a1470', '#0a7a80', '#5a18b0', '#b01e58'];
    const curl = (n, w0, w1, a, i, blur) => { for (let k = 0; k < n; k++) { const x = r() * AW, A = r.range(60, 260), f = r.int(1, 3), ph = r() * 7, g = r.int(3, 6), d = new Path2D(); for (let y = 0; y <= AH; y += 32) { const t = y / AH * 6.2832, X = x + Math.sin(t * f + ph) * A + Math.sin(t * g + ph * 2.3) * A * .32; y ? d.lineTo(X, y) : d.moveTo(X, y); } P.stroke(d, r.range(w0, w1), { c: r.pick(hues), a, i, blur, h: .5, once: 1 }); } };
    curl(24, 60, 190, .30, .28, 40); curl(30, 10, 40, .42, .6, 12); for (let k = 0; k < 26; k++) P.at(r() * AW, r() * AH, [r.range(.4, 1.6), r.range(.4, 1.6)], r() * 6, q => q.fill(blob(q.r, 90), { c: '#020106', a: .7, i: 0, blur: 22, h: .42 })); curl(20, 2, 6, .9, 1, 2);
    for (let k = 0; k < 420; k++) P.fill(circle(r() * AW, r() * AH, r.range(1, 4.4)), { c: r.pick(['#d8e8ff', '#ffc8f0', '#bfffff']), i: 1, a: r.range(.4, 1), once: 1 });
    for (let k = 0; k < 6; k++) { const y = (k + .5) * 512; P.at(CX + (k % 2 ? 190 : -190), y, [1.1, 1.3], k % 2 ? .3 : -.3, q => skull(q, { bone: '#0b0716', dark: '#6a20c8', up: .12, r: .05, i: 0, crack: false })); } binding(P, '#6a3ac0', 1, 7, 1);
  } },
};
