// Gig posters for bands that never were. Two- and three-ink screen prints on cheap stock.
import { NAME } from '../../../core/brand.js';
import { F, TAU, sheet, type, arcType, halftone, rays, speckle, stain, ring, paperPath, at, rng } from './draw.js';
import { skull, eye, raven, axe, serpent, wolf, moth, amp, flames, fist } from './motifs.js';
const INK = '#0b0a0c', BONE = '#efe6d2', RED = '#ff3019', BRASS = '#c79a4b', DRIED = '#8e1a10', SLATE = '#3c4650', TEAL = '#2f6d6a', OCHRE = '#d8902a', PLUM = '#5a2347';
// Each draws in a 600 x 900 box
const ART = {
  hollow(g) { // THE HOLLOW KINGS OF HUM
    g.fillStyle = RED; g.fillRect(0, 0, 600, 900); rays(g, 300, 430, 22, 120, 900, DRIED); g.fillStyle = INK; g.beginPath(); g.arc(300, 430, 212, 0, TAU); g.fill(); at(g, 300, 470, 1.72, 0, c => skull(c, { bone: BONE, ink: INK, shade: DRIED, crown: BRASS, step: 4.2 }));
    type(g, 'HOLLOW KINGS', 300, 36, 540, { color: BONE, stroke: INK, lw: 14, maxH: 118 }); type(g, 'OF HUM', 300, 660, 300, { font: F.gothic, color: BONE, stroke: INK, lw: 12, maxH: 90 }); g.fillStyle = INK; g.fillRect(0, 772, 600, 128); type(g, 'WITH THE TOOTHACHE SAINTS', 300, 790, 540, { color: RED, maxH: 40 }); type(g, 'ONE NIGHT · NO REFUNDS · NO SURVIVORS', 300, 846, 540, { color: BONE, maxH: 28 });
  },
  static(g) { // MOTHER STATIC
    g.fillStyle = BONE; g.fillRect(0, 0, 600, 900); for (let i = 15; i > 0; i--) { g.fillStyle = i % 2 ? INK : BONE; g.beginPath(); g.arc(300, 400, i * 34, 0, TAU); g.fill(); } g.fillStyle = OCHRE; g.beginPath(); g.arc(300, 400, 176, 0, TAU); g.fill(); halftone(g, 124, 224, 352, 352, 11, (u, v) => .9 - Math.hypot(u - .5, v - .5) * 2.2, RED, .6); at(g, 300, 404, 1.62, 0, c => eye(c, { iris: RED }));
    g.fillStyle = INK; g.fillRect(0, 640, 600, 260); type(g, 'MOTHER', 300, 664, 520, { color: BONE, maxH: 92 }); type(g, 'STATIC', 300, 766, 520, { color: OCHRE, maxH: 78 }); type(g, 'THE LOUDEST SILENCE IN SHOW BUSINESS', 300, 858, 500, { color: BONE, maxH: 22 }); type(g, 'BOILER ROOM NO. 9', 300, 26, 420, { color: INK, stroke: BONE, lw: 16, maxH: 46 });
  },
  choir(g) { // GRAVEL CHOIR
    g.fillStyle = TEAL; g.fillRect(0, 0, 600, 900); halftone(g, 0, 0, 600, 620, 12, (u, v) => v * 1.1 - .1, INK, .3); g.fillStyle = BONE; g.beginPath(); g.arc(300, 280, 150, 0, TAU); g.fill(); g.fillStyle = INK;
    for (const [x, s, y] of [[130, .92, 380], [470, .92, 380], [300, 1.22, 330]]) at(g, x, y, s, 0, c => { c.fillStyle = INK; c.fill(new Path2D('M0 -150 C44 -142 62 -100 64 -56 C100 -30 118 60 128 330 L-128 330 C-118 60 -100 -30 -64 -56 C-62 -100 -44 -142 0 -150 Z')); c.fillStyle = '#1d3a3a'; c.fill(new Path2D('M0 -122 C28 -116 40 -88 40 -60 C38 -34 20 -20 0 -16 C-20 -20 -38 -34 -40 -60 C-40 -88 -28 -116 0 -122 Z')); c.fillStyle = RED; for (const k of [-1, 1]) { c.beginPath(); c.ellipse(k * 15, -66, 7, 4, k * .4, 0, TAU); c.fill(); } c.strokeStyle = TEAL; c.lineWidth = 3; for (let i = -3; i <= 3; i++) { c.beginPath(); c.moveTo(i * 9, 0); c.lineTo(i * 30, 330); c.stroke(); } });
    for (const x of [90, 230, 370, 510]) at(g, x, 640, .92, 0, c => amp(c, { cone: RED })); g.fillStyle = BONE; g.fillRect(0, 734, 600, 166); type(g, 'GRAVEL CHOIR', 300, 752, 550, { font: F.gothic, color: INK, maxH: 100 }); type(g, 'EVENSONG AT 110 DECIBELS', 300, 858, 520, { color: DRIED, maxH: 26 });
  },
  sunday(g) { // SERPENT SUNDAY
    g.fillStyle = '#e9d9b0'; g.fillRect(0, 0, 600, 900); g.fillStyle = PLUM; g.fillRect(28, 28, 544, 844); g.fillStyle = '#e9d9b0'; g.beginPath(); g.moveTo(80, 850); g.lineTo(80, 330); g.arc(300, 330, 220, Math.PI, 0); g.lineTo(520, 850); g.fill(); rays(g, 300, 330, 18, 40, 214, OCHRE, .1);
    at(g, 300, 500, 2.0, 0, c => { const s = serpent(c, { body: BRASS }); s.back(); axe(c, { body: RED, bone: BONE }); s.front(); }); type(g, 'SERPENT', 300, 46, 500, { color: BONE, stroke: PLUM, lw: 10, maxH: 88 }); type(g, 'SUNDAY', 300, 742, 380, { font: F.gothic, color: INK, stroke: '#e9d9b0', lw: 14, maxH: 92 });
  },
  wolves(g) { // NINE WOLVES, ONE BUS
    g.fillStyle = SLATE; g.fillRect(0, 0, 600, 900); halftone(g, 0, 0, 600, 900, 10, (u, v) => .15 + v * .8, INK, .9); g.fillStyle = BONE; g.beginPath(); g.arc(330, 330, 220, 0, TAU); g.fill(); halftone(g, 110, 110, 440, 440, 9, (u, v) => { const d = Math.hypot(u - .5, v - .5); return d > .495 ? 0 : (u - .3) * .55 + (Math.hypot(u - .36, v - .4) < .09 || Math.hypot(u - .66, v - .62) < .12 ? .35 : 0); }, OCHRE, .2); at(g, 280, 470, 2.05, 0, c => wolf(c, {}));
    g.fillStyle = INK; g.fillRect(0, 676, 600, 224); type(g, 'NINE WOLVES', 300, 692, 556, { color: BONE, maxH: 110 }); type(g, 'ONE BUS', 160, 818, 250, { font: F.stencil, color: RED, maxH: 58 }); type(g, 'FRI 13 · DOORS WHEN IT RAINS', 430, 832, 260, { color: BONE, maxH: 26 });
  },
  moths(g) { // LAMPBLACK
    g.fillStyle = INK; g.fillRect(0, 0, 600, 900); rays(g, 300, 400, 40, 60, 760, '#17141a'); at(g, 300, 410, 2.25, 0, c => moth(c, { wing: BONE, spot: RED })); g.strokeStyle = BRASS; g.lineWidth = 5; g.strokeRect(24, 24, 552, 852); g.lineWidth = 2; g.strokeRect(36, 36, 528, 828);
    type(g, 'LAMPBLACK', 300, 62, 480, { font: F.gothic, color: BONE, maxH: 130 }); type(g, 'THE MOTH TOUR', 300, 706, 420, { color: RED, maxH: 60 }); type(g, 'BRING NO LIGHT', 300, 786, 300, { color: BRASS, maxH: 34 }); type(g, '· 7 · 8 · 9 ·', 300, 828, 130, { color: BONE, maxH: 20 });
  },
  wanted(g) { // the house villain
    g.fillStyle = '#dcc391'; g.fillRect(0, 0, 600, 900); g.strokeStyle = INK; g.lineWidth = 9; g.strokeRect(26, 26, 548, 848); type(g, 'TONIGHT', 300, 52, 500, { color: INK, maxH: 150 }); type(g, 'AND EVERY NIGHT UNTIL ASKED TO STOP', 300, 212, 500, { color: DRIED, maxH: 38 }); g.fillStyle = '#bfa06a'; g.fillRect(80, 270, 440, 400); g.save(); g.beginPath(); g.rect(80, 270, 440, 400); g.clip(); at(g, 300, 486, 1.7, 0, c => skull(c, { bone: '#e9d9b0', ink: INK, shade: '#6b4b27', horns: true, step: 4 })); g.restore(); g.lineWidth = 5; g.strokeRect(80, 270, 440, 400);
    type(g, NAME, 300, 694, 500, { font: F.gothic, color: INK, maxH: 90 }); type(g, 'REWARD: ONE (1) ENCORE', 300, 806, 460, { color: INK, maxH: 40 });
  },
  fist(g) { // JACKS UP
    g.fillStyle = OCHRE; g.fillRect(0, 0, 600, 900); g.save(); g.beginPath(); g.rect(0, 0, 600, 700); g.clip(); rays(g, 300, 760, 30, 0, 1100, '#c2751b', .05); at(g, 300, 720, 1, 0, c => flames(c, 700, 330, rng(9), RED, 11)); at(g, 300, 720, 1, 0, c => flames(c, 700, 190, rng(12), DRIED, 14)); at(g, 300, 452, 2.05, 0, c => fist(c, {})); g.restore();
    g.fillStyle = INK; g.fillRect(0, 700, 600, 200); type(g, 'JACKS UP', 300, 716, 540, { color: BONE, maxH: 108 }); type(g, 'THE UNION OF UNWELCOME NOISE', 300, 844, 540, { color: OCHRE, maxH: 30 });
  },
};
export const POSTERS = Object.keys(ART);
/** Draw one poster into a box: print flaws, folds, stains, paste wrinkles, torn edges. age 0..1 */
export function poster(g, name, x, y, w, h, { seed = 1, age = .5, torn = [0, 0, 0, 0], folds = true } = {}) {
  const r = rng(seed * 977 + name.length), c = sheet(600, 900); ART[name](c);
  // ink that missed, and a little dirt picked up by the squeegee
  c.globalCompositeOperation = 'source-over'; speckle(c, 0, 0, 600, 900, 900 * (.4 + age), '#e4d8bf', r, .4, 2.6); speckle(c, 0, 0, 600, 900, 400, '#141216', r, .3, 1.8);
  c.globalCompositeOperation = 'multiply'; stain(c, 0, 0, 600, 900, r, '#7a5a34', .10 + age * .28); c.globalCompositeOperation = 'screen'; stain(c, 0, 0, 600, 900, r, '#6e675c', age * .18); c.globalCompositeOperation = 'source-over';
  if (folds) for (const [a, b, d, e] of [[0, 450, 600, 450], [300, 0, 300, 900]]) { c.strokeStyle = '#e8dcc3'; c.globalAlpha = .5 * age + .15; c.lineWidth = 2.2; c.beginPath(); c.moveTo(a, b); c.lineTo(d, e); c.stroke(); c.strokeStyle = '#000'; c.globalAlpha = .20; c.lineWidth = 5; c.beginPath(); c.moveTo(a + 4, b + 4); c.lineTo(d + 4, e + 4); c.stroke(); } c.globalAlpha = 1;
  if (age > .45) { ring(c, 120 + r() * 360, 200 + r() * 500, 60, r, '#4a2f16'); c.globalAlpha = .35 * age; for (let i = 0; i < 12; i++) { const a = r() * 600, b = r() * 900; c.strokeStyle = i % 2 ? '#fff' : '#000'; c.lineWidth = 1 + r() * 3; c.beginPath(); c.moveTo(a, b); c.quadraticCurveTo(a + r.range(-60, 60), b + r.range(-80, 80), a + r.range(-90, 90), b + r.range(-160, 160)); c.stroke(); } c.globalAlpha = 1; }
  g.save(); g.fillStyle = '#d9ccb1'; paperPath(g, x + w * .012, y + h * .008, w * .976, h * .984, r, w * .004, torn.map(t => t * w)); g.fill(); g.clip(); const k = age * .012 + .004; paperPath(g, x + w * (.012 + k), y + h * (.008 + k), w * (.976 - 2 * k), h * (.984 - 2 * k), rng(seed + 5), w * .010, torn.map(t => t * w * 1.08)); g.clip(); g.imageSmoothingQuality = 'high'; g.drawImage(c.canvas, x, y, w, h); g.restore();
}
