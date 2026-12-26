"""Real people doing other things: 40 motion captures of the Microsoft Rocketbox library (MIT, (c) 2020 Microsoft): talking with the hands, drinking, scratching, phoning, dancing, cheering, waving, fidgeting on a chair. No drumming in any of them, so every hit a model reports here is wrong.
Made ready by render/moves.mjs; without those files Sim simply does without."""
import json, os, zlib
import numpy as np
from .player import Player
DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../../../test/out/drums/sim/assets/moves')
_SW = [0, 2, 1, 4, 3, 6, 5, 8, 7, 10, 9, 12, 11, 14, 13, 16, 15]
_all = None


def load():
    """{name: (T,17,3)} at 60 per second, metres, origin under the hips, looking along +z."""
    global _all
    if _all is not None: return _all
    _all = {}; p = os.path.join(DIR, 'moves.json')
    if not os.path.exists(p): return _all
    j = json.load(open(p)); nb = len(j['bones']); B = {n: i for i, n in enumerate(j['bones'])}; raw = np.fromfile(os.path.join(DIR, 'moves.bin'), '<f4').reshape(-1, nb + 1, 3); k = 0
    for c in j['clips']:
        D = raw[k:k + c['n']].astype(float); k += c['n']; b = lambda n: D[:, B[n]]
        x0, y0 = np.array(c['headX']), np.array(c['headY']); F0 = np.stack([x0, y0, np.cross(x0, y0)], 1); off = F0.T @ (D[0, B['Neck']] + np.array([0, .125, .148]) - D[0, B['Head']])    # where the nose sits on the head, from the first (neutral) picture
        # the second head axis is not stored per frame: it follows from the head's x axis turned as little as possible
        y = D[:, nb]; q = _least(y0, y); nose = b('Head') + np.einsum('tij,j->ti', q, F0 @ off)
        toe = lambda s: b(s + '_Toe0') + (b(s + '_Toe0') - b(s + '_Foot')) * np.array([.7, 0, .7])
        J = np.stack([nose, b('L_UpperArm'), b('R_UpperArm'), b('L_Forearm'), b('R_Forearm'), b('L_Hand'), b('R_Hand'), (b('L_Finger1') + b('L_Finger3')) / 2, (b('R_Finger1') + b('R_Finger3')) / 2, b('L_Thigh'), b('R_Thigh'), b('L_Calf'), b('R_Calf'), b('L_Foot'), b('R_Foot'), toe('L'), toe('R')], 1)
        J = J[8:-4]     # the first pictures are a neutral stand
        if len(J) < 90: continue
        h = (J[:, 9] + J[:, 10]) / 2; f = J[:, 9] - J[:, 10]; a = np.arctan2(np.mean(f[:, 2]), np.mean(f[:, 0])); c_, s_ = np.cos(a), np.sin(a); J = J - np.array([1, 0, 1]) * h.mean(0); R = np.array([[c_, 0, s_], [0, 1, 0], [-s_, 0, c_]]); J = J @ R.T; J[..., 1] -= np.percentile(J[:, 13:17, 1], 5) - .03; _all[c['name']] = J
    return _all


def _least(a, b):
    """Smallest rotations (T,3,3) that carry unit vector a onto the rows of b."""
    v = np.cross(a, b); c = b @ a; K = np.zeros((len(b), 3, 3)); K[:, 0, 1], K[:, 0, 2], K[:, 1, 0], K[:, 1, 2], K[:, 2, 0], K[:, 2, 1] = -v[:, 2], v[:, 1], v[:, 2], -v[:, 0], -v[:, 1], v[:, 0]; return np.eye(3) + K + K @ K / (1 + np.maximum(c, -.98))[:, None, None]


def names(split):
    """Each recording belongs to one split."""
    h = lambda n: zlib.crc32(n.encode()) % 10; return [n for n in load() if {'validation': h(n) < 2, 'test': 2 <= h(n) < 4, 'train': h(n) >= 4}[split]]


