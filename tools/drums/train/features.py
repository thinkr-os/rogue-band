"""Joints → numbers the net reads. src/drums/strike/features.js does exactly the same, one frame at a time; test/drums-strike.test.mjs holds the two against each other.
Everything is measured from the player's own body: s = about shoulder to hip, neck = between the shoulders (both steadied). One net serves both hands: for the left hand x is turned round."""
import numpy as np
NOSE, SHL, SHR, ELL, ELR, WRL, WRR, HAL, HAR, HIL, HIR, KNL, KNR, ANL, ANR, TOL, TOR = range(17)
NH, NF, NP = 40, 42, 11      # hand features without the pads, foot features, pad features (5 x 2 + "the soundcheck knows them")
HOME = np.array([[-.5, 1.25], [-1.5, .5], [.5, .2], [1.6, -.25], [1.5, 1.2]]) * .77      # `air` in src/drums/lanes.js, shoulder widths → s
GHOST = (.4, 2.2, .19)       # the stick nobody holds: tools/drums/sim/drumsim/tip.py
HELD, SURE = .4, .25         # a stick counts as held while its tip is seen this surely on average; a tip less sure than SURE is not looked at
EDGE = .985
LEGS = [9, 10, 11, 12, 13, 14, 15, 16]


def clamp(v, a): return np.clip(v, -a, a)


def carry(q, m, mid):
    """Where a point of the picture before is now, after the camera moved by m = [dx, dy, dzoom] (Camera.motion, frame.move)."""
    return mid + (q - mid) * (1 + m[..., 2:]) + m[..., :2]


def steady(kp, dt, move, mid0):
    """s (N,T), neck (N,T,2), leg anchors (N,T,8,2). Slow averages that start with the first picture."""
    N, T = kp.shape[:2]; mid = (kp[:, :, SHL, :2] + kp[:, :, SHR, :2]) / 2; hip = (kp[:, :, HIL, :2] + kp[:, :, HIR, :2]) / 2; sw = np.linalg.norm(kp[:, :, SHR, :2] - kp[:, :, SHL, :2], axis=-1)
    seen = (kp[:, :, HIL, 1] < EDGE) & (kp[:, :, HIR, 1] < EDGE) & (kp[:, :, HIL, 2] > .2) & (kp[:, :, HIR, 2] > .2); raw = np.maximum(np.where(seen, .5 * (np.linalg.norm(mid - hip, axis=-1) + 1.3 * sw), 1.3 * sw), .03)
    s = np.zeros((N, T)); neck = np.zeros((N, T, 2)); leg = np.zeros((N, T, 8, 2)); L = kp[:, :, LEGS, :2]; cs = np.zeros(N); cn = np.zeros((N, 2)); cl = np.zeros((N, 8, 2))
    for i in range(T):
        mv = move[:, i]; cs = cs * (1 + mv[:, 2]); cn = carry(cn, mv, mid0); cl = carry(cl, mv[:, None], mid0[:, None])
        f = 1 / (i + 1); a = np.maximum(1 - np.exp(-dt[:, i]), f); cs = cs + (raw[:, i] - cs) * a; a = np.maximum(1 - np.exp(-dt[:, i] / .25), f)[:, None]; cn = cn + (mid[:, i] - cn) * a; a = np.maximum(1 - np.exp(-dt[:, i] / .8), f)[:, None, None]; cl = cl + (L[:, i] - cl) * a
        s[:, i] = cs; neck[:, i] = cn; leg[:, i] = cl
    return s, neck, leg


def points(xy, s, dt, tip):
    """What each hand drums with, from the knuckles, in s, x to the player's right (N,T,2,2): the tip of the stick the eyes see, else of a stick that carries on from the arm. Its speed (0 without a stick), how sure the tip is, held?"""
    N, T = xy.shape[:2]; O = np.zeros((N, T, 2, 2)); V = np.zeros((N, T, 2, 2)); C = np.zeros((N, T, 2)); on = np.zeros((N, T, 2)); h = np.zeros((N, 2)); last = np.zeros((N, 2, 2)); has = np.zeros((N, 2), bool); e, w, k = xy[:, :, 3:5], xy[:, :, 5:7], xy[:, :, 7:9]
    g = (GHOST[0] * (w - e) + GHOST[1] * (k - w)) / s[..., None, None]; g[..., 0] -= np.array([-1., 1.]) * GHOST[2]; q = (tip[..., :2] - k) / s[..., None, None]; c = tip[..., 2]
    for i in range(T):
        a = np.maximum(1 - np.exp(-dt[:, i] / .4), 1 / (i + 1))[:, None]; h = h + (c[:, i] - h) * a; ok = c[:, i] >= SURE; was = last; new = np.where(ok[..., None], q[:, i], last); real = (h > HELD) & (has | ok)
        V[:, i] = np.where((real & has & ok)[..., None], (new - was) / dt[:, i, None, None], 0); last = new; has = has | ok; O[:, i] = np.where(real[..., None], new, g[:, i]); C[:, i] = np.where(real, c[:, i], 0); on[:, i] = real
    return O, V, C, on


