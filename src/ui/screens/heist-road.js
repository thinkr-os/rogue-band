import { svg, svgEl } from '../core/dom.js';
import { rng } from '../../core/rng.js';
import { iconMarkup } from '../art/icons.js';
import { heroPortrait } from '../art/illustrations.js';
import { kindIcon, tags } from './heist-crew.js';
/**
 * The map of an act is a guitar highway lying on its side: it comes in from the left, narrows into the distance and ends at the boss.
 * Five strings are the routes, one fret per step, stops are gems in the colour of their string and the ways between them are held notes.
 */
export const TYPE = { gig: 'note', medley: 'van', elite: 'swords', shop: 'bag', rest: 'coat', mystery: 'question', boss: 'crown' };
const H = 470, MID = H / 2, GAP = 82, DEEP = .32, LEFT = 900, OVER = 130, PX = 1.35, FRET = ['g', 'r', 'y', 'b', 'o'];
/** One neck per act: what it is made of and what light falls on it. */
const NECKS = [
  { wood: '#43261a', dark: '#1c0d08', pale: '#8a5636', edge: '#d9c39a', metal: ['#6d6a66', '#f4f1ea', '#8f8b85'], sky: ['#0d0b10', '#2a1a12'], lamps: ['#ffa53c', '#ff7a2a', '#ffd08a'] },
  { wood: '#23262c', dark: '#0c0d11', pale: '#59636f', edge: '#d0a04c', metal: ['#6e4f1c', '#ffe3a0', '#a67a32'], sky: ['#080c10', '#0f262b'], lamps: ['#4fd8d2', '#7fb7ff', '#e6bd6c'] },
  { wood: '#5a1812', dark: '#1a0504', pale: '#b0432c', edge: '#17110f', metal: ['#5d5f66', '#ffffff', '#8b8f98'], sky: ['#0e060a', '#33090d'], lamps: ['#ff2f22', '#3c7bff', '#ff2f22'] },
];
/** Step along the neck (0 the first stop, 1 the boss) to a place on the picture. `s` is how big things are there. */
const road = (W) => { const a = 95, b = W - 118; return { a, b, x: t => a + (b - a) * t * (1 + DEEP) / (1 + DEEP * t), s: t => 1 / (1 + DEEP * t), t: x => { const u = (x - a) / (b - a); return u / (1 + DEEP - DEEP * u); }, y: (t, lane) => MID + (lane - 2) * GAP / (1 + DEEP * t) }; };
/** Which strings a step uses: as far from each other as they fit, as near to where the map has them as possible. */
function PICK(cols, turn) {
  const gap = cols.length > 3 ? 1 : 2; let best = null, low = Infinity;
  const go = (l) => { if (l.length === cols.length) { const cost = l.reduce((n, x, i) => n + (x - cols[i] * 4 / 3) ** 2, 0) + (l[0] + turn) % 2 * .1; if (cost < low) { low = cost; best = l; } return; } for (let x = l.length ? l.at(-1) + gap : 0; x < 5; x++) go([...l, x]); }; go([]); return best;
}
const painted = new Map();
/** The neck and the room around it as one picture. Painted once per act, then kept. */
function paint(act, rows, W) {
  const key = `${act}:${rows}:${W}`; if (painted.has(key)) return painted.get(key);
  const c = document.createElement('canvas'), wide = W + LEFT + OVER, tall = H + OVER * 2; c.width = Math.round(wide * PX); c.height = Math.round(tall * PX); const q = c.getContext('2d'); if (!q || !c.toDataURL) return '';
  const N = NECKS[(act - 1) % NECKS.length], R = road(W), r = rng(`neck:${act}`), end = 1.075, stageX = R.x(end); q.scale(PX, PX); q.translate(LEFT, OVER);
  // The room: dark, haze towards the stage, lamps above the far end.
  const g = q.createLinearGradient(-LEFT, 0, W, 0); g.addColorStop(0, N.sky[0]); g.addColorStop(1, N.sky[1]); q.fillStyle = g; q.fillRect(-LEFT, -OVER, wide, tall);
  q.globalCompositeOperation = 'lighter';
  const glow = (x, y, rad, col, a) => { const f = q.createRadialGradient(x, y, 0, x, y, rad); f.addColorStop(0, col); f.addColorStop(1, 'transparent'); q.globalAlpha = a; q.fillStyle = f; q.fillRect(x - rad, y - rad, rad * 2, rad * 2); };
  glow(W - 60, MID, 620, N.lamps[0], .34); glow(W * .55, -40, 420, N.lamps[1], .1); glow(W * .45, H + 60, 420, N.lamps[2], .07);
  for (let k = 0; k < 9; k++) { const x = W - 30 - r() * 420, up = k % 2 ? -1 : 1, y = MID - up * 330, to = x - 260 - r() * 620, far = MID + up * 300, f = q.createLinearGradient(x, y, to, far); f.addColorStop(0, N.lamps[k % 3]); f.addColorStop(1, 'transparent'); q.globalAlpha = .13; q.fillStyle = f; q.beginPath(); q.moveTo(x - 8, y); q.lineTo(x + 8, y); q.lineTo(to + 90, far); q.lineTo(to - 90, far); q.fill(); }
  q.globalCompositeOperation = 'source-over'; q.globalAlpha = 1;
  // The wood, painted flat: grain runs along the strings.
  const L = 2600, T = 420, w = document.createElement('canvas'); w.width = L; w.height = T; const p = w.getContext('2d'); p.fillStyle = N.wood; p.fillRect(0, 0, L, T);
  for (let k = 0; k < 18; k++) { p.globalAlpha = .1 + r() * .16; p.fillStyle = k % 3 ? N.dark : N.pale; const y = r() * T, a = 10 + r() * 46, x = r() * L; p.beginPath(); p.ellipse(x, y, 300 + r() * 700, a, 0, 0, 7); p.filter = 'blur(14px)'; p.fill(); } p.filter = 'none';
  for (let k = 0; k < 620; k++) { const y = r() * T, x = r() * L - 300, len = 160 + r() * 900, d = (r() - .5) * 12; p.globalAlpha = .08 + r() * .3; p.strokeStyle = r() < .3 ? N.pale : N.dark; p.lineWidth = .5 + r() * 1.7; p.beginPath(); p.moveTo(x, y); p.bezierCurveTo(x + len * .3, y + d, x + len * .7, y - d, x + len, y + d * .4); p.stroke(); }
  for (let k = 0; k < 900; k++) { p.globalAlpha = .25 + r() * .35; p.fillStyle = N.dark; p.fillRect(r() * L, r() * T, 5 + r() * 22, 1); }
  // Round across: light along the middle, dark towards both edges.
  const m = p.createLinearGradient(0, 0, 0, T); m.addColorStop(0, 'rgba(0,0,0,.62)'); m.addColorStop(.2, 'rgba(0,0,0,.1)'); m.addColorStop(.42, 'rgba(255,240,220,.1)'); m.addColorStop(.7, 'rgba(0,0,0,.08)'); m.addColorStop(1, 'rgba(0,0,0,.68)'); p.globalAlpha = 1; p.fillStyle = m; p.fillRect(0, 0, L, T);
  const t0 = R.t(-LEFT), side = (t, k) => MID + k * 2.5 * GAP * R.s(t), outline = (more, down = 0) => { q.beginPath(); q.moveTo(-LEFT, side(t0, -1) - more + down); q.lineTo(stageX, side(end, -1) - more * R.s(end) + down); q.lineTo(stageX, side(end, 1) + more * R.s(end) + down); q.lineTo(-LEFT, side(t0, 1) + more + down); q.closePath(); };
  q.save(); q.shadowColor = '#000'; q.shadowBlur = 60; q.shadowOffsetY = 26; q.fillStyle = '#050405'; outline(12, 12); q.fill(); q.restore(); q.fillStyle = N.dark; outline(11, 9); q.fill(); q.fillStyle = N.edge; outline(9); q.fill();
  const step = 1 / PX; for (let x = -LEFT; x < stageX; x += step) { const t = R.t(x), a = (t - t0) / (end - t0) * (L - 4), b = (R.t(x + step) - t0) / (end - t0) * (L - 4); q.drawImage(w, Math.max(0, a), 0, Math.max(1, b - a), T, x, side(t, -1), step * 1.6, side(t, 1) - side(t, -1)); }
  // Frets half way between two steps, then strings over them.
  const rail = (x, wd, y0, y1) => { q.fillStyle = 'rgba(0,0,0,.5)'; q.fillRect(x + wd * .35, y0, wd * 1.1, y1 - y0); const f = q.createLinearGradient(x - wd / 2, 0, x + wd / 2, 0); N.metal.forEach((col, i) => f.addColorStop([0, .38, 1][i], col)); q.fillStyle = f; q.fillRect(x - wd / 2, y0, wd, y1 - y0); };
  for (let k = -6; k < rows - 1; k++) { const t = (k + .5) / (rows - 1); if (R.x(t) < -LEFT || t > 1) continue; rail(R.x(t), 10 * R.s(t), side(t, -1), side(t, 1)); }
  for (let l = 0; l < 5; l++) { const th = 5.4 - l * .55, y = (t, d) => R.y(t, l) + d * R.s(t), bar = (d0, d1, col) => { q.fillStyle = col; q.beginPath(); q.moveTo(-LEFT, y(t0, d0)); q.lineTo(stageX, y(end, d0)); q.lineTo(stageX, y(end, d1)); q.lineTo(-LEFT, y(t0, d1)); q.fill(); }; bar(th * .8, th * 2.1, 'rgba(0,0,0,.45)'); bar(-th / 2, th / 2, N.metal[0]); bar(-th / 2, 0, N.metal[2]); bar(-th * .34, -th * .08, N.metal[1]); }
  // The far end: a metal plate, and the glare of the stage behind it.
  rail(stageX - 4, 20 * R.s(end), side(end, -1) - 6, side(end, 1) + 6); q.globalCompositeOperation = 'lighter'; glow(R.x(1), MID, 250, N.lamps[0], .5); glow(R.x(1), MID, 130, N.lamps[2], .35);
  q.globalCompositeOperation = 'source-over'; q.globalAlpha = 1; const v = q.createLinearGradient(-LEFT, 0, 60, 0); v.addColorStop(0, 'rgba(6,5,8,.86)'); v.addColorStop(1, 'rgba(6,5,8,0)'); q.fillStyle = v; q.fillRect(-LEFT, -OVER, LEFT + 60, tall);
  const url = c.toDataURL('image/jpeg', .9) || ''; painted.set(key, url); return url;
}
/** view.map as a highway. Returns the drawing and the element of every stop; `all` makes every stop answer a click, not just the open ones. */
export function planMap(view, { onPick, wide, all = false } = {}) {
  const { rows, nodes } = view.map, act = view.map.act || view.act || 1, W = wide ? 1640 : 1280, R = road(W), at = new Map(nodes.map(n => [n.id, n])), T = (n) => n.row / Math.max(1, rows - 1);
  // Every step spreads its stops over the strings, in the same order as on the map, so nobody ever has to cross and neighbours keep a string between them when they can.
  const lanes = new Map(), tight = new Set(); for (let row = 0; row < rows; row++) { const l = nodes.filter(n => n.row === row).sort((a, b) => a.col - b.col); if (l.length > 3) tight.add(row); l.forEach((n, i) => lanes.set(n.id, n.type === 'boss' ? 2 : PICK(l.map(x => x.col), row + act)[i])); }
  const lane = (n) => lanes.get(n.id), LIT = ['done', 'here'], way = (n, m) => LIT.includes(n.state) && LIT.includes(m.state) ? 'walked' : m.state === 'open' && n.state === 'here' || m.state === 'ahead' && ['here', 'open', 'ahead'].includes(n.state) ? 'live' : '';
  let defs = '', low = '', high = '', k = 0;
  for (const n of nodes) for (const id of n.next) {
    const m = at.get(id); if (!m) continue; const a = T(n), b = T(m), p = lane(n), q = lane(m), up = [], down = [], kind = way(n, m), gid = `hrw${W}-${k++}`;
    // A held note: straight along its string, over to the next one, straight again. Drawn as a band so that it gets thinner with distance.
    for (let i = 0; i <= 18; i++) { const u = i / 18, e = Math.min(1, Math.max(0, (u - .16) / .68)), l = p + (q - p) * e * e * (3 - 2 * e), t = a + (b - a) * u, half = (kind ? 7 : 4) * R.s(t); up.push(`${R.x(t).toFixed(1)} ${(R.y(t, l) - half).toFixed(1)}`); down.unshift(`${R.x(t).toFixed(1)} ${(R.y(t, l) + half).toFixed(1)}`); }
    const d = `M${up.join('L')}L${down.join('L')}Z`; if (kind) defs += `<linearGradient id="${gid}" gradientUnits="userSpaceOnUse" x1="${R.x(a)}" y1="0" x2="${R.x(b)}" y2="0"><stop offset=".25" style="stop-color:var(--${FRET[p]})"/><stop offset=".75" style="stop-color:var(--${FRET[q]})"/></linearGradient>`;
    if (kind) high += `<path class="edge ${kind}" style="fill:url(#${gid})" d="${d}"/>`; else low += `<path class="edge" d="${d}"/>`;
  }
  const el = svg(`<svg class="plan" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMaxYMid meet"><defs>${defs}${[...FRET, 'blood'].map(c => `<radialGradient id="hrg-${c}"><stop offset=".45" style="stop-color:var(--${c})"/><stop offset="1" style="stop-color:var(--${c});stop-opacity:0"/></radialGradient>`).join('')}<linearGradient id="hrs" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".75"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".35"/></linearGradient></defs><image href="${paint(act, rows, W)}" x="${-LEFT}" y="${-OVER}" width="${W + LEFT + OVER}" height="${H + OVER * 2}" preserveAspectRatio="none"/>${low}${high}</svg>`), els = new Map();
  const glyph = (name, size) => `<g class="gl" transform="translate(${-size / 2} ${-size / 2}) scale(${size / 48})">${iconMarkup(name).replace(/<\/?svg[^>]*>/g, '')}</g>`, face = (id, r) => `<g class="face"><clipPath id="hmf${Math.round(r)}"><circle r="${r}"/></clipPath><g clip-path="url(#hmf${Math.round(r)})">${heroPortrait(id).replace('<svg class="ill"', `<svg class="ill" x="${-r}" y="${-r * 1.08}" width="${r * 2}" height="${r * 2.16}" style="width:${r * 2}px;height:${r * 2.16}px"`)}</g></g>`;
  for (const n of [...nodes].sort((a, b) => b.row - a.row || a.col - b.col)) {
    const t = T(n), boss = n.type === 'boss', r = boss ? 66 : Math.round(Math.min(42 * R.s(t) ** .6, tight.has(n.row) ? GAP * R.s(t) * .46 : 99)), cap = r * (n.foe ? .84 : .74), e = svgEl('g', { transform: `translate(${R.x(t).toFixed(1)} ${R.y(t, lane(n)).toFixed(1)})`, class: `node ${n.state} t-${n.type} ${n.mark ? 'marked' : ''}`, style: `--c:var(--${boss ? 'blood' : FRET[lane(n)]})` });
    e.innerHTML = `<g class="n"><circle class="glow" r="${r * 1.75}" fill="url(#hrg-${boss ? 'blood' : FRET[lane(n)]})"/><ellipse class="shade" cy="${r * .3}" rx="${r * 1.06}" ry="${r}"/><circle class="base" r="${r}" cy="${r * .14}"/><circle class="top" r="${r}"/><circle class="shine" r="${r}" fill="url(#hrs)"/><circle class="cap" r="${cap}"/>${n.foe ? face(n.foe.id, cap) : glyph(kindIcon(n) || TYPE[n.type], r * 1.02)}<circle class="ring" r="${r * 1.14}"/>${n.contracts?.length ? `<g class="terms" transform="translate(${r * .8} ${-r * .8})"><circle r="13"/><text y="6">${n.contracts.length}</text></g>` : ''}${n.mark ? `<g class="wanted" transform="translate(${r * .8} ${-r * .85})"><circle r="19"/>${glyph(n.mark.type === 'ghost' ? 'ghost' : 'fist', 24)}</g>` : ''}${n.state === 'done' ? `<path class="x" d="M${-r * .6} ${-r * .5} ${r * .55} ${r * .55}M${r * .55} ${-r * .55} ${-r * .55} ${r * .6}"/>` : ''}${n.crew ? tags(n, r) : ''}</g>`;
    el.append(e); els.set(n.id, e); if ((n.state === 'open' || all) && onPick) e.addEventListener('click', () => onPick(n.id));
  }
  return { el, els };
}
