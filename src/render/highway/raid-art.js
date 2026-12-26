import { hasIcon, iconFor, iconMarkup } from '../../ui/art/icons.js';
import { allFoes } from '../../dungeon/raid/index.js';
import { DEALS } from '../../dungeon/raid/deals.js';
import { PARTS, RELICS, RUNES } from '../../dungeon/armoury/index.js';
import { POWERS } from '../../game/powers.js';
import { canvas, canvasTexture } from './textures.js';

/**
 * One atlas for everything the raid puts on the neck. Upper half: 16 x 8 icons, the same drawings the menus use. Lower half: 8 x 4 larger shapes made for the
 * neck, because a threat has to be known by its outline from across a room. r = fill, g = fill plus a dark outline, b = light on the fill.
 */
export const ATLAS = 2048, ICON_CELLS = 128;
/** What a foe is about to do, as one picture. Keys are the `kind` of its intent. */
export const INTENT = { claws: 'claw', heavy: 'hammer', lane: 'lane', hold: 'longnote', roll: 'drum', lock: 'lock', shield: 'iron_streak', call: 'megaphone', steal: 'bag', dark: 'blackout', quake: 'earthquake', fright: 'eye', leak: 'leak', bomb: 'dynamite', patch: 'heart', review: 'quill', echo: 'rings', copy: 'twins', rewire: 'lane_swap', denser: 'denser', rust: 'rust', snap: 'broken_string', order: 'clipboard', spot: 'spot', flash: 'camera' };
export const ROOM = { corridor: 'door', ambush: 'swords', vault: 'vault', trap: 'trap', breather: 'cup', shrine: 'candle', showdown: 'crown', getaway: 'van', unknown: 'question' };
export const REWARD = { swag: 'coin', cover: 'moustache', cool: 'phone', power: 'chain_lightning', part: 'guitar', relic: 'relic', wares: 'bag', deal: 'contract', double: 'double_or_nothing' };
export const RUNE_RGB = { ember: '#ff5a1f', volt: '#7fd4ff', frost: '#a8e6ff', rot: '#a8bc3a', blood: '#ff3040', gold: '#e8b93a', echo: '#b48cff', void: '#9a78d8' };

