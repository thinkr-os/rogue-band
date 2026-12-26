/**
 * Hand-drawn one-colour emblems for powers, sabotages and lane symbols. Pure Canvas2D, so the UI may reuse them:
 *   drawIcon(ctx, 'timeheist', size)   draws in the current fillStyle/strokeStyle inside 0..size. Unknown ids get the villain mask.
 */
export const ICONS = ['generic', 'timeheist', 'chainlightning', 'bloodsucker', 'shadowclone', 'ironstreak', 'magnet', 'overload', 'doubleornothing', 'laneswap', 'blackout', 'brokenstring', 'whammybomb', 'ampfire', 'difficultyup', 'pickpocket', 'earthquake',
  'sym0', 'sym1', 'sym2', 'sym3', 'sym4', 'skull', 'star', 'moshpit', 'headsman', 'venomdrip', 'bribedjudge', 'stagefright', 'rustystrings', 'venomleak', 'tinnitus'];
/** 'Time Heist', 'time-heist', 'timeHeist' -> 'timeheist' */
export const powerKey = (id) => String(id?.id ?? id ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
const ALIAS = { doublenothing: 'doubleornothing', swap: 'laneswap', laneflip: 'laneswap', smoke: 'blackout', string: 'brokenstring', snappedstring: 'brokenstring', bomb: 'whammybomb', fire: 'ampfire', ampexplode: 'ampfire', quake: 'earthquake', clone: 'shadowclone', lightning: 'chainlightning', shield: 'ironstreak', steal: 'pickpocket', slowmo: 'timeheist', drain: 'bloodsucker', diffup: 'difficultyup', pileon: 'difficultyup' };
export const powerVisual = (id) => { const k = powerKey(id); if (ICONS.includes(k)) return k; if (ALIAS[k]) return ALIAS[k]; for (const a in ALIAS) if (k.includes(a)) return ALIAS[a]; return 'generic'; };
export const iconIndex = (id) => Math.max(0, ICONS.indexOf(ICONS.includes(id) ? id : powerVisual(id)));

const D = {
  generic(c) { // domino mask with horns
    c.beginPath(); c.moveTo(12, 38); c.quadraticCurveTo(14, 20, 6, 8); c.quadraticCurveTo(26, 14, 34, 30); c.quadraticCurveTo(50, 24, 66, 30); c.quadraticCurveTo(74, 14, 94, 8); c.quadraticCurveTo(86, 20, 88, 38);
    c.quadraticCurveTo(94, 58, 78, 72); c.quadraticCurveTo(66, 80, 57, 66); c.quadraticCurveTo(50, 58, 43, 66); c.quadraticCurveTo(34, 80, 22, 72); c.quadraticCurveTo(6, 58, 12, 38); c.closePath();
    c.moveTo(22, 46); c.quadraticCurveTo(24, 62, 42, 56); c.quadraticCurveTo(38, 44, 22, 46); c.closePath(); c.moveTo(78, 46); c.quadraticCurveTo(62, 44, 58, 56); c.quadraticCurveTo(76, 62, 78, 46); c.closePath(); c.fill('evenodd');
    c.beginPath(); c.moveTo(38, 82); c.lineTo(50, 95); c.lineTo(62, 82); c.quadraticCurveTo(50, 87, 38, 82); c.fill();
  },
  timeheist(c) { // hourglass
    c.fillRect(20, 6, 60, 11); c.fillRect(20, 83, 60, 11); c.beginPath(); c.moveTo(27, 20); c.lineTo(73, 20); c.quadraticCurveTo(72, 40, 55, 50); c.quadraticCurveTo(72, 60, 73, 80); c.lineTo(27, 80); c.quadraticCurveTo(28, 60, 45, 50); c.quadraticCurveTo(28, 40, 27, 20); c.closePath();
    c.moveTo(35, 27); c.lineTo(65, 27); c.lineTo(63, 33); c.lineTo(37, 33); c.closePath(); c.moveTo(50, 56); c.lineTo(64, 71); c.lineTo(36, 71); c.closePath(); c.fill('evenodd');
  },
  chainlightning(c) { c.beginPath(); c.moveTo(60, 3); c.lineTo(20, 54); c.lineTo(45, 56); c.lineTo(33, 97); c.lineTo(80, 40); c.lineTo(54, 39); c.closePath(); c.fill(); },
  bloodsucker(c) { // fangs and a drop
    c.beginPath(); c.moveTo(6, 16); c.quadraticCurveTo(50, 2, 94, 16); c.lineTo(90, 32); c.lineTo(80, 34); c.lineTo(72, 66); c.lineTo(60, 35); c.lineTo(40, 35); c.lineTo(28, 66); c.lineTo(20, 34); c.lineTo(10, 32); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(50, 52); c.bezierCurveTo(70, 76, 66, 96, 50, 96); c.bezierCurveTo(34, 96, 30, 76, 50, 52); c.fill();
  },
  shadowclone(c) { // two hoods
    const hood = (x, y, s) => { c.save(); c.translate(x, y); c.scale(s, s); c.beginPath(); c.moveTo(0, -46); c.bezierCurveTo(20, -40, 25, -18, 23, 2); c.bezierCurveTo(36, 10, 42, 24, 43, 44); c.lineTo(-43, 44); c.bezierCurveTo(-42, 24, -36, 10, -23, 2); c.bezierCurveTo(-25, -18, -20, -40, 0, -46); c.moveTo(0, -30); c.bezierCurveTo(-15, -24, -16, -6, 0, 8); c.bezierCurveTo(16, -6, 15, -24, 0, -30); c.fill('evenodd'); c.beginPath(); c.moveTo(-11, -16); c.lineTo(-2, -11); c.lineTo(-10, -9); c.closePath(); c.moveTo(11, -16); c.lineTo(2, -11); c.lineTo(10, -9); c.closePath(); c.fill(); c.restore(); };
    c.save(); c.globalAlpha *= .45; hood(69, 48, .82); c.restore(); hood(39, 52, .98);
  },
  ironstreak(c) { c.beginPath(); c.moveTo(50, 4); c.quadraticCurveTo(70, 16, 90, 15); c.bezierCurveTo(92, 56, 78, 82, 50, 97); c.bezierCurveTo(22, 82, 8, 56, 10, 15); c.quadraticCurveTo(30, 16, 50, 4); c.moveTo(50, 17); c.quadraticCurveTo(36, 25, 21, 26); c.bezierCurveTo(22, 54, 32, 73, 50, 84); c.closePath(); c.fill('evenodd'); },
  magnet(c) { c.save(); c.translate(50, 52); c.rotate(.0); c.beginPath(); c.moveTo(-40, -40); c.lineTo(-40, 4); c.arc(0, 4, 40, Math.PI, 0, true); c.lineTo(40, -40); c.lineTo(16, -40); c.lineTo(16, 4); c.arc(0, 4, 16, 0, Math.PI); c.lineTo(-16, -40); c.closePath(); c.moveTo(-44, -26); c.lineTo(-12, -26); c.lineTo(-12, -21); c.lineTo(-44, -21); c.closePath(); c.moveTo(12, -26); c.lineTo(44, -26); c.lineTo(44, -21); c.lineTo(12, -21); c.closePath(); c.fill('evenodd'); c.restore(); },
  overload(c) { c.beginPath(); for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2 - Math.PI / 2, r = i % 2 ? 24 : (i % 4 ? 38 : 49); c.lineTo(50 + Math.cos(a) * r, 50 + Math.sin(a) * r); } c.closePath(); c.moveTo(62, 50); c.arc(50, 50, 12, 0, 7); c.fill('evenodd'); },
  doubleornothing(c) { // die showing two
    c.save(); c.translate(50, 50); c.rotate(-.22); c.beginPath(); c.roundRect(-38, -38, 76, 76, 14); c.moveTo(-9, -18); c.arc(-18, -18, 9.5, 0, 7); c.moveTo(27, 18); c.arc(18, 18, 9.5, 0, 7); c.fill('evenodd'); c.restore();
  },
  laneswap(c) { c.lineWidth = 12; c.lineJoin = 'miter'; for (const s of [-1, 1]) { c.save(); c.translate(50, 50); c.scale(s, 1); c.beginPath(); c.moveTo(-28, 44); c.lineTo(-28, 22); c.bezierCurveTo(-28, 0, 28, 6, 28, -18); c.stroke(); c.beginPath(); c.moveTo(28, -48); c.lineTo(10, -18); c.lineTo(46, -18); c.closePath(); c.fill(); c.restore(); } },
  blackout(c) { // closed eye
    c.lineWidth = 9; c.lineCap = 'round'; c.beginPath(); c.moveTo(6, 40); c.quadraticCurveTo(50, 84, 94, 40); c.stroke(); for (const [x, y, dx, dy] of [[14, 52, -9, 14], [32, 62, -5, 17], [50, 66, 0, 18], [68, 62, 5, 17], [86, 52, 9, 14]]) { c.beginPath(); c.moveTo(x, y); c.lineTo(x + dx, y + dy); c.stroke(); } c.beginPath(); c.moveTo(20, 16); c.lineTo(80, 30); c.moveTo(80, 16); c.lineTo(20, 30); c.lineWidth = 6; c.stroke();
  },
  brokenstring(c) { c.lineWidth = 6; c.lineCap = 'round'; c.beginPath(); c.moveTo(50, 98); c.lineTo(50, 62); c.bezierCurveTo(50, 44, 22, 52, 26, 38); c.bezierCurveTo(30, 26, 44, 36, 34, 44); c.stroke(); c.beginPath(); c.moveTo(50, 2); c.lineTo(50, 24); c.bezierCurveTo(50, 40, 78, 30, 76, 46); c.bezierCurveTo(74, 58, 60, 52, 66, 42); c.stroke(); c.globalAlpha *= .55; for (const x of [16, 84]) { c.beginPath(); c.moveTo(x, 2); c.lineTo(x, 98); c.stroke(); } },
  whammybomb(c) { c.beginPath(); c.arc(44, 60, 33, 0, 7); c.fill(); c.save(); c.translate(68, 36); c.rotate(.75); c.fillRect(-11, -11, 22, 16); c.restore(); c.lineWidth = 6; c.lineCap = 'round'; c.beginPath(); c.moveTo(72, 30); c.quadraticCurveTo(78, 14, 86, 18); c.stroke(); for (let i = 0; i < 6; i++) { const a = i * 1.05; c.beginPath(); c.moveTo(88 + Math.cos(a) * 4, 14 + Math.sin(a) * 4); c.lineTo(88 + Math.cos(a) * 11, 14 + Math.sin(a) * 11); c.lineWidth = 4; c.stroke(); } },
  ampfire(c) { c.beginPath(); c.moveTo(52, 2); c.bezierCurveTo(56, 26, 86, 38, 84, 66); c.bezierCurveTo(82, 88, 66, 98, 50, 98); c.bezierCurveTo(32, 98, 16, 86, 16, 64); c.bezierCurveTo(16, 48, 28, 42, 30, 26); c.bezierCurveTo(38, 32, 42, 38, 42, 46); c.bezierCurveTo(52, 34, 54, 18, 52, 2); c.moveTo(50, 90); c.bezierCurveTo(62, 90, 68, 80, 64, 70); c.bezierCurveTo(60, 62, 54, 60, 54, 50); c.bezierCurveTo(44, 58, 34, 66, 35, 76); c.bezierCurveTo(36, 85, 42, 90, 50, 90); c.fill('evenodd'); },
  difficultyup(c) { for (const y of [0, 28, 56]) { c.beginPath(); c.moveTo(50, y + 4); c.lineTo(90, y + 32); c.lineTo(90, y + 46); c.lineTo(50, y + 20); c.lineTo(10, y + 46); c.lineTo(10, y + 32); c.closePath(); c.fill(); } },
  pickpocket(c) { // reaching claw over a coin
    c.beginPath(); c.arc(50, 76, 20, 0, 7); c.moveTo(56, 66); c.lineTo(44, 66); c.lineTo(44, 86); c.lineTo(56, 86); c.closePath(); c.fill('evenodd'); c.lineWidth = 11; c.lineCap = 'round'; c.lineJoin = 'round';
    for (const [x, k, t] of [[20, 8, 58], [40, 30, 46], [60, 70, 46], [80, 92, 58]]) { c.beginPath(); c.moveTo(50 + (x - 50) * .8, 6); c.lineTo(k, 30); c.lineTo(k + (50 - k) * .22, t); c.stroke(); } c.fillRect(24, 0, 52, 14);
  },
  earthquake(c) { c.lineWidth = 11; c.lineJoin = 'miter'; c.beginPath(); c.moveTo(56, 0); c.lineTo(40, 24); c.lineTo(62, 42); c.lineTo(38, 66); c.lineTo(54, 100); c.stroke(); c.lineWidth = 6; for (const [a, b, d, e, f, g] of [[40, 24, 20, 30, 6, 20], [62, 42, 80, 40, 96, 54], [38, 66, 22, 66, 8, 80], [48, 84, 66, 80, 86, 92]]) { c.beginPath(); c.moveTo(a, b); c.lineTo(d, e); c.lineTo(f, g); c.stroke(); } },
  moshpit(c) { // raised horns
    c.beginPath(); c.moveTo(20, 6); c.quadraticCurveTo(28, 2, 32, 10); c.lineTo(37, 46); c.lineTo(63, 46); c.lineTo(68, 10); c.quadraticCurveTo(72, 2, 80, 6); c.quadraticCurveTo(84, 10, 83, 18); c.lineTo(80, 70); c.quadraticCurveTo(76, 96, 50, 97); c.quadraticCurveTo(22, 96, 20, 70); c.lineTo(17, 18); c.quadraticCurveTo(16, 10, 20, 6); c.closePath();
    c.moveTo(26, 58); c.lineTo(58, 58); c.quadraticCurveTo(68, 62, 60, 70); c.lineTo(34, 72); c.lineTo(34, 78); c.lineTo(62, 77); c.quadraticCurveTo(76, 66, 64, 52); c.lineTo(26, 52); c.closePath(); c.fill('evenodd');
  },
  headsman(c) { c.save(); c.translate(50, 50); c.rotate(.6); c.fillRect(-5, -44, 10, 92); c.beginPath(); c.moveTo(6, -38); c.quadraticCurveTo(26, -34, 44, -50); c.quadraticCurveTo(56, -18, 42, 14); c.quadraticCurveTo(26, -4, 6, -6); c.closePath(); c.fill(); c.beginPath(); c.moveTo(-6, -34); c.lineTo(-26, -22); c.lineTo(-6, -12); c.closePath(); c.fill(); c.restore(); },
  venomdrip(c) { c.beginPath(); c.moveTo(50, 3); c.bezierCurveTo(74, 38, 86, 54, 82, 72); c.bezierCurveTo(78, 90, 64, 98, 50, 98); c.bezierCurveTo(36, 98, 22, 90, 18, 72); c.bezierCurveTo(14, 54, 26, 38, 50, 3); c.moveTo(38, 62); c.lineTo(48, 70); c.lineTo(36, 74); c.closePath(); c.moveTo(62, 62); c.lineTo(52, 70); c.lineTo(64, 74); c.closePath(); c.moveTo(38, 84); c.lineTo(62, 84); c.lineTo(50, 90); c.closePath(); c.fill('evenodd'); },
  bribedjudge(c) { c.beginPath(); c.rect(5, 24, 90, 60); c.moveTo(12, 31); c.lineTo(50, 60); c.lineTo(88, 31); c.lineTo(80, 31); c.lineTo(50, 53); c.lineTo(20, 31); c.closePath(); c.fill('evenodd'); c.beginPath(); c.rect(22, 6, 56, 14); c.fill(); },
  stagefright(c) { c.beginPath(); c.arc(50, 50, 46, 0, 7); c.moveTo(84, 50); c.arc(50, 50, 34, 0, 7); c.fill('evenodd'); c.beginPath(); c.arc(50, 50, 13, 0, 7); c.fill(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4 + .39; c.lineWidth = 4; c.beginPath(); c.moveTo(50 + Math.cos(a) * 20, 50 + Math.sin(a) * 20); c.lineTo(50 + Math.cos(a) * 31, 50 + Math.sin(a) * 31); c.stroke(); } },
  rustystrings(c) { for (const x of [18, 39, 61, 82]) { c.beginPath(); c.moveTo(x - 4, 2); for (let y = 2; y <= 98; y += 8) c.lineTo(x - 4 - ((y * 7 + x) % 5), y); for (let y = 98; y >= 2; y -= 8) c.lineTo(x + 4 + ((y * 5 + x * 3) % 6), y); c.closePath(); c.fill(); } c.save(); c.globalCompositeOperation = 'destination-out'; for (const [x, y, r] of [[18, 30, 6], [40, 66, 7], [61, 22, 6], [82, 58, 7], [20, 78, 5], [60, 84, 5]]) { c.beginPath(); c.arc(x + 4, y, r, 0, 7); c.fill(); } c.restore(); },
  venomleak(c) { c.beginPath(); c.moveTo(6, 8); c.lineTo(94, 8); c.lineTo(94, 34); c.lineTo(62, 34); c.lineTo(56, 26); c.lineTo(50, 36); c.lineTo(43, 27); c.lineTo(38, 34); c.lineTo(6, 34); c.closePath(); c.fill(); for (const [x, y, s] of [[50, 44, 1], [32, 66, .55], [67, 60, .65]]) { c.save(); c.translate(x, y); c.scale(s, s); c.beginPath(); c.moveTo(0, 0); c.bezierCurveTo(18, 26, 18, 48, 0, 48); c.bezierCurveTo(-18, 48, -18, 26, 0, 0); c.fill(); c.restore(); } },
  tinnitus(c) { c.lineWidth = 9; c.lineCap = 'round'; c.beginPath(); c.moveTo(22, 44); c.bezierCurveTo(20, 6, 70, 4, 68, 40); c.bezierCurveTo(68, 58, 54, 58, 52, 74); c.bezierCurveTo(50, 98, 24, 96, 24, 76); c.stroke(); c.beginPath(); c.moveTo(35, 46); c.bezierCurveTo(34, 24, 56, 24, 54, 42); c.bezierCurveTo(53, 52, 44, 50, 42, 60); c.lineWidth = 6; c.stroke(); for (const [r, w] of [[14, 6], [26, 6]]) { c.beginPath(); c.lineWidth = w; c.arc(70, 42, r + 6, -.7, .7); c.stroke(); } },
  // lane symbols: triangle, cross, circle, square, diamond ring
  sym0(c) { c.beginPath(); c.moveTo(50, 8); c.lineTo(94, 88); c.lineTo(6, 88); c.closePath(); c.fill(); },
  sym1(c) { c.lineWidth = 24; c.beginPath(); c.moveTo(16, 16); c.lineTo(84, 84); c.moveTo(84, 16); c.lineTo(16, 84); c.stroke(); },
  sym2(c) { c.beginPath(); c.arc(50, 50, 42, 0, 7); c.moveTo(68, 50); c.arc(50, 50, 18, 0, 7); c.fill('evenodd'); },
  sym3(c) { c.fillRect(13, 13, 74, 74); },
  sym4(c) { c.fillRect(6, 14, 88, 22); c.fillRect(6, 64, 88, 22); },
  skull(c) { c.beginPath(); c.moveTo(50, 4); c.bezierCurveTo(82, 4, 92, 28, 88, 48); c.bezierCurveTo(86, 60, 76, 62, 74, 72); c.lineTo(72, 90); c.lineTo(28, 90); c.lineTo(26, 72); c.bezierCurveTo(24, 62, 14, 60, 12, 48); c.bezierCurveTo(8, 28, 18, 4, 50, 4); c.moveTo(44, 48); c.arc(33, 46, 11, 0, 7); c.moveTo(78, 46); c.arc(67, 46, 11, 0, 7); c.moveTo(50, 56); c.lineTo(43, 68); c.lineTo(57, 68); c.closePath(); for (const x of [38, 48, 58]) { c.moveTo(x, 76); c.lineTo(x + 4, 76); c.lineTo(x + 4, 90); c.lineTo(x, 90); c.closePath(); } c.fill('evenodd'); },
  star(c) { c.beginPath(); for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2 - Math.PI / 2, r = i % 2 ? 20 : 48; c.lineTo(50 + Math.cos(a) * r, 53 + Math.sin(a) * r); } c.closePath(); c.fill(); },
};
export function drawIcon(ctx, id, size) { ctx.save(); ctx.scale(size / 100, size / 100); (D[id] || D[powerVisual(id)])(ctx); ctx.restore(); }