def features(kp, t, aspect, move=None, tip=None):
    """kp (N,T,17,3), t (N,T) seconds, aspect (N), move (N,T,3) the camera's own movement if known → hands (N,2,T,NH), feet (N,2,T,NF), the places of what they drum with in s from the neck (N,2,T,2), s, neck, the same from the knuckles (N,2,T,2). tip (N,T,2,3): the tips of the sticks, if the eyes see any."""
    kp = kp.astype('f8'); N, T = kp.shape[:2]; move = np.zeros((N, T, 3)) if move is None else np.asarray(move, 'f8').copy(); move[:, 0] = 0; mid0 = np.stack([np.asarray(aspect, 'f8') / 2, np.full(N, .5)], -1); dt = np.clip(np.diff(t, axis=1, prepend=t[:, :1] - 1 / 30), .004, .25); s, neck, leg = steady(kp, dt, move, mid0); xy = kp[..., :2]; c = kp[..., 2]
    prev = carry(np.concatenate([xy[:, :1], xy[:, :-1]], 1), move[:, :, None], mid0[:, None, None]); v = (xy - prev) / dt[..., None, None] / s[..., None, None]; P = (xy - neck[:, :, None]) / s[..., None, None]; mid = (v[:, :, SHL] + v[:, :, SHR]) / 2; D = (xy[:, :, LEGS] - leg) / s[..., None, None]
    out = (xy[..., 1] > EDGE) | (xy[..., 0] < .01) | (xy[..., 0] > np.asarray(aspect)[:, None, None] - .01); step = np.clip(dt * 30 - 1, -2, 3)
    O_, V_, C_, on = points(xy, s, dt, np.zeros((N, T, 2, 3)) if tip is None else np.asarray(tip, 'f8')); H = np.zeros((N, 2, T, NH), 'f4'); F = np.zeros((N, 2, T, NF), 'f4'); W = np.zeros((N, 2, T, 2), 'f4')
    for q in (0, 1):
        m = np.array([1. if q else -1., 1.]); o = 1 - q; hs = [HAL + q, WRL + q, ELL + q]; oh = [HAL + o, WRL + o]
        a = [clamp(P[:, :, j] * m, 4) for j in hs] + [clamp(v[:, :, j] * m / 4, 3) for j in hs] + [c[:, :, hs], out[:, :, HAL + q, None], clamp(P[:, :, oh[0]] * m, 4), clamp(v[:, :, oh[0]] * m / 4, 3), clamp(v[:, :, oh[1]] * m / 4, 3), c[:, :, oh[0], None],
             clamp(P[:, :, NOSE] * m, 4), clamp(v[:, :, NOSE, 1:] / 4, 3), clamp(mid * m / 4, 3), clamp(P[:, :, SHL + q] * m, 4), clamp((P[:, :, HAL + q] - P[:, :, KNL + q]) * m, 4), clamp(P[:, :, HIL + q, 1:], 4), step[..., None], clamp(O_[:, :, q] * m, 3), clamp(V_[:, :, q] * m / 4, 3), C_[:, :, q, None], on[:, :, q, None]]
        H[:, q] = np.concatenate(a, -1); W[:, q] = P[:, :, HAL + q] + O_[:, :, q]
        J = [HIL + q, KNL + q, ANL + q, TOL + q]; k = [0 + q, 2 + q, 4 + q, 6 + q]; O = [KNL + o, ANL + o, TOL + o]; ko = [2 + o, 4 + o, 6 + o]
        a = [clamp(D[:, :, i] * m * 8, 3) for i in k] + [clamp(v[:, :, j] * m, 4) for j in J] + [clamp((P[:, :, j] - P[:, :, HIL + q]) * m, 4) for j in J[1:]] + [c[:, :, J[1:]], out[:, :, J[1:]], clamp(v[:, :, O[0], 1:], 4), clamp(v[:, :, O[1]] * m, 4), clamp(v[:, :, O[2]] * m, 4), clamp(D[:, :, ko, 1] * 8, 3),
             clamp(v[:, :, [HAL + q, HAL + o], 1] / 4, 3), clamp(mid * m, 4), clamp(v[:, :, NOSE, 1:], 4), step[..., None]]
        F[:, q] = np.concatenate(a, -1)
    return H, F, W, s, neck, O_.transpose(0, 2, 1, 3).astype('f4')


# in foot features: what belongs to ankle and toe. Without feet in the picture (or in knee mode) all of it is wiped
FOOT = [4, 5, 6, 7, 12, 13, 14, 15, 18, 19, 20, 21, 23, 24, 29, 30, 31, 32, 34, 35]; GONE = [26, 27]
def knees_only(F): F = F.copy(); F[..., FOOT] = 0; F[..., GONE] = 1; return F
