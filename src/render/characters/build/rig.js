// The shared skeleton. All joints bind with identity orientation, so a skin matrix is just
// T(pos) R(world rotation) T(-bind). Left = +x, front = +z, up = +y, metres.
import { V, ss, clamp } from './sdf.js';

export const JOINTS = ['hips', 'spine1', 'spine2', 'chest', 'neck', 'head', 'jaw',
  'clavL', 'armL', 'foreL', 'twistL', 'handL', 'th1L', 'th2L', 'th3L', 'in1L', 'in2L', 'in3L', 'mi1L', 'mi2L', 'mi3L', 'ri1L', 'ri2L', 'ri3L', 'pi1L', 'pi2L', 'pi3L',
  'clavR', 'armR', 'foreR', 'twistR', 'handR', 'th1R', 'th2R', 'th3R', 'in1R', 'in2R', 'in3R', 'mi1R', 'mi2R', 'mi3R', 'ri1R', 'ri2R', 'ri3R', 'pi1R', 'pi2R', 'pi3R',
  'thighL', 'shinL', 'footL', 'toeL', 'thighR', 'shinR', 'footR', 'toeR'];
export const JI = Object.fromEntries(JOINTS.map((n, i) => [n, i]));
export const PARENT = JOINTS.map(n => {
  const s = n.at(-1), b = n.slice(0, -1);
  const one = { hips: -1, spine1: 'hips', spine2: 'spine1', chest: 'spine2', neck: 'chest', head: 'neck', jaw: 'head' }; if (n in one) return one[n] === -1 ? -1 : JI[one[n]];
  const lr = { clav: 'chest', arm: 'clav' + s, fore: 'arm' + s, twist: 'fore' + s, hand: 'twist' + s, thigh: 'hips', shin: 'thigh' + s, foot: 'shin' + s, toe: 'foot' + s };
  if (b in lr) return JI[lr[b]]; const d = +b.at(-1); return d === 1 ? JI['hand' + s] : JI[b.slice(0, 2) + (d - 1) + s];
});
export const mirrorJoint = JOINTS.map(n => n.endsWith('L') && JI[n.slice(0, -1) + 'R'] !== undefined ? JI[n.slice(0, -1) + 'R'] : n.endsWith('R') && JI[n.slice(0, -1) + 'L'] !== undefined ? JI[n.slice(0, -1) + 'L'] : JI[n]);

/** Joints that get a helper bone turned half way between parent and child, so a bent elbow or finger keeps its girth instead of folding flat. Only where the bend is deep enough to see: every one costs a matrix per frame. */
export const HALVES = JOINTS.map((n, i) => i).filter(i => PARENT[i] >= 0 && !/^(spine|chest|neck|head|jaw|clav|twist|foot|toe|..3)/.test(JOINTS[i])).map(i => [i, PARENT[i]]);
/** Rewrites one vertex: whatever parent and child share goes to the helper. Never needs more than the four slots, and equal weights stay equal. first = index of the first helper bone. */
const NTH = new Int16Array(256).fill(-1); HALVES.forEach(([c], h) => { NTH[c] = h; });
export function halve(I, W, first) {
  if (!(W[1] > 0)) return; for (let from = -1; ;) { // children in the order of the skeleton, so neighbouring vertices are treated alike
    let a = -1, h = 1e9; for (let k = 0; k < 4; k++) if (W[k] > 0) { const q = NTH[I[k]]; if (q > from && q < h) { h = q; a = k; } } if (a < 0) return; from = h; const p = HALVES[h][1]; let b = -1; for (let k = 0; k < 4; k++) if (W[k] > 0 && I[k] === p) b = k; if (b < 0) continue;
    const s = W[a] < W[b] ? a : b, l = s === a ? b : a, w = W[s]; W[l] -= w; W[s] = 2 * w; I[s] = first + h;
  }
}

