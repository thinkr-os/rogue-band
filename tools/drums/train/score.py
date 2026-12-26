"""Decoding and scoring. The decoder is the same as in src/drums/strike/index.js: probabilities of "a hit since the last picture" add up, at `on` the hit is out and one is taken off again."""
import numpy as np
TAU = .12


def decode(t, o, on=.5, head=1, gap=.055):
    """o (T,n) raw outputs → rows [emitted at, tb, lane scores..., vel, confidence]."""
    p = 1 / (1 + np.exp(-o[:, head].astype('f8'))); A = 0.; last = -9.; R = []; pads = o.shape[1] > 6; pt = t[0]; w = np.zeros(5); W = 0.
    for i in np.flatnonzero(np.convolve(p > .02, np.ones(3), 'same') > 0) if False else range(len(t)):
        A = A * np.exp(-(t[i] - pt) / TAU) + p[i]; pt = t[i]
        if A >= on:
            tb = t[i] + float(np.clip(o[i, 3], -4, 1.5)) * .05
            if tb - last < gap: A = min(A, on * .9); continue
            if pads: e = np.exp(o[i, 5:10] - o[i, 5:10].max()); e /= e.sum()
            else: e = np.zeros(5)
            R.append([t[i], tb, *e, float(o[i, -1]), min(1., A)]); A -= 1.; last = tb
    return np.array(R).reshape(-1, 9)


REST = 1.6      # seconds without any hit after which a player counts as resting


def together(t, O, on=(.5, .5), calm=0., head=1, gap=.055):
    """Left hand, right hand, kick of one player at once, exactly as index.js plays them: after a pause in all limbs the first hit needs up to `calm` more certainty. O: three outputs or None. → three arrays as decode()."""
    P = [None if o is None else 1 / (1 + np.exp(-o[:, head].astype('f8'))) for o in O]; A = [0.] * 3; last = [-9.] * 3; R = [[], [], []]; hit = -9.; pt = t[0]
    for i in range(len(t)):
        f = np.exp(-(t[i] - pt) / TAU); pt = t[i]; more = calm * (1 - np.exp(-max(0., t[i] - hit) / REST))
        for k in range(3):
            if P[k] is None: continue
            A[k] = A[k] * f + P[k][i]; lim = min(.95, on[k == 2] + more)
            if A[k] < lim: continue
            o = O[k]; tb = t[i] + float(np.clip(o[i, 3], -4, 1.5)) * .05
            if tb - last[k] < gap: A[k] = min(A[k], lim * .9); continue
            if k < 2: e = np.exp(o[i, 5:10] - o[i, 5:10].max()); e /= e.sum()
            else: e = np.zeros(5)
            R[k].append([t[i], tb, *e, float(o[i, -1]), min(1., A[k])]); A[k] -= 1.; last[k] = tb; hit = t[i]
    return [np.array(r).reshape(-1, 9) for r in R]


def match(det, truth, tol=.06, off=0.):
    """Greedy by time. det: decode rows; truth rows of data.pack (with clip number). → pairs, missed, extra. Ghosts (care 0) count for nobody."""
    P = []; D = det[:, 1] - off if len(det) else np.zeros(0); H = truth[:, 4]; C = [(abs(d - h), i, j) for i, d in enumerate(D) for j, h in enumerate(H) if abs(d - h) <= tol] if len(D) and len(H) else []; di = set(); hj = set()
    for e, i, j in sorted(C):
        if i in di or j in hj: continue
        di.add(i); hj.add(j); P.append((i, j))
    care = truth[:, 7] > 0; good = [(i, j) for i, j in P if care[j]]; miss = [j for j in range(len(H)) if care[j] and j not in hj]; extra = [i for i in range(len(D)) if i not in di]; return good, miss, extra


class Tally:
    """Adds up streams. The camera's delay is taken off per clip, as a soundcheck does (median of the errors)."""
    def __init__(s): s.tp = s.fn = s.fp = 0; s.err = []; s.raw = []; s.delay = []; s.lane = []; s.idle = 0; s.idlef = 0; s.vel = []
    def add(s, det, truth, idle=None):
        g, _, _ = match(det, truth, .1); e = [det[i, 1] - truth[j, 4] for i, j in g]; off = float(np.median(e)) if len(e) >= 4 else 0.
        g, m, x = match(det, truth, .06, off); s.tp += len(g); s.fn += len(m); s.fp += len(x)
        for i, j in g:
            s.err.append(det[i, 1] - truth[j, 4] - off); s.raw.append(det[i, 1] - truth[j, 4]); s.delay.append(det[i, 0] - truth[j, 4]); s.vel.append((det[i, 7], truth[j, 6]))
            if truth[j, 2] < 5: s.lane.append(int(np.argmax(det[i, 2:7])) == int(truth[j, 2]))
        for a, b in idle or []: s.idle += b - a; s.idlef += sum(1 for i in x if a <= det[i, 1] < b)
        return g, m, x
    def __str__(s):
        P = s.tp / max(1, s.tp + s.fp); R = s.tp / max(1, s.tp + s.fn); F = 2 * P * R / max(1e-9, P + R); q = lambda v, f: f(np.array(v)) if len(v) else float('nan')
        return f'F1 {F:.3f} (P {P:.3f} R {R:.3f}, n {s.tp + s.fn}) sigma {1000 * q(s.err, np.std):.1f} ms bias {1000 * q(s.raw, np.median):+.0f} delay {1000 * q(s.delay, np.median):.0f} ms' + (f' pad {np.mean(s.lane):.3f}' if s.lane else '') + (f' idle {s.idlef / max(s.idle / 60, 1e-9):.2f}/min of {s.idle / 60:.0f}' if s.idle else '')
    @property
    def f1(s): return 2 * s.tp / max(1, 2 * s.tp + s.fp + s.fn)


def quiet(meta, t0, t1, settle=.6):
    """Stretches in which nobody drums."""
    return [(max(a, t0) + settle, min(b, t1)) for k, a, b in meta['sections'] if k != 'drum' and min(b, t1) - max(a, t0) > settle + .2]