const TAU = Math.PI * 2;
/** Every shape on a 256 grid. fill(g) paints with the current fill or stroke style, so the same path makes the outline and the body. */
const SHAPES = {
  // one talon, base bottom left, hooking over to the right
  talon(g) { g.beginPath(); g.moveTo(36, 246); g.bezierCurveTo(-14, 150, 22, 30, 116, 12); g.bezierCurveTo(196, 2, 240, 60, 246, 158); g.bezierCurveTo(214, 104, 184, 84, 156, 96); g.bezierCurveTo(116, 116, 116, 190, 146, 246); g.closePath(); g.fill(); g.stroke(); },
  // one huge claw over the whole note
  scythe(g) { g.beginPath(); g.moveTo(20, 250); g.bezierCurveTo(2, 120, 60, 18, 152, 12); g.bezierCurveTo(214, 10, 246, 62, 236, 176); g.bezierCurveTo(214, 112, 184, 92, 152, 100); g.bezierCurveTo(108, 112, 92, 178, 104, 250); g.closePath(); g.fill(); g.stroke(); },
  // three stakes with wire across them
  fence(g) { for (const [x, top] of [[44, 60], [128, 14], [212, 60]]) { g.beginPath(); g.moveTo(x - 26, 246); g.lineTo(x - 22, top + 56); g.lineTo(x, top); g.lineTo(x + 22, top + 56); g.lineTo(x + 26, 246); g.closePath(); g.fill(); g.stroke(); } g.fillRect(8, 140, 240, 26); g.strokeRect(8, 140, 240, 26); },
  // a hand with spread fingers, reaching up
  hand(g) { const finger = (x0, y0, x1, y1, w) => { const a = Math.atan2(y1 - y0, x1 - x0), s = Math.sin(a) * w, c = Math.cos(a) * w; g.beginPath(); g.moveTo(x0 + s, y0 - c); g.lineTo(x1 + s * .8, y1 - c * .8); g.arc(x1, y1, w * .8, a - Math.PI / 2, a + Math.PI / 2); g.lineTo(x0 - s, y0 + c); g.closePath(); g.fill(); g.stroke(); }; finger(84, 160, 34, 84, 17); finger(104, 140, 88, 36, 18); finger(134, 138, 142, 24, 18); finger(162, 146, 196, 44, 17); finger(172, 190, 232, 138, 18); g.beginPath(); g.moveTo(70, 150); g.lineTo(186, 144); g.quadraticCurveTo(204, 200, 176, 250); g.lineTo(84, 250); g.quadraticCurveTo(58, 200, 70, 150); g.closePath(); g.fill(); g.stroke(); },
  // two fangs hanging from a jaw
  fangs(g) { g.beginPath(); g.moveTo(10, 24); g.quadraticCurveTo(128, 0, 246, 24); g.lineTo(236, 84); g.lineTo(208, 96); g.lineTo(186, 244); g.lineTo(150, 96); g.lineTo(106, 96); g.lineTo(70, 244); g.lineTo(48, 96); g.lineTo(20, 84); g.closePath(); g.fill(); g.stroke(); },
  // a bear trap seen from the front: two toothed jaws, open in the middle so that the next notes show through
  jaws(g) { for (const s of [1, -1]) { const x = (v) => s > 0 ? v : 256 - v; g.beginPath(); g.moveTo(x(116), 250); g.bezierCurveTo(x(30), 250, x(-4), 190, x(6), 104); g.bezierCurveTo(x(10), 58, x(30), 24, x(64), 8); g.lineTo(x(54), 50); g.lineTo(x(106), 70); g.lineTo(x(48), 94); g.lineTo(x(104), 122); g.lineTo(x(52), 144); g.lineTo(x(110), 176); g.lineTo(x(72), 194); g.closePath(); g.fill(); g.stroke(); } },
  // an old key, upright
  key(g) { g.beginPath(); g.arc(128, 70, 56, 0, TAU); g.arc(128, 70, 26, 0, TAU, true); g.fill('evenodd'); g.stroke(); g.beginPath(); g.moveTo(110, 122); g.lineTo(146, 122); g.lineTo(146, 164); g.lineTo(204, 164); g.lineTo(204, 190); g.lineTo(178, 190); g.lineTo(178, 210); g.lineTo(204, 210); g.lineTo(204, 240); g.lineTo(110, 240); g.closePath(); g.fill(); g.stroke(); },
  // square bracket, open to the right
  bracket(g) { g.beginPath(); g.moveTo(232, 14); g.lineTo(60, 14); g.lineTo(60, 242); g.lineTo(232, 242); g.lineTo(232, 196); g.lineTo(120, 196); g.lineTo(120, 60); g.lineTo(232, 60); g.closePath(); g.fill(); g.stroke(); },
  // padlock for vault notes: a shackle around the note, the body behind it
  shackle(g) { g.beginPath(); g.moveTo(16, 246); g.lineTo(16, 128); g.bezierCurveTo(16, -26, 240, -26, 240, 128); g.lineTo(240, 246); g.lineTo(190, 246); g.lineTo(190, 130); g.bezierCurveTo(190, 42, 66, 42, 66, 130); g.lineTo(66, 246); g.closePath(); g.fill(); g.stroke(); },
  // padlock, solid
  padlock(g) { g.beginPath(); g.moveTo(64, 120); g.lineTo(64, 84); g.bezierCurveTo(64, -8, 192, -8, 192, 84); g.lineTo(192, 120); g.lineTo(226, 120); g.lineTo(226, 246); g.lineTo(30, 246); g.lineTo(30, 120); g.closePath(); g.moveTo(100, 120); g.lineTo(156, 120); g.lineTo(156, 86); g.bezierCurveTo(156, 36, 100, 36, 100, 86); g.closePath(); g.fill('evenodd'); g.stroke(); },
  // signs of the three kinds of choice
  arch(g) { g.beginPath(); g.moveTo(14, 246); g.lineTo(14, 112); g.bezierCurveTo(14, -24, 242, -24, 242, 112); g.lineTo(242, 246); g.closePath(); g.fill(); g.stroke(); },
  tag(g) { g.beginPath(); g.moveTo(128, 8); g.lineTo(236, 78); g.lineTo(236, 246); g.lineTo(20, 246); g.lineTo(20, 78); g.closePath(); g.moveTo(146, 48); g.arc(128, 48, 18, 0, TAU, true); g.fill('evenodd'); g.stroke(); },
  scroll(g) { g.beginPath(); g.moveTo(40, 40); g.bezierCurveTo(2, 40, 2, 8, 40, 8); g.lineTo(216, 8); g.bezierCurveTo(254, 8, 254, 40, 216, 40); g.lineTo(222, 210); g.bezierCurveTo(256, 212, 254, 248, 216, 248); g.lineTo(40, 248); g.bezierCurveTo(2, 248, 2, 212, 34, 210); g.closePath(); g.fill(); g.stroke(); },
  disc(g) { g.beginPath(); g.arc(128, 128, 114, 0, TAU); g.fill(); g.stroke(); },
  // curved hook that ends a clawed hold
  hook(g) { g.beginPath(); g.moveTo(100, 250); g.lineTo(100, 110); g.bezierCurveTo(98, 20, 236, 12, 240, 120); g.lineTo(206, 96); g.lineTo(188, 132); g.bezierCurveTo(180, 84, 150, 92, 152, 122); g.lineTo(152, 250); g.closePath(); g.fill(); g.stroke(); },
  // a note that is only shown: the rim of one, broken into dashes
  ghost(g) { const w = g.lineWidth; for (const [a, b] of [[20, 118], [138, 236]]) for (const y of [34, 222]) { g.beginPath(); g.rect(a, y - 15, b - a, 30); g.fill(); g.stroke(); } for (const x of [22, 234]) { g.beginPath(); g.rect(x - 14, 70, 28, 116); g.fill(); g.stroke(); } g.lineWidth = w; },
  halo(g) { g.beginPath(); g.arc(128, 128, 118, 0, TAU); g.arc(128, 128, 96, 0, TAU, true); g.fill('evenodd'); },
  plank(g) { g.save(); g.translate(128, 128); for (const a of [-.5, .5]) { g.save(); g.rotate(a); g.beginPath(); g.rect(-122, -26, 244, 52); g.fill(); g.stroke(); g.restore(); } g.restore(); },
};
const SHAPE_NAMES = Object.keys(SHAPES);
const index = new Map();
/** Atlas cell of a shape. */
export const shapeCell = (name) => ICON_CELLS + SHAPE_NAMES.indexOf(name);
/** Atlas cell of an icon by any id the dungeon uses, -1 for none. Names are looked up once and remembered. */
export function iconCell(name) { if (!name) return -1; let i = index.get(name); if (i === undefined) index.set(name, i = index.get(iconFor(name)) ?? index.get('question') ?? 0); return i; }

