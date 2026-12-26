import { Painter, AW, AH } from './painter.js';
import { PLAIN, EARNED } from './necks/camo.js';
import { CANADA } from './necks/canada.js';
import { BRITAIN } from './necks/britain.js';
import { skull, coffin, dagger, eye, moon, batwing, rose, web, chain, rivet, crack, circle, ringPath } from './motifs.js';

const CX = AW / 2, LANE = AW / 5.24, lx = (k) => CX + (k - 2) * LANE, BONE = '#cdbf9f', BRASS = '#c79a4b', INK = '#0b0a0c', BLOOD = '#a5170b';

/** Artwork only; names, inlay colour and gloss live in ../looks.js */
export const BOARDS = {
  ebony: {
    paint(P) {
      for (let k = 0; k < 5; k++) { const x = CX - 2.62 * LANE + k * 1.048 * LANE; P.rect(x, 0, 1.048 * LANE, AH, { c: ['#1b120d', '#21160f', '#191009', '#20150e', '#1a110c'][k] }); P.grain(x, x + 1.048 * LANE, { n: 150, light: '#4a3322', a: .42 }); P.rect(x - 2, 0, 4, AH, { c: '#050303', h: .3 }); }
      P.at(CX, 640, [2.1, 2.5], 0, q => { coffin(q); q.at(0, -38, .42, 0, w => skull(w, { i: .25 })); for (const s of [-1, 1]) q.at(s * 13, 62, [.42, .42], s * .62, w => dagger(w, { hilt: BRASS })); });
      for (const s of [-1, 1]) P.at(CX + s * 150, 640, [1.55, 1.9], 0, q => batwing(q, s, { c: '#2a120e', edge: '#c0281a' }));
      P.at(CX, 1610, [1.5, 1.9], 0, q => { q.stroke(circle(0, 0, 128), 4, { c: BRASS, m: 1, r: .3, h: .7, i: .5 }); q.stroke(circle(0, 0, 118), 1.6, { c: BRASS, m: 1, r: .3, h: .66 }); eye(q); for (let k = 0; k < 8; k++) q.at(0, 0, 1, k * Math.PI / 4 + .39, w => w.at(0, -146, .16, 0, v => moon(v, { i: .4 }))); });
      P.at(CX, 2420, [1.6, 2.0], 0, q => { for (const s of [-1, 1]) q.at(0, 0, 1, s * .72, w => dagger(w)); q.at(0, -14, .92, 0, w => skull(w, { i: .3 })); });
      for (const s of [-1, 1]) { const x = CX + s * 2.1 * LANE; for (let k = 0; k < 8; k++) P.at(x, 192 + k * 384, [.62, .8], s > 0 ? Math.PI : 0, q => k % 2 ? moon(q) : (q.emboss('M0 -70L30 0L0 70L-30 0Z', { c: BONE, r: .4, i: .35 }), q.stroke('M0 -46L18 0L0 46L-18 0Z', 2.5, { c: '#2a1d12', h: .55 }))); P.rect(CX + s * 2.45 * LANE - 5, 0, 10, AH, { c: BRASS, m: 1, r: .32, h: .62, i: .3 }); }
      for (const y of [1130, 2010, 2890]) { P.stroke(`M${CX - 380} ${y}Q${CX - 160} ${y - 60} ${CX} ${y}Q${CX + 160} ${y + 60} ${CX + 380} ${y}`, 5, { c: BRASS, m: 1, r: .3, h: .68, i: .4 }); P.stroke(`M${CX - 380} ${y}Q${CX - 160} ${y + 60} ${CX} ${y}Q${CX + 160} ${y - 60} ${CX + 380} ${y}`, 5, { c: BRASS, m: 1, r: .3, h: .68, i: .4 }); P.at(CX, y, [.7, .9], 0, q => { q.emboss('M0 -52L40 0L0 52L-40 0Z', { c: BLOOD, r: .12, i: .9 }); q.stroke('M0 -52L40 0L0 52L-40 0ZM-40 0H40', 3, { c: BRASS, m: 1, h: .8 }); }); }
      P.scratches(160, { a: .22 });
    },
  },
  arterial: {
    paint(P) {
      P.rect(0, 0, AW, AH, { c: '#1a0303', r: .22 }); for (let k = 0; k < 34; k++) P.at(P.r() * AW, P.r() * AH, P.r.range(.6, 2.2), 0, q => q.fill(circle(0, 0, 100), { c: P.r() < .5 ? '#2c0504' : '#0c0202', a: .4, blur: 40 }));
      const vessel = (x, y, a, w, n, d) => { let D = `M${x} ${y}`; const kids = []; for (let k = 0; k < n; k++) { a += P.r.range(-.42, .42); a = a * .93 + (-Math.PI / 2 + (x < CX ? -.22 : .22) * d) * .07; const nx = x + Math.cos(a) * 46, ny = y + Math.sin(a) * 62; D += `Q${x + Math.cos(a - .3) * 26} ${y + Math.sin(a - .3) * 34} ${nx} ${ny}`; x = nx; y = ny; if (d < 3 && P.r() < .30) kids.push([x, y, a + (P.r() < .5 ? -1 : 1) * P.r.range(.5, 1.1), w * .6, n * .55 | 0, d + 1]); } P.stroke(D, w * 2.3, { h: .58, a: .4, c: '#050000' }); P.stroke(D, w * 1.6, { h: .66, a: .6, c: '#050000' }); P.stroke(D, w, { c: d ? '#7d1109' : '#a5180c', h: .78, r: .16, i: .55 }); P.stroke(D, w * .3, { c: '#e2553a', a: .55, h: .84, i: 1 }); kids.forEach(k => vessel(...k)); };
      for (const s of [-1, 1]) for (let y = AH; y > 0; y -= 768) { vessel(CX + s * 60, y, -Math.PI / 2 + s * .9, 20, 15, 0); vessel(CX + s * 440, y - 300, -Math.PI / 2 - s * .4, 12, 12, 1); }
      const heart = (x, y, s) => P.at(x, y, [s, s * 1.25], .12, q => {
        q.emboss('M-10 -96C-14 -150 -44 -150 -46 -118L-40 -70C-96 -74 -118 -20 -96 34C-76 88 -22 118 14 140C54 104 104 62 104 4C104 -48 66 -78 34 -72L36 -112C40 -142 8 -146 10 -118L8 -92Z', { c: '#8d1409', r: .2, i: .35 }, .32, 14);
        q.emboss('M34 -72C40 -120 92 -122 96 -92L82 -84C80 -102 56 -100 54 -66Z', { c: '#5d0f22', r: .25 }, .36, 5); q.emboss('M-40 -70C-60 -110 -104 -104 -104 -76L-90 -72C-88 -88 -66 -86 -56 -60Z', { c: '#5d0f22', r: .25 }, .36, 5);
        for (const d of ['M-4 -78C10 -30 -18 14 6 66C14 88 12 112 14 134', 'M0 -20C34 -10 54 20 84 8', 'M-6 22C-40 20 -60 40 -80 24', 'M4 52C30 56 44 78 62 70', 'M-10 -40C-40 -36 -60 -10 -92 -14']) { q.stroke(d, 9, { c: '#3d0508', h: .86 }); q.stroke(d, 4, { c: '#ff6a42', i: 1, h: .92 }); }
        for (let k = 0; k < 16; k++) q.stroke(`M${-80 + k * 9} ${40 + Math.sin(k) * 18}q8 20 4 40`, 1.4, { c: '#1a0202', a: .5 }); });
      heart(CX, 700, 1.75); heart(CX, 2236, 1.75);
      for (const y of [1468, 3004]) { P.at(CX, y, [1.3, 1.6], 0, q => { for (const s of [-1, 1]) q.at(0, 0, 1, s * 1.05, w => dagger(w, { i: .1 })); q.at(0, 0, .9, 0, w => rose(w)); }); }
      P.scratches(60, { a: .14, c: '#ff9a80' });
    },
  },
  ossuary: {
    paint(P) {
      P.rect(0, 0, AW, AH, { c: '#17120d', r: .85 }); for (let k = 0; k < 900; k++) P.fill(circle(P.r() * AW, P.r() * AH, P.r.range(2, 13)), { c: P.r.pick(['#241c14', '#0e0a07', '#2d241a', '#1c1610']), h: P.r.range(.35, .55), a: .8 });
      const vert = 192, n = AH / vert;
      for (let k = 0; k < n; k++) { const y = (k + .5) * vert;
        for (const s of [-1, 1]) { const d = `M${s * 44} -26C${s * 190} -112 ${s * 380} -84 ${s * 470} 74L${s * 440} 92C${s * 352} -30 ${s * 190} -58 ${s * 48} 14Z`; P.at(CX, y, 1, 0, q => { q.fill(d, { c: '#050403', h: .3, a: .7, blur: 14 }); q.emboss(d, { c: ['#b9aa8a', '#a89a7c', '#c2b392'][k % 3], r: .5 }, .28, 14); q.stroke(`M${s * 60} -14C${s * 200} -90 ${s * 370} -64 ${s * 452} 80`, 3, { c: '#efe2c2', a: .4, h: .9 }); for (let j = 0; j < 5; j++) q.stroke(`M${s * (110 + j * 66)} ${-52 + j * 9 + (j > 3 ? 22 : 0)}l${s * 14} 26`, 1.6, { c: '#3a2d1c', a: .55, h: .6 }); }); }
        P.at(CX, y, [1.05, 1], 0, q => { q.fill('M-64 -84H64V84H-64Z', { c: '#070504', h: .28, a: .6, blur: 16 }); q.emboss('M-52 -72Q0 -90 52 -72L40 -18L78 -34L84 -8L40 16L52 66Q0 84 -52 66L-40 16L-84 -8L-78 -34L-40 -18Z', { c: BONE, r: .45 }, .32, 9); q.emboss('M-14 -46L0 -64L14 -46L10 44L0 62L-10 44Z', { c: '#e4d7b6', r: .4 }, .42, 4); q.fill(circle(0, 0, 9), { c: '#1a0402', h: .5, i: 1 }); q.stroke('M-50 -64Q0 -80 50 -64M-48 60Q0 76 48 60', 3, { c: '#4a3a24', h: .55 }); }); }
      for (const y of [384, 1920]) P.at(CX, y, [1.9, 2.15], 0, q => { q.fill(circle(0, 10, 110), { c: '#050302', a: .8, blur: 22, h: .3 }); skull(q, { i: .2 }); for (const s of [-1, 1]) q.fill(circle(s * 34, 6, 7), { c: '#ff7a1a', i: 1 }); });
      for (const y of [1152, 2688]) for (const s of [-1, 1]) P.at(CX + s * 300, y, [1.0, 1.15], s * .25, q => { q.fill(circle(0, 10, 104), { c: '#050302', a: .7, blur: 20, h: .3 }); skull(q, { bone: '#a99a7b' }); });
      for (let k = 0; k < 46; k++) crack(P, P.r() * AW, P.r() * AH, P.r() * 7, P.r.range(60, 200), 1.8, { c: '#0d0805', a: .7, h: .25 });
    },
  },
  foundry: {
    paint(P) {
      P.rect(0, 0, AW, AH, { c: '#2b2b2d', m: .9, r: .42 }); P.brushed(0, 0, AW, AH, { n: 1500, a: .22 });
      for (let y = 0, j = 0; y < AH; y += 48, j++) for (let x = (j % 2) * 32; x < AW; x += 64) P.at(x, y, 1, j % 2 ? .78 : -.78, q => { q.fill('M-19 0Q0 -8 19 0Q0 8 -19 0Z', { c: '#4b4b4d', h: .78, r: .28 }); });
      const plate = 768; for (let k = 0; k < 4; k++) { const y = k * plate; P.rect(0, y - 7, AW, 14, { c: '#060606', h: .15, m: .2, r: .9 }); P.rect(0, y + 8, AW, 5, { c: '#8f8b84', h: .7 }); for (let x = 50; x < AW; x += 92) { rivet(P, x, y + 40, 11); rivet(P, x, y - 40, 11); } }
      const haz = (y, h) => { P.rect(60, y, AW - 120, h, { c: '#b8861f', m: 0, r: .62, h: .56 }); P.clip(new Path2D(`M60 ${y}h${AW - 120}v${h}H60z`), () => { for (let x = -200; x < AW + 200; x += 128) P.fill(new Path2D(`M${x} ${y + h}l${h * .8} ${-h}h64l${-h * .8} ${h}z`), { c: '#0c0b0b', r: .55, m: 0 }); }); P.stroke(new Path2D(`M60 ${y}H${AW - 60}M60 ${y + h}H${AW - 60}`), 4, { c: '#0a0a0a', h: .4 }); };
      haz(150, 74); haz(AH - 700, 74);
      const paint = { c: '#c9beab', m: 0, r: .7, h: .55, a: .82 }; P.text('KEEP CLEAR', CX, 500, 190, paint, { stretch: 1.7 }); P.text('VILLAIN AT WORK', CX, 1180, 120, { ...paint, c: '#c2341f' }, { stretch: 1.8 }); P.text('No. 5', CX, 1810, 330, { ...paint, a: .6 }, { stretch: 1.5 });
      for (const [x, w] of [[CX - 250, 12], [CX, 12], [CX + 250, 12]]) P.rect(x - w / 2, 400, w, 200, { c: '#2b2b2d', m: .9, r: .42 }); P.rect(120, 1172, AW - 240, 13, { c: '#2b2b2d', m: .9 }); P.rect(200, 1800, AW - 400, 20, { c: '#2b2b2d', m: .9 });
      P.at(CX, 2700, [2.0, 2.4], 0, q => { q.fill(ringPath(0, 0, 118, 98), { ...paint, rule: 'nonzero' }); skull(q, { bone: '#c9beab', dark: '#262628', up: .06, r: .7 }); });
      for (let k = 0; k < 9; k++) { const x = P.r() * AW, y = P.r() * AH; P.splat(x, y, P.r.range(30, 90), { c: '#0c0a08', m: .1, r: .85, a: .6 }); P.fill(circle(x, y, 130), { c: '#3f1c0a', a: .22, blur: 40, m: .3 }); }
      for (const s of [-1, 1]) for (const [y0, y1] of [[720, 1500], [1880, 2500]]) P.stroke(`M${CX + s * 380} ${y0}L${CX + s * 380} ${y1}`, 14, { c: '#0a0605', i: .9, h: .28, m: 0 });
      P.scratches(420, { a: .5, c: '#b9b4aa', len: 220 });
    },
  },
  serpent: {
    paint(P) {
      P.rect(0, 0, AW, AH, { c: '#120c0b', r: .35 }); const sw = 64, sh = 48;
      for (let y = AH + sh, j = 0; y > -sh; y -= sh / 2, j++) for (let x = (j % 2) * sw / 2; x <= AW + sw; x += sw) { const v = P.r(); P.fill(`M${x} ${y - sh * .75}Q${x + sw * .56} ${y - sh * .3} ${x} ${y + sh * .62}Q${x - sw * .56} ${y - sh * .3} ${x} ${y - sh * .75}Z`, { c: v < .33 ? '#1f1513' : v < .66 ? '#261816' : '#1a1110', h: .48 + v * .06, r: .28 }); P.stroke(`M${x - sw * .4} ${y - sh * .1}Q${x - 6} ${y + sh * .5} ${x} ${y + sh * .6}Q${x + 6} ${y + sh * .5} ${x + sw * .4} ${y - sh * .1}`, 2.2, { c: '#050303', h: .3 }); }
      const T = 1536, amp = 235, pt = (y, ph) => CX + Math.sin(y / T * Math.PI * 2 + ph) * amp;
      const body = (ph, hue, y0, y1) => {
        for (let y = y1; y >= y0; y -= 12) P.fill(circle(pt(y, ph), y, 72), { c: '#030202', a: .16, h: .4 });
        for (let y = y1; y >= y0; y -= 12) { const x = pt(y, ph), k = Math.round(y / 12), band = k % 8 < 4 ? hue[0] : hue[1]; for (const [w, h, c, a] of [[60, .58, '#0a0404', 1], [54, .66, band, 1], [42, .74, band, 1], [28, .80, hue[2], .10], [13, .84, hue[2], .18]]) P.fill(circle(x - (60 - w) * .22, y, w), { c, a, h, r: .24, m: .35 }); }
        for (let y = y1; y >= y0; y -= 24) { const x = pt(y, ph), k = Math.round(y / 24); for (let j = -2; j <= 2; j++) P.stroke(`M${x + j * 21 - 11} ${y - 8}q11 18 22 0`, 2.2, { c: '#080303', a: .6, h: .55 }); if (k % 4 === 0) { P.fill(`M${x} ${y - 28}L${x + 24} ${y}L${x} ${y + 28}L${x - 24} ${y}Z`, { c: hue[3], m: 1, r: .25, i: .55, h: .9 }); P.stroke(`M${x} ${y - 16}L${x + 13} ${y}L${x} ${y + 16}L${x - 13} ${y}Z`, 2, { c: '#120706', h: .7 }); } }
      };
      const A = ['#5a140b', '#3a0c08', '#e0573a', BRASS], B = ['#4d4438', '#2e2821', '#efe0c0', '#e0c27a'];
      for (let h = 0; h < 4; h++) { const y0 = h * T / 2, first = h % 2; body(first ? 0 : Math.PI, first ? A : B, y0, y0 + T / 2); body(first ? Math.PI : 0, first ? B : A, y0, y0 + T / 2); }
      for (const [y, hue] of [[400, A], [1936, B]]) P.at(CX, y, [1.55, 1.75], 0, q => {
        const head = 'M0 -104C30 -104 44 -84 74 -58C104 -30 96 8 66 30C48 46 40 74 24 98Q0 116 -24 98C-40 74 -48 46 -66 30C-96 8 -104 -30 -74 -58C-44 -84 -30 -104 0 -104Z';
        q.fill(head, { c: '#030202', a: .8, blur: 20, h: .35 }); q.stroke('M0 104V140M0 140C-4 156 -16 158 -24 172M0 140C4 156 16 158 24 172', 7, { c: '#d8351c', h: .6, i: .8 }); q.emboss(head, { c: hue[1], r: .22, m: .3 }, .30, 16);
        q.at(0, -4, .88, 0, w => w.fill(head, { c: hue[0], h: .84, blur: 5 })); for (const e of [-1, 1]) { q.emboss(`M${e * 16} -44C${e * 34} -62 ${e * 62} -44 ${e * 66} -16C${e * 52} -20 ${e * 30} -14 ${e * 16} -44Z`, { c: hue[1] }, .42, 5); q.fill(`M${e * 24} -34Q${e * 46} -42 ${e * 58} -14Q${e * 38} -6 ${e * 24} -34Z`, { c: '#ffb020', i: 1, r: .1, h: .9 }); q.stroke(`M${e * 40} -36L${e * 43} -11`, 5, { c: '#050303', i: 0 }); q.fill(`M${e * 8} 78q${e * 8} -8 ${e * 10} 4z`, { c: '#050303', h: .5 }); q.stroke(`M${e * 62} 28Q${e * 40} 52 ${e * 26} 90`, 3, { c: '#080303', h: .6 }); }
        for (let j = 0; j < 6; j++) for (let i = -2; i <= 2; i++) if (Math.abs(i) * 14 < 58 - j * 8) q.stroke(`M${i * 17 - 9 + (j % 2) * 8} ${-84 + j * 15}q9 13 18 0`, 1.8, { c: '#080303', a: .6, h: .7 }); q.fill('M0 -72L15 -44L0 -6L-15 -44Z', { c: hue[3], m: 1, r: .25, i: .7, h: .95 }); });
      for (const s of [-1, 1]) P.rect(CX + s * 2.47 * LANE - 6, 0, 12, AH, { c: BRASS, m: 1, r: .3, h: .66, i: .25 }); P.scratches(80, { a: .18 });
    },
  },
  gigposter: {
    paint(P) {
      P.rect(0, 0, AW, AH, { c: '#221a15', r: .92 }); const r = P.r, cols = ['#8f1d12', '#c9bb9c', '#17120f', '#a27a2e', '#5b120c', '#b7a888'];
      const tear = (x, y, w, h) => { const p = new Path2D(); let first = true; const edge = (x0, y0, x1, y1) => { const n = 16; for (let k = 0; k < n; k++) { const t = k / n, j = r.range(-7, 7); const X = x0 + (x1 - x0) * t + (y1 === y0 ? 0 : j), Y = y0 + (y1 - y0) * t + (y1 === y0 ? j : 0); first ? p.moveTo(X, Y) : p.lineTo(X, Y); first = false; } }; edge(x, y, x + w, y); edge(x + w, y, x + w, y + h); edge(x + w, y + h, x, y + h); edge(x, y + h, x, y); p.closePath(); return p; };
      const sheet = (x, y, w, h, c, rot, f) => P.at(x, y, 1, rot, q => { const p = tear(-w / 2, -h / 2, w, h); q.fill(p, { c: '#040302', a: .65, blur: 12, h: .42 }); q.stroke(p, 7, { c: '#d8ccb2', h: .62 }); q.fill(p, { c, h: .60, r: .88 }); f?.(q, w, h); });
      for (let k = 0; k < 26; k++) sheet(r() * AW, r() * AH, r.range(180, 420), r.range(200, 460), r.pick(cols), r.range(-.2, .2), (q, w, h) => { for (let j = 0; j < 5; j++) q.fill(new Path2D(`M${-w * .4} ${-h * .35 + j * h * .15}h${w * r.range(.3, .8)}v${r.range(6, 26)}h${-w * .5}z`), { c: r.pick(['#120e0c', '#d9ccb0', '#7a170d']), a: .5 }); });
      const half = (x, y, R, c) => { for (let j = -12; j <= 12; j++) for (let i = -12; i <= 12; i++) { const d = Math.hypot(i, j) / 12; if (d < 1) P.fill(circle(x + (i + (j & 1) * .5) * R / 12, y + j * R / 12 * 1.2, (1 - d) * R / 15), { c, a: .8 }); } };
      const T = (t, y, px, c, s = 1.5, rot = 0) => P.text(t, CX, y, px, { c, r: .8, h: .63, a: .92 }, { stretch: s, rot });
      sheet(CX, 420, 900, 640, '#b9aa88', .012); half(CX, 420, 330, '#8f1d12'); P.at(CX, 400, [2.3, 2.7], 0, q => skull(q, { bone: '#e2d6ba', dark: '#120d0b', up: .05, r: .85 })); T('ONE NIGHT ONLY', 690, 92, '#1a1310', 1.3);
      sheet(CX, 1160, 930, 620, '#7d160c', -.016); T('HEROES', 1040, 300, '#e2d6ba', 1.25); T('ARE OVER', 1350, 200, '#120d0b', 1.3); P.fill(new Path2D(`M90 1218h${AW - 180}v16H90z`), { c: '#e2d6ba', i: .5 });
      sheet(CX, 1960, 910, 720, '#16110f', .02); T('WANTED', 1740, 250, '#c9bb9c', 1.3); P.at(CX, 2010, [1.7, 1.9], 0, q => { q.fill(circle(0, 0, 100), { c: '#8f1d12', i: .3 }); eye(q, { line: '#d9ccb0', m: 0 }); }); T('LOUD OR ALIVE', 2262, 110, '#a5230f', 1.3);
      sheet(CX, 2740, 920, 600, '#a8812f', -.01); P.at(CX, 2700, [1.7, 2], 0, q => { for (const s of [-1, 1]) q.at(0, 0, 1, s * .9, w => dagger(w, { blade: '#1a1310', hilt: '#1a1310', grip: '#7d160c' })); q.fill(circle(0, 0, 60), { c: '#1a1310' }); }); P.text('V', CX, 2706, 150, { c: '#d9ab4b', i: .8 }, { stretch: 1.3 });
      for (let k = 0; k < 16; k++) { const x = r() * AW, y = r() * AH; sheet(x, y, r.range(40, 130), r.range(60, 240), r.pick(['#c9bb9c', '#2a201a', '#d8ccb2']), r.range(-.5, .5)); }
      for (const [x, y] of [[90, 130], [930, 130], [80, 880], [940, 900], [100, 1640], [920, 1650], [90, 2460], [930, 2470]]) P.at(x, y, 1, r.range(-.6, .6), q => q.fill('M-60 -20h120v40h-120z', { c: '#a59a80', r: .5, h: .68, a: .75 }));
      for (let k = 0; k < 7; k++) P.splat(r() * AW, r() * AH, r.range(20, 60), { c: '#0d0908', a: .7 }); P.scratches(200, { a: .3, c: '#0c0908' });
    },
  },
  cathedral: {
    paint(P) {
      P.rect(0, 0, AW, AH, { c: '#0d0b0f', r: .5, h: .7 }); const lead = { c: '#3d3833', m: .9, r: .35, h: .82 }, tint = ['#4a0a10', '#3a0620', '#1c0a3a', '#0a1c3a', '#5a2606', '#4a0410', '#2a0834'], r = P.r;
      const pane = (p, c, i = .75) => { P.fill(p, { c, r: .1, h: .5, i }); P.stroke(p, 9, lead); };
      const arch = (x, w, y0, y1) => { const h = w * .95; const p = `M${x - w / 2} ${y1}V${y0 + h}Q${x - w / 2} ${y0 + h * .3} ${x} ${y0}Q${x + w / 2} ${y0 + h * .3} ${x + w / 2} ${y0 + h}V${y1}Z`; P.stroke(p, 30, { h: .3, c: '#050406' }); P.clip(new Path2D(p), () => { const n = Math.ceil((y1 - y0) / 88); for (let j = 0; j < n; j++) for (let i = 0; i < 2; i++) { const px = x - w / 2 + i * w / 2, py = y0 + j * 88 + (i ? 44 : 0), q = r.range(-10, 10); pane(new Path2D(`M${px} ${py}L${px + w / 2} ${py + 24 + q}V${py + 100}L${px} ${py + 88}Z`), r.pick(tint), r.range(.35, .8)); } }); P.stroke(p, 16, { ...lead, c: '#6a6157' }); };
      for (const y of [0, AH / 2]) { for (let k = 0; k < 5; k++) arch(lx(k), LANE * .86, y + 560 + Math.abs(k - 2) * 60, y + AH / 2 - 40);
        P.at(CX, y + 280, [1.9, 2.05], 0, q => { q.fill(circle(0, 0, 118), { c: '#070508', h: .3 }); for (let k = 0; k < 12; k++) q.at(0, 0, 1, k * Math.PI / 6, w => { w.fill('M-9 -34Q-26 -70 0 -110Q26 -70 9 -34Z', { c: k % 2 ? '#6a0c12' : '#2c0a44', i: .85, r: .1 }); w.stroke('M-9 -34Q-26 -70 0 -110Q26 -70 9 -34Z', 5, lead); w.fill(circle(27, -100, 8), { c: '#8a5208', i: .9 }); w.stroke(circle(27, -100, 8), 3, lead); }); q.stroke(circle(0, 0, 118), 9, { ...lead, c: '#8a6a34' }); q.fill(circle(0, 0, 34), { c: '#8c0f0a', i: 1 }); q.stroke(circle(0, 0, 34), 6, lead); q.at(0, -1, .24, 0, w => skull(w, { up: .1 })); });
        for (const s of [-1, 1]) P.at(CX + s * 395, y + 250, [1.2, 1.5], 0, q => { q.stroke(circle(0, 0, 62), 7, { ...lead, c: '#8a6a34' }); for (let k = 0; k < 4; k++) q.at(0, 0, 1, k * Math.PI / 2, w => { w.fill(circle(0, -30, 25), { c: r.pick(tint), i: .8, r: .1 }); w.stroke(circle(0, -30, 25), 5, lead); }); }); }
      for (const s of [-1, 1]) P.rect(CX + s * 2.5 * LANE - 8, 0, 16, AH, { c: '#8a6a34', m: 1, r: .3, h: .85 }); P.scratches(50, { a: .1 });
    },
  },
  tarot: {
    paint(P) {
      P.rect(0, 0, AW, AH, { c: '#0f0b10', r: .8 }); for (const [x, y, sx, sy] of [[0, 0, 1, 1], [AW, 0, -1, 1], [0, AH / 2, 1, 1], [AW, AH / 2, -1, 1]]) P.at(x, y, [sx, sy], 0, q => web(q, 420, 8, { a: .35 }));
      const G = { c: BRASS, m: 1, r: .3, h: .7 };
      const card = (y, title, num, art) => P.at(CX, y, 1, 0, q => {
        q.fill(new Path2D('M-372 -440h744v880h-744z'), { c: '#030203', a: .8, blur: 26 }); const c = new Path2D(); c.roundRect(-360, -430, 720, 860, 34); q.emboss(c, { c: '#251a17', r: .55 }, .12, 10); const b = new Path2D(); b.roundRect(-336, -406, 672, 812, 22); q.stroke(b, 7, { ...G, i: .3 }); const b2 = new Path2D(); b2.roundRect(-318, -388, 636, 776, 14); q.stroke(b2, 2.4, G);
        for (const [a, d] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) q.at(a * 290, d * 358, [a, d], 0, w => { w.stroke('M0 0Q-60 -4 -74 -48M0 0Q-4 -60 -48 -74M-10 -10Q-46 -46 -20 -60', 4, G); w.fill(circle(0, 0, 9), { ...G, i: .7 }); });
        P.text(num, CX, y - 340, 78, { ...G, i: .5 }, { stretch: 1.3 }); P.text(title, CX, y + 344, 84, { ...G, i: .5 }, { stretch: 1.4 }); q.at(0, -8, [1.85, 2.0], 0, art); });
      card(512, 'THE VILLAIN', 'XV', q => { for (let k = 0; k < 24; k++) { const a = k / 24 * 6.283; q.stroke(`M${Math.cos(a) * 100} ${Math.sin(a) * 100}L${Math.cos(a) * (k % 2 ? 116 : 136)} ${Math.sin(a) * (k % 2 ? 116 : 136)}`, 3.4, { ...G, i: .4 }); } q.fill(circle(0, 0, 96), { c: '#5b0f0a', i: .25 }); skull(q, { i: .15 }); for (const s of [-1, 1]) q.emboss(`M${s * 40} -78C${s * 70} -120 ${s * 104} -100 ${s * 96} -152C${s * 140} -110 ${s * 116} -66 ${s * 72} -46Z`, { c: '#7d6c50', r: .4 }, .34, 5); });
      card(1536, 'THE CUT', 'III', q => { q.fill('M0 -40C-56 -96 -118 -30 -64 34L0 100L64 34C118 -30 56 -96 0 -40Z', { c: '#7d130a', i: .6, r: .2, h: .74 }); for (const a of [-.6, 0, .6]) q.at(0, 4, 1.05, a + Math.PI, w => dagger(w)); });
      card(2560, 'THE WITNESS', 'IX', q => { q.at(0, -30, 1.05, 0, w => eye(w)); q.emboss('M-22 60L-30 132Q0 150 30 132L22 60Q0 74 -22 60Z', { c: BONE }, .2, 5); for (const s of [-1, 1]) q.at(s * 88, 100, .42, 0, w => rose(w)); });
      for (const y of [0, 1024, 2048]) P.at(CX, y, [1.1, .9], 0, q => { for (const s of [-1, 1]) q.at(s * 150, 0, [s, 1], 0, w => batwing(w, 1, { c: '#251416', edge: BRASS })); q.emboss('M0 -58L36 0L0 58L-36 0Z', { c: '#8d140a', r: .1, i: 1 }); q.stroke('M0 -58L36 0L0 58L-36 0Z', 5, G); });
      P.scratches(140, { a: .25 });
    },
  },
};

// New necks go at the end: the place in this list seeds the grain of every board before it.
Object.assign(BOARDS, PLAIN, CANADA, BRITAIN, EARNED);

const cache = new Map();
/** Paints a board once per run of the app (0.3-0.8 s): call while loading, never mid-song. */
export function boardTextures(id) {
  if (!BOARDS[id]) id = 'ebony'; let t = cache.get(id); if (t) return t;
  const P = new Painter(Object.keys(BOARDS).indexOf(id) * 97 + 13); BOARDS[id].paint(P); t = P.finish({ grit: id === 'cathedral' ? .05 : .10 }); cache.set(id, t); return t;
}
