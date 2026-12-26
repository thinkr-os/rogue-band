// The crowd's shared skeleton: everybody has the same bones, so one set of moving puppets drives every body.
import { makeRig, JOINTS } from '../build/rig.js';
export const PROP = { leg: .885, torso: .515, neck: .085, head: .125, shoulder: .172, hip: .088, arm: .285, fore: .255, hand: .98, foot: .96, ankle: .085, armAngle: 48 };
export const BONES = ['hips', 'spine', 'chest', 'head', 'clavL', 'armL', 'foreL', 'handL', 'faL', 'fa2L', 'fbL', 'fb2L', 'thL', 'clavR', 'armR', 'foreR', 'handR', 'faR', 'fa2R', 'fbR', 'fb2R', 'thR', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR', 'hair'];
export const BI = Object.fromEntries(BONES.map((b, i) => [b, i]));
export const BPARENT = BONES.map(b => { const s = b.at(-1), n = b.slice(0, -1), one = { hips: null, spine: 'hips', chest: 'spine', head: 'chest', hair: 'head' }; if (b in one) return one[b] ? BI[one[b]] : -1; return BI[{ clav: 'chest', arm: 'clav' + s, fore: 'arm' + s, hand: 'fore' + s, fa: 'hand' + s, fa2: 'fa' + s, fb: 'hand' + s, fb2: 'fb' + s, th: 'hand' + s, thigh: 'hips', shin: 'thigh' + s, foot: 'shin' + s }[n]]; });
/** Which crowd bone stands in for each joint of the full rig. */
export const REMAP = JOINTS.map(j => { const s = j.at(-1), n = j.slice(0, -1), one = { hips: 'hips', spine1: 'spine', spine2: 'spine', chest: 'chest', neck: 'head', head: 'head', jaw: 'head' }; if (j in one) return BI[one[j]]; return BI[{ clav: 'clav', arm: 'arm', fore: 'fore', twist: 'fore', hand: 'hand', th1: 'th', th2: 'th', th3: 'th', in1: 'fa', pi1: 'fa', in2: 'fa2', in3: 'fa2', pi2: 'fa2', pi3: 'fa2', mi1: 'fb', ri1: 'fb', mi2: 'fb2', mi3: 'fb2', ri2: 'fb2', ri3: 'fb2', thigh: 'thigh', shin: 'shin', foot: 'foot', toe: 'foot' }[n] + s]; });
let rig = null; export function crowdRig() {
  if (rig) return rig; const r = makeRig(PROP), J = r.J, mid = (a, b) => a.map((v, i) => (v + b[i]) / 2), B = {}; Object.assign(B, { hips: J.hips, spine: mid(J.spine1, J.spine2), chest: J.chest, head: J.neck, hair: [0, J.head[1] + .06, -.055] });
  for (const s of 'LR') { for (const n of ['clav', 'arm', 'fore', 'hand', 'thigh', 'shin', 'foot']) B[n + s] = J[n + s]; B['fa' + s] = mid(J['in1' + s], J['pi1' + s]); B['fa2' + s] = mid(J['in2' + s], J['pi2' + s]); B['fb' + s] = mid(J['mi1' + s], J['ri1' + s]); B['fb2' + s] = mid(J['mi2' + s], J['ri2' + s]); B['th' + s] = J['th1' + s]; }
  r.bones = BONES.map(b => B[b]); return rig = r;
}