/** The icons the raid can ask for, first come first served: the fixed vocabulary, then foes, then loot. */
function wanted() {
  const out = new Set(), add = (n) => { if (n) { const k = hasIcon(n) ? n : iconFor(n, null); if (k && hasIcon(k)) out.add(k); } };
  for (const n of ['question', 'skull', 'lock', 'star', 'claw', 'bag', 'contract', 'relic', 'coin', 'guitar', 'strum']) add(n);
  for (const m of [INTENT, ROOM, REWARD]) for (const k in m) add(m[k]);
  for (const f of allFoes()) add(f.icon); for (const l of [RUNES, DEALS, PARTS, RELICS, Object.values(POWERS)]) for (const x of l) add(x.icon);
  return [...out];
}
const picture = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('raid icons')); i.src = src; });

/** Built once, while the highway is built. */
export async function raidAtlas() {
  const names = wanted(), cell = ATLAS / 16, big = ATLAS / 8, [c, g] = canvas(ATLAS, ATLAS, false), [m, q] = canvas(ATLAS, ATLAS / 2, false); if (names.length > ICON_CELLS) console.warn(`raid icons: ${names.length - ICON_CELLS} do not fit`); names.length = Math.min(names.length, ICON_CELLS);
  const pad = 13, inner = names.map((n, i) => { index.set(n, i); return iconMarkup(n).replace(/<svg[^>]*>/, `<svg x="${i % 16 * cell + pad}" y="${(i >> 4) * cell + pad}" width="${cell - pad * 2}" height="${cell - pad * 2}" viewBox="0 0 48 48">`); }).join('');
  const sheet = await picture('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${ATLAS}" height="${ATLAS / 2}" color="#fff">${inner}</svg>`));
  const tinted = (hex) => { q.globalCompositeOperation = 'source-over'; q.clearRect(0, 0, m.width, m.height); q.drawImage(sheet, 0, 0); q.globalCompositeOperation = 'source-in'; q.fillStyle = hex; q.fillRect(0, 0, m.width, m.height); };
  g.fillStyle = '#000'; g.fillRect(0, 0, ATLAS, ATLAS); g.globalCompositeOperation = 'lighten';
  tinted('#0f0'); for (let i = 0; i < 12; i++) g.drawImage(m, Math.cos(i / 12 * TAU) * 6, Math.sin(i / 12 * TAU) * 6); tinted('#f0f'); g.globalCompositeOperation = 'lighter'; g.drawImage(m, 0, 0);
  SHAPE_NAMES.forEach((n, i) => {
    const x = i % 8 * big, y = ATLAS / 2 + (i >> 3) * big, k = (big - 28) / 256; g.save(); g.beginPath(); g.rect(x, y, big, big); g.clip(); g.translate(x + 14, y + 14); g.scale(k, k); g.lineJoin = 'round';
    g.globalCompositeOperation = 'lighten'; g.fillStyle = g.strokeStyle = '#0f0'; g.lineWidth = 24; SHAPES[n](g);
    g.globalCompositeOperation = 'lighter'; const down = n === 'fangs', s = down ? g.createLinearGradient(0, 256, 0, 0) : g.createLinearGradient(0, 0, 60, 256); s.addColorStop(0, '#ff00ff'); s.addColorStop(.45, '#ff0090'); s.addColorStop(1, '#ff0030'); g.fillStyle = s; g.strokeStyle = 'rgba(0,0,0,0)'; g.lineWidth = .01; SHAPES[n](g); g.restore();
  });
  return canvasTexture(c);
}