class MocapClip:
    """Same face as Clip: joints(t), hits (always empty), taps, gestures, sections, player, seconds, source."""

    def __init__(s, rng, split, seconds):
        s.hits = []; s.taps = []; s.seconds = seconds; own = names(split); first = str(rng.choice(own)); sit = 'sit' in first; pool = [n for n in own if ('sit' in n) == sit]; s.lefty = bool(rng.random() < .5); s.scale = float(rng.uniform(.88, 1.1)); s.sections = []; s.source = []; parts = []; t = -.5; n = first
        while t < seconds + .6:
            J = load()[n]; v = float(np.exp(rng.normal(0, .14))); L = min(len(J) / 60 / v, seconds + 1.2 - t + .6); i0 = rng.uniform(0, max(len(J) / 60 / v - L, 0)); parts.append((t, L, i0, v, J)); s.sections.append(('mocap', float(t), float(t + L - .5))); s.source.append(n); t += L - .5; n = str(rng.choice(pool))
        s.parts = parts; a = parts[0][4]; q = lambda i, j: float(np.linalg.norm(a[:, i] - a[:, j], axis=1).mean() * s.scale); hip = float((a[:, 9, 1] + a[:, 10, 1]).mean() / 2 * s.scale)
        s.player = Player(rng, body=dict(H=1.76 * s.scale, sw=q(1, 2), torso=float(np.linalg.norm((a[:, 1] + a[:, 2] - a[:, 9] - a[:, 10]) / 2, axis=1).mean() * s.scale)), pose='sit' if hip < .75 else 'stand', lefty=s.lefty, held='none'); s.player.seat = hip - .085 if hip < .75 else None
        s.gestures = []; t = np.arange(0, seconds, .01); J = s.joints(t); w, e, nz = J[:, 5:7], J[:, 3:5], J[:, 0, 1]; c = lambda p, q, r: (q[:, 0] - p[:, 0]) * (r[:, 1] - p[:, 1]) - (q[:, 1] - p[:, 1]) * (r[:, 0] - p[:, 0]); a0, a1, b0, b1 = e[:, 0], w[:, 0], e[:, 1], w[:, 1]
        for kind, on in (('star', np.minimum(w[:, 0, 1], w[:, 1, 1]) > nz + .10), ('power', (c(a0, a1, b0) * c(a0, a1, b1) < 0) & (c(b0, b1, a0) * c(b0, b1, a1) < 0) & (np.minimum(w[:, 0, 1], w[:, 1, 1]) > J[:, 9, 1] + .15))):
            d = np.diff(np.r_[0, on.astype(int), 0]); s.gestures += [dict(type=kind, t0=float(t[i]), t1=float(t[k - 1])) for i, k in zip(np.flatnonzero(d > 0), np.flatnonzero(d < 0)) if k - i > 25]

    def joints(s, t, full=False):
        t = np.asarray(t, float); out = np.zeros((len(t), 17, 3)); W = np.zeros(len(t))
        for t0, L, i0, v, J in s.parts:
            x = (t - t0); w = np.clip(np.minimum(x, L - x) / .5, 0, 1); w = np.where((t < 0) & (t0 < 0), 1., w); w = w * w * (3 - 2 * w); k = np.flatnonzero(w > 0)
            if not len(k): continue
            y = np.clip((x[k] + i0) * v * 60, 0, len(J) - 2.001); i = y.astype(int); f = (y - i)[:, None, None]; g = np.clip(i[:, None] + np.arange(-1, 3), 0, len(J) - 1); P = J[g]; f2, f3 = f * f, f * f * f     # Catmull-Rom between the 60 pictures a second
            out[k] += w[k, None, None] * .5 * (2 * P[:, 1] + (P[:, 2] - P[:, 0]) * f + (2 * P[:, 0] - 5 * P[:, 1] + 4 * P[:, 2] - P[:, 3]) * f2 + (3 * P[:, 1] - P[:, 0] - 3 * P[:, 2] + P[:, 3]) * f3); W[k] += w[k]
        J = out / np.maximum(W, 1e-6)[:, None, None] * s.scale
        if s.lefty: J = J[:, _SW]; J[..., 0] *= -1
        return J