/** Body proportions. All in metres; hand is a scale. */
export const BODY = { leg: .94, torso: .53, neck: .09, head: .13, shoulder: .185, hip: .095, arm: .30, fore: .27, hand: 1, foot: 1, ankle: .10, armAngle: 48 };
const HAND = { // knuckle x (along), z (across, + = thumb side), phalanx lengths, radius, splay deg
  th: [[.022, -.006, .030], [.040, .032, .027], .0125, 42], in: [[.088, .002, .027], [.042, .026, .021], .0098, 7], mi: [[.092, .004, .008], [.046, .030, .022], .0102, 1], ri: [[.088, .002, -.012], [.042, .028, .021], .0096, -5], pi: [[.080, -.002, -.031], [.033, .020, .018], .0086, -13]
};
/** Joint bind positions for a set of proportions, plus the local hand frame. */
export function makeRig(prop = {}) {
  const b = { ...BODY, ...prop }, J = {}, s = b.torso / .53, hy = b.leg + b.ankle, a = b.armAngle * Math.PI / 180;
  J.hips = [0, hy + .03, 0]; J.spine1 = [0, hy + .11 * s, -.004]; J.spine2 = [0, hy + .24 * s, .002]; J.chest = [0, hy + .37 * s, -.006]; J.neck = [0, hy + b.torso, -.018]; J.head = [0, hy + b.torso + b.neck, .004]; J.jaw = [0, J.head[1] + .035, .028];
  const dir = [Math.cos(a), -Math.sin(a), 0], sh = hy + b.torso - .065 * s;
  J.clavL = [.028, sh + .025, .015]; J.armL = [b.shoulder, sh, -.012]; J.foreL = V.mad(J.armL, dir, b.arm); J.twistL = V.mad(J.foreL, V.norm([dir[0], dir[1], .05]), b.fore * .5); J.handL = V.mad(J.foreL, V.norm([dir[0], dir[1], .05]), b.fore);
  const X = V.norm([dir[0], dir[1], .05]), Y = V.norm([-dir[1], dir[0], 0]), Z = V.cross(X, Y), H = (p) => V.add(J.handL, [0, 1, 2].map(i => (X[i] * p[0] + Y[i] * p[1] + Z[i] * p[2]) * b.hand));
  const fingers = {};
  for (const f in HAND) {
    const [k, L, r, spl] = HAND[f], q = spl * Math.PI / 180; let p = k.slice(), d = f === 'th' ? V.norm([Math.cos(q), -.28, Math.sin(q)]) : [Math.cos(q), 0, Math.sin(q)]; const pts = [p];
    for (const l of L) pts.push(p = V.mad(p, d, l)); fingers[f] = { pts: pts.map(H), r: r * b.hand, local: pts }; for (let i = 0; i < 3; i++) J[f + (i + 1) + 'L'] = fingers[f].pts[i];
  }
  J.thighL = [b.hip, hy, 0]; J.shinL = [b.hip + .012, b.ankle + b.leg * .49, .008]; J.footL = [b.hip + .018, b.ankle, -.012]; J.toeL = [b.hip + .03, .035, .125 * b.foot];
  for (const n of JOINTS) if (n.endsWith('R')) { const l = J[n.slice(0, -1) + 'L']; J[n] = [-l[0], l[1], l[2]]; }
  return { prop: b, J, hand: { X, Y, Z, H, fingers }, top: J.head[1] + b.head * 1.75 };
}

