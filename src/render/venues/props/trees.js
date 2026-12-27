import * as THREE from 'three/webgpu';
import { Fn, attribute, dFdx, dFdy, float, length, log2, max, mix, normalWorldGeometry, positionLocal, positionWorld, smoothstep, specularColor, specularColorBlended, specularF90, texture, uv, vec3 } from 'three/tsl';
import { FoliageMaterial } from '../../atmosphere/nature/foliage.js';
import { tileTexture, tuck } from '../../atmosphere/index.js';
import { rng } from '../../../core/rng.js';
/**
 * Spruce, birch and roadside weeds for the bay. Everything green is cut out of one picture that is drawn here, stroke by stroke: boughs with their
 * needles, sprays of leaves, whole trees for the far hills. Near trees are trunks hung with boughs; far ones are two crossed pictures.
 * Picture channels: r light and shade, g young growth, b what it is (0 leaf, .5 bark, 1 flower), a cover.
 */
const W = 1024, CW = 256, CH = 512; let atlas = null;
function draw() {
  const px = new Uint8Array(W * W * 4), r = rng(77); for (let i = 0; i < px.length; i += 4) px[i] = 105;
  let ox = 0, oy = 0, w = CW, h = CH; const cell = (i, j, ch = CH, up = 0) => { ox = i * CW; oy = j * CH + up; w = CW; h = ch; };
  const dot = (x, y, l, g, b) => { x |= 0; y |= 0; if (x < 2 || y < 1 || x >= w - 2 || y >= h - 2) return; const k = ((oy + y) * W + ox + x) * 4; px[k] = Math.max(0, Math.min(255, l * 255)); px[k + 1] = g * 255; px[k + 2] = b * 255; px[k + 3] = 255; };
  const line = (x0, y0, x1, y1, t0, t1, l, g = 0, b = 0) => { const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 1.4) + 1; for (let i = 0; i <= n; i++) { const t = i / n, R = Math.max(.5, (t0 + (t1 - t0) * t) / 2), x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t; for (let a = -Math.ceil(R); a <= R; a++) for (let c = -Math.ceil(R); c <= R; c++) if (a * a + c * c <= R * R + .3) dot(x + a, y + c, l * (.88 + .24 * t), g * t, b); } };
  const leaf = (x, y, a, L, l, g = 0) => { const c = Math.cos(a), s = Math.sin(a); for (let i = 0; i <= L * 1.5; i++) { const t = i / L / 1.5, q = Math.sin(Math.min(1, t * 1.08) * Math.PI) ** .8 * L * .3; for (let j = -q; j <= q; j += .7) dot(x + c * t * L - s * j, y + s * t * L + c * j, l * (Math.abs(j) < .8 ? 1.25 : j > 0 ? 1.05 : .86), g, 0); } };
  // whole spruces: two full ones and one thinned by the wind, dead limbs below
  for (const [i, full, top] of [[0, 1, .98], [1, .82, .96], [2, .58, .97]]) {
    cell(i, 0); line(128, 0, 128, h * top, 9, 2, .3, 0, .5); const tiers = Math.round(58 * full + 14);
    for (let k = 0; k < tiers; k++) { const t = k / tiers, y = h * (.05 + .9 * t), R = (118 * (1 - t) ** .82 + 5) * r.range(.55, 1.05) * (i === 2 && t < .3 ? .5 : 1), dead = i === 2 && t < .28; for (const s of [-1, 1]) { if (r() > .55 + .5 * full) continue; const L = R * r.range(.7, 1.05), dip = L * r.range(.12, .34), n = Math.max(3, Math.round(L / 3.2)); let px0 = 128, py0 = y; for (let q = 1; q <= n; q++) { const u = q / n, x = 128 + s * L * u, yy = y - dip * Math.sin(u * 2.2) + dip * .25 * u; line(px0, py0, x, yy, 2, 1.4, .2, 0, .5); px0 = x; py0 = yy; if (dead) continue; const lit = .24 + .5 * u + r() * .2; for (let m = 0; m < 3; m++) line(x, yy, x + s * r.range(-2, 7), yy + r.range(-11, 5) * (1.15 - u * .5), 2.2, 1.2, lit * r.range(.75, 1.15), u > .72 ? .8 : .1); } } }
    for (let k = 0; k < 900 * full; k++) { const t = r() ** 1.25, R = 100 * (1 - t) ** .85 * full, x = 128 + (r() - r()) * R * .8, y = h * (.07 + .88 * t); line(x, y, x + r.range(-6, 6), y - r.range(2, 9), 2.4, 1.4, .2 + .3 * Math.abs(x - 128) / (R + 1) + r() * .14); }
    line(128, h * top - 26, 128, h * top, 3, 1.6, .7, .8);
  }
  // a whole birch
  cell(3, 0); line(128, 0, 124, h * .55, 9, 4, .62, 0, .5); for (let i = 0; i < 9; i++) { const a = r.range(.7, 2.4); line(126, h * r.range(.2, .5), 126 + Math.cos(a) * 90, h * .5 + Math.sin(a) * 110, 4, 1.5, .4, 0, .5); }
  const lumps = Array.from({ length: 26 }, () => { const a = r() * 6.28, d = Math.sqrt(r()); return [128 + Math.cos(a) * 80 * d, 305 + Math.sin(a) * 150 * d, r.range(24, 44)]; }); for (const [x, y, R] of lumps) for (let i = 0; i < 95; i++) { const a = r() * 6.28, d = Math.sqrt(r()) * R, dy = Math.sin(a) * d; leaf(x + Math.cos(a) * d, y + dy, r() * 6.28, r.range(6, 10), .36 + .3 * (dy / R * .5 + .5) + r() * .24, r() < .25 ? .8 : 0); }
  // a bough of spruce, root at the bottom
  cell(0, 1); line(128, 0, 128, 496, 7, 2, .3, 0, .5); const needles = (x0, y0, x1, y1, L, l) => { const D = Math.hypot(x1 - x0, y1 - y0), a = Math.atan2(y1 - y0, x1 - x0), n = Math.round(D / 1.9); line(x0, y0, x1, y1, 3, 1.6, .26, 0, .5); for (let i = 0; i <= n; i++) { const t = i / n, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t; for (const s of [-1, 1]) { const b = a + s * r.range(.55, .95), q = L * r.range(.7, 1.1) * (1.05 - t * .35); line(x, y, x + Math.cos(b) * q, y + Math.sin(b) * q, 1.9, 1, l * r.range(.7, 1.2) + t * .16, t > .7 ? .9 : .15); } } line(x1, y1, x1 + Math.cos(a) * L * .7, y1 + Math.sin(a) * L * .7, 2, 1, l * 1.3, 1); };
  for (let y = 14; y < 486; y += 12) for (const s of [-1, 1]) { const t = y / 496, L = 112 * Math.min(1, t * 5 + .35) * (1 - t) ** .62 * r.range(.72, 1.06), a = r.range(.62, .95); needles(128, y + s * 3, 128 + s * Math.cos(a) * L * 1.12, y + Math.sin(a) * L, 13, r.range(.34, .6)); } needles(128, 380, 128, 492, 13, .55);
  // a spray of leaves on its twigs; bark above it
  cell(1, 1, 256); for (let i = 0; i < 11; i++) { const a = r.range(.1, 3.04), L = r.range(60, 116); line(128, 18, 128 + Math.cos(a) * L, 20 + Math.sin(a) * L * 1.8, 3, 1.2, .34, 0, .5); } for (let i = 0; i < 330; i++) { const a = r() * 6.28, d = Math.sqrt(r()) * 104, dy = Math.sin(a) * d; leaf(128 + Math.cos(a) * d, 126 + dy * .98, r.range(-.6, 3.7), r.range(15, 25), .36 + .24 * (dy / 104 * .5 + .5) + i / 330 * .22 + r() * .12, r() < .22 ? .9 : 0); }
  cell(1, 1, 256, 256); for (let x = 0; x < 256; x++) for (let y = 0; y < 256; y++) { const k = ((oy + y) * W + ox + x) * 4, v = .42 + .16 * Math.sin(x * .39 + 2 * Math.sin(y * .05)) + .12 * Math.sin(x * 1.1 + y * .13) + r() * .16; px[k] = v * 255; px[k + 1] = 0; px[k + 2] = 128; px[k + 3] = 255; }
  // roadside weeds: fireweed and fern; tall grass gone to seed
  const lean = (x0, k, H) => Math.max(-104 - x0, Math.min(104 - x0, k * H / 480)); // bent over, but inside its frame
  cell(2, 1); for (let i = 0; i < 13; i++) { const c = (r() - .5) * 60, H = 130 + 360 * r() ** .8, L = lean(c, c * 1.6 + r.range(-60, 60), H), bloom = i % 4 === 0; let X = 128 + c, Y = 0; for (let q = 1; q <= 40; q++) { const t = q / 40, x = 128 + c + L * t * t, y = H * t; line(X, Y, x, y, 2.4, 1.6, .42); X = x; Y = y; if (t > .15 && q % 2) { if (bloom && t > .7) { for (let m = 0; m < 6; m++) { const a = r() * 6.28; line(x, y, x + Math.cos(a) * 9 * (1.5 - t), y + Math.sin(a) * 8, 3.6, 2.4, r.range(.6, .95), 0, 1); } } else for (const s of [-1, 1]) leaf(x, y, Math.PI / 2 - s * r.range(.8, 1.35), 34 * (1.2 - t) * r.range(.6, 1.15), r.range(.36, .7), t > .7 ? .6 : .05); } } }
  cell(3, 1); for (let i = 0; i < 58; i++) { const c = (r() - .5) * 44, H = 110 + 380 * r() ** 1.5, L = lean(c, c * 2.1 + r.range(-70, 70), H), seed = i % 5 === 0; let X = 128 + c, Y = 0; for (let q = 1; q <= 26; q++) { const t = q / 26, x = 128 + c + L * t * t, y = H * (t - .16 * t * t * t); line(X, Y, x, y, 3.1 * (1 - t) + 1.1, 3 * (1 - t) + 1, r.range(.36, .5) + t * .2, seed ? 1 : .3 * t); if (seed && t > .8) for (let m = 0; m < 3; m++) line(x, y, x + r.range(-6, 6), y + r.range(3, 11), 1.7, 1.2, .72, 1); X = x; Y = y; } }
  const t = new THREE.DataTexture(px, W, W, THREE.RGBAFormat); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.name = 'Bay / foliage'; t.needsUpdate = true; return t;
}
/** One material for all of it. Every plant brings its green as `tone`, with how much light comes through it: a whole forest lets none. Pictures thin out as they shrink, so cover grows with the mip level. */
export function treeMaterial() {
  const T = texture(atlas ||= draw(), uv()), s = Fn(() => { const p = uv().mul(W), l = log2(max(length(dFdx(p)), length(dFdy(p)))).max(0); return l; })(), P = positionWorld, plant = attribute('tone', 'vec4').toVarying('v_tone'), tone = plant.rgb, patch = texture(tileTexture(), P.xz.add(P.y.mul(.7)).div(5.3)).g;
  const shade = T.r.mul(1.75).add(.12).mul(patch.mul(.5).add(.75)), leaf = mix(tone, tone.mul(vec3(1.5, 1.45, 1.1)), T.g.mul(.75)).mul(shade), bark = smoothstep(.3, .45, T.b), flower = smoothstep(.75, .9, T.b), color = mix(mix(leaf, vec3(.115, .1, .085).mul(shade), bark), vec3(.5, .09, .3).mul(shade), flower);
  const m = new FoliageMaterial({ name: 'venue.trees', color, through: leaf.mul(vec3(1.25, 1.35, .55)).mul(bark.oneMinus()).mul(.42).mul(plant.w), normal: normalWorldGeometry, flip: false, roughness: mix(float(1), float(.82), plant.w), ao: T.r.mul(1.2).add(.3).clamp(), wrap: .35 }); m.color.setRGB(.05, .08, .03); m.userData.exactUV = true;
  m.setupSpecular = () => { const k = plant.w.mul(.03); specularColor.assign(vec3(k)); specularColorBlended.assign(vec3(k)); specularF90.assign(plant.w.mul(.5)); }; // a hillside of needles has no shine, however low the sun
  m.positionNode = tuck(positionLocal); m.maskNode = T.a.mul(s.mul(.32).add(1)).greaterThan(.45); return m;
}
const soup = () => { const p = [], n = [], u = [], ix = []; return { ix, v(x, y, z, nx, ny, nz, a, b) { const l = Math.hypot(nx, ny, nz) || 1; p.push(x, y, z); n.push(nx / l, ny / l, nz / l); u.push(a, b); return p.length / 3 - 1; }, quad(a, b, c, d) { ix.push(a, b, c, a, c, d); }, geo() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(ix); return g; } }; };
const UV = (i, j, u, v, h = 1, up = 0) => [(i + .01 + .98 * u) / 4, (j + up + (.004 + .992 * v) * h) / 2];
const trunk = (S, r, h, sides, lean = 0) => { let last = null; for (let k = 0; k <= sides; k++) { const a = k / sides * 6.2832, c = Math.cos(a), s = Math.sin(a), q = [S.v(c * r, -.02, s * r, c, 0, s, ...UV(1, 1, k / sides, .02, .5, .5)), S.v(c * r * .3 + lean, h, s * r * .3, c, .1, s, ...UV(1, 1, k / sides, .98, .5, .5))]; if (last) S.quad(last[0], q[0], q[1], last[1]); last = q; } };
/** A spruce one metre tall: whorls of drooping boughs, each a bent card with a second hanging under it. thin 0..1: how much the wind has taken. */
export function spruce(seed, { tiers = 17, boughs = 6, cross = true, thin = 0 } = {}) {
  const r = rng(seed), S = soup(); trunk(S, .0145, .96, 6);
  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers - 1), y = .1 + .83 * t ** .95, R = (.215 * (1 - t) ** .78 + .032), turn = r() * 6.28, n = Math.max(3, Math.round(boughs * (1 - t * .4)));
    for (let j = 0; j < n; j++) {
      if (r() < thin * (1.2 - t)) continue; const a = turn + (j + r.range(-.3, .3)) / n * 6.2832, c = Math.cos(a), s = Math.sin(a), L = R * r.range(.72, 1.18), lift = L * (.12 + t * .5), dip = L * r.range(.22, .42) * (1 - t * .8), w = L * .34, at = (q) => [L * q, y + lift * q - dip * q * q * 1.35];
      const strip = (dx, dy, dz, drop) => { let last = null; for (const q of [0, .5, 1]) { const [d, h] = at(q), v = [-1, 1].map(e => S.v(c * d + dx * e, h + dy * e - (drop ? w * .55 : 0), s * d + dz * e, c * .75 + dx * e / w * .35, .72, s * .75 + dz * e / w * .35, ...UV(0, 1, (e + 1) / 2, q))); if (last) S.quad(last[0], v[0], v[1], last[1]); last = v; } };
      strip(-s * w, 0, c * w, false); if (cross) strip(0, w * .8, 0, true);
    }
  }
  for (const a of [0, 1.57]) { const c = Math.cos(a) * .03, s = Math.sin(a) * .03; S.quad(S.v(-c, .86, -s, 0, 1, 0, ...UV(0, 1, .2, .55)), S.v(c, .86, s, 0, 1, 0, ...UV(0, 1, .8, .55)), S.v(c, 1, s, 0, 1, 0, ...UV(0, 1, .8, 1)), S.v(-c, 1, -s, 0, 1, 0, ...UV(0, 1, .2, 1))); } return S.geo();
}
/** Birch, alder, mountain ash, one metre tall: sprays of leaves round a lumpy crown, lit as one mass. low: a bush, leaves to the ground. */
export function broadleaf(seed, { cards = 130, low = false } = {}) {
  const r = rng(seed), S = soup(), lumps = Array.from({ length: 8 }, (_, i) => { const a = i * 2.4 + r(), d = low ? .3 : .2; return [Math.cos(a) * d * r.range(.5, 1.1), (low ? .3 : .56) + r.range(-.16, .24), Math.sin(a) * d * r.range(.5, 1.1), r.range(.16, .25)]; }); if (!low) trunk(S, .018, .62, 5, .02);
  for (let i = 0; i < cards; i++) {
    const [lx, ly, lz, R] = lumps[i % 8], a = r() * 6.2832, e = Math.asin(r.range(-.75, 1)), n = [Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)], d = R * r.range(.55, 1), x = lx + n[0] * d, y = Math.max(low ? .06 : .16, ly + n[1] * d * .95), z = lz + n[2] * d, q = r.range(.085, .135) * (low ? 1.3 : 1);
    const f = new THREE.Vector3(n[0] + r.range(-.7, .7), n[1] + r.range(-.5, .7), n[2] + r.range(-.7, .7)).normalize(), X = new THREE.Vector3(r() - .5, r() - .5, r() - .5).cross(f).normalize(), Y = f.clone().cross(X), N = [x - 0, (y - .42) * 1.2 + .22, z];
    S.quad(...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([g, h]) => S.v(x + (X.x * g + Y.x * h) * q, y + (X.y * g + Y.y * h) * q, z + (X.z * g + Y.z * h) * q, N[0] + f.x * .12, N[1] + f.y * .12, N[2] + f.z * .12, ...UV(1, 1, (g + 1) / 2, (h + 1) / 2, .5))));
  } return S.geo();
}
/** Crossed pictures one metre tall: column i, row j of the atlas. */
export function cards(i, j, n = 2, wide = .5) {
  const S = soup(); for (let k = 0; k < n; k++) { const a = k / n * Math.PI, c = Math.cos(a) * wide / 2, s = Math.sin(a) * wide / 2; S.quad(...[[-1, 0], [1, 0], [1, 1], [-1, 1]].map(([e, v]) => S.v(c * e, v, s * e, c * e * 1.6, .35 + v * .4, s * e * 1.6, ...UV(i, j, (e + 1) / 2, v)))); } return S.geo();
}
