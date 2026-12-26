// The singer's microphone. Grip at the origin, capsule along +y. One mesh, one draw.
import * as THREE from 'three/webgpu';
import { Sculpt, lathe, tubeMesh, merge, moved, plate, roundRect } from '../build/sculpt.js';
import { rot } from '../build/sdf.js';
import { M, tint } from '../build/mats.js';
import { figureGeometry } from '../material.js';
const { sin, cos, PI } = Math, TAU = PI * 2, mix = (a, b, t) => a + (b - a) * t; let geo = null;
function geometry() {
  if (geo) return geo; const S = new Sculpt({ J: {}, prop: {} }, (x, y, z, o) => { o.fill(0); o[1] = 1; }), up = rot(-90, 0, 0), put = (m, mt, o) => S.mesh(moved(m, [0, 0, 0], 1, up), mt, o), iron = tint(M.gunmetal, { hex: '#1a1a1d', r: .30, coat: .4 }), ch = tint(M.chrome, { r: .14, str: .04 }), brass = tint(M.brass, { r: .2, str: .2 }), R = .0268, c = .080;
  put(lathe([[.0095, -.112], [.0118, -.108], [.0122, -.100], [.0128, -.040], [.0150, .010], [.0176, .044], [.0190, .050]], 28), iron); put(lathe([[.0100, -.1125], [.0075, -.1165], [0, -.117]], 20), ch); put(lathe([[.0123, -.106], [.0129, -.105], [.0129, -.101], [.0123, -.100]], 24), brass);
  put(lathe([[.0190, .050], [.0222, .053], [.0222, .0555], [.0214, .0565], [.0222, .0575], [.0222, .0605], [.0200, .062]], 32), brass);
  // the ball: pressed steel wire over dark foam. The weave is in the surface, not in geometry, so it never crawls at a distance
  put(lathe([...Array(17)].map((_, i) => { const a = mix(-.80, PI / 2, i / 16); return [Math.max(0, cos(a) * R), c + sin(a) * R * 1.04]; }), 36), tint(M.chrome, { hex: '#b4b7bd', r: .30, layer: 2, str: 1, scale: 12 }), { paint: (p, n, cur, s) => { const d = (p[1] - c) / R; if (p[0] > .6 * R && Math.abs(d - .25) < .22 && Math.abs(p[2]) < .010) { s.r = .5; for (let i = 0; i < 3; i++) s.c[i] *= .6; } } }); // a dent from the last venue
  put(lathe([[R - .0002, c - .0052], [R + .0016, c - .0040], [R + .0022, c - .0015], [R + .0022, c + .0015], [R + .0016, c + .0040], [R - .0002, c + .0052]], 36), ch);
  for (let i = 0; i < 7; i++) put(tubeMesh([...Array(19)].map((_, k) => { const t = (i + k / 18) * .0062, r = .0136 + t * .02; return [cos(k / 18 * TAU) * r, sin(k / 18 * TAU) * r, -.092 + t]; }), .0032, 5, { section: [.45, 1] }), tint(M.oxblood, { hex: '#7a0d0b', scale: 12 }));
  put(merge(moved(plate(roundRect(.0085, .026, .0035), .0016, .0006), [.0150, 0, .020], 1, rot(0, 90, 0))), ch); put(moved(plate(roundRect(.0050, .0085, .0015), .0030, .001), [.0160, 0, .024], 1, rot(0, 90, 0)), iron); const d = S.finish(); delete d.si; return geo = figureGeometry(d);
}
export function buildMic(material) { const m = new THREE.Mesh(geometry(), material); m.castShadow = m.receiveShadow = true; m.name = 'mic'; m.userData.noGI = true; m.geometry.computeBoundingSphere(); return m; }