/** Smooth skin weights from joint planes. Each joint claims what lies beyond its plane, inside a radius around its bone. */
export function makeWeights(rig, tune = {}) {
  const { J, prop } = rig, k = tune.wide || 1, rules = {};
  const R = (n, child, dir, hw, r0 = 9, r1 = 10, end) => { rules[n] = { i: JI[n], o: J[n], d: V.norm(dir), hw, r0, r1, a: J[n], e: end || J[child] || V.mad(J[n], dir, .1), kids: [] }; };
  const up = [0, 1, 0], arm = rig.hand.X;
  R('hips', 'spine1', up, 1); R('spine1', 'spine2', up, .06 * k); R('spine2', 'chest', up, .06 * k); R('chest', 'neck', up, .06 * k); R('neck', 'head', up, .035); R('head', null, up, .03);
  const thick = tune.arm || 1;
  for (const s of 'LR') {
    const m = s === 'L' ? 1 : -1, d = [arm[0] * m, arm[1], arm[2]], F = (v) => [v[0] * m, v[1], v[2]];
    R('clav' + s, 'arm' + s, [m, .2, 0], .06, .075 * thick, .17 * thick); R('arm' + s, 'fore' + s, [m * .9, -.42, 0], .055, .085 * thick, .16 * thick); R('fore' + s, 'hand' + s, d, .035 * k); R('twist' + s, 'hand' + s, d, prop.fore * .28); R('hand' + s, 'mi1' + s, d, .018);
    for (const f of ['th', 'in', 'mi', 'ri', 'pi']) { const g = rig.hand.fingers[f]; for (let i = 1; i <= 3; i++) { const p = g.pts.map(F), q = V.norm(V.sub(p[i], p[i - 1])); R(f + i + s, null, q, g.r * (f === 'th' && i === 1 ? 1.4 : .8), i === 1 ? g.r * 1.45 : 9, i === 1 ? g.r * 2.1 : 10, p[3]); } }
    R('thigh' + s, 'shin' + s, [m * .35, -1, 0], .075 * k, .13 * (tune.leg || 1), .22 * (tune.leg || 1)); rules['thigh' + s].side = m; R('shin' + s, 'foot' + s, [0, -1, 0], .06 * k); R('foot' + s, 'toe' + s, [0, -.8, .35], .03); R('toe' + s, null, [0, 0, 1], .025);
  }
  for (const n in rules) { const p = PARENT[JI[n]]; if (p >= 0) (n.startsWith('clav') ? rules.hips : rules[JOINTS[p]]).kids.push(rules[n]); }
  rules.hips.kids.sort((a, b) => (JOINTS[b.i].startsWith('clav') ? 1 : 0) - (JOINTS[a.i].startsWith('clav') ? 1 : 0)); // arms claim first: in the bind pose the hands hang below the waist's plane
  for (const s of 'LR') { const pts = (...n) => n.map(k => J[k + s]), tip = rules['mi3' + s].e; rules['clav' + s].path = [...pts('clav', 'arm', 'fore', 'hand'), tip]; rules['arm' + s].path = [...pts('arm', 'fore', 'hand'), tip]; rules['thigh' + s].path = pts('thigh', 'shin', 'foot', 'toe'); }
  for (const n in rules) rules[n].path ||= [rules[n].a, rules[n].e];
  const root = rules.hips, W = new Float64Array(JOINTS.length);
  const walk = (r, w, x, y, z) => {
    let left = w;
    for (const c of r.kids) {
      if (left < 1e-4) break; let f = ss(-c.hw, c.hw, (x - c.o[0]) * c.d[0] + (y - c.o[1]) * c.d[1] + (z - c.o[2]) * c.d[2]); if (f <= 0) continue;
      if (c.side) f *= ss(-.02, .02, x * c.side);
      if (c.r0 < 9) { // stay within a tube around the bone and everything that hangs off it, so an armpit does not grab the ribs
        let g = 0; for (let i = 0; i + 1 < c.path.length && g < 1; i++) { const a = c.path[i], e = c.path[i + 1], ex = e[0] - a[0], ey = e[1] - a[1], ez = e[2] - a[2], t = clamp(((x - a[0]) * ex + (y - a[1]) * ey + (z - a[2]) * ez) / (ex * ex + ey * ey + ez * ez)), dx = x - a[0] - ex * t, dy = y - a[1] - ey * t, dz = z - a[2] - ez * t, m = i ? 1.9 : 1; g = Math.max(g, 1 - ss(c.r0 * m, c.r1 * m, Math.sqrt(dx * dx + dy * dy + dz * dz))); } f *= g;
      }
      if (f > 0) { const q = Math.min(left, r === root ? left * f : w * f); walk(c, q, x, y, z); left -= q; }
    }
    if (left > 0) W[r.i] += left;
  };
  /** Writes the four strongest [joint, weight] pairs into out (length 8). */
  return (x, y, z, out) => {
    W.fill(0); walk(root, 1, x, y, z); let s = 0;
    for (let k = 0; k < 4; k++) { let b = -1, v = .004; for (let i = 0; i < W.length; i++) if (W[i] > v) { v = W[i]; b = i; } if (b < 0) { out[k * 2] = 0; out[k * 2 + 1] = 0; } else { out[k * 2] = b; out[k * 2 + 1] = v; s += v; W[b] = 0; } }
    for (let k = 0; k < 4; k++) out[k * 2 + 1] /= s; return out;
  };
}
