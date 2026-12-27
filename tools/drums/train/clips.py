"""Shards and films → what the trainer eats: one stream per limb with its features and, per frame, the hit it should talk about."""
import glob, json, os, pickle, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from features import features, HOME, NH, NF
from guard import wait
DELAYS = (-.04, .01, .03)      # three triggers: a hit is reported in the first picture taken this long after it. The first one foresees it: used where the song expects a hit anyway, so that the drum sounds in time
BACK, AHEAD = .16, .09


def aim(t, hits):
    """hits (k, [tb, lane, vel, care]) sorted. Per frame: trigger targets for each delay (T,3), mask (T,3), and of the hit it is about: tb - t, lane, vel (T,3) with NaN where there is none."""
    T = len(t); trig = np.zeros((T, 3), 'f4'); mask = np.ones((T, 3), 'f4'); about = np.full((T, 3), np.nan, 'f4')
    for tb, lane, vel, care in hits:
        if care:
            a, b = np.searchsorted(t, [tb - AHEAD, tb + BACK]); about[a:b, 0] = tb - t[a:b]; about[a:b, 1] = lane; about[a:b, 2] = vel
        for k, d in enumerate(DELAYS):
            i = np.searchsorted(t, tb + d)
            if i >= T: continue
            if care: trig[i, k] = 1
            else: mask[max(0, i - 3):i + 4, k] = 0
    mask[trig > 0] = 1; return trig, mask, about


def resting(meta, t):
    """Pictures in which nobody drums (T): a hit reported here is worse than one too many while playing."""
    r = np.zeros(len(t), bool)
    for k, a, b in meta['sections']:
        if k != 'drum': r |= (t > a + .3) & (t < b - .05)
    return r


def soundcheck(rng, W, t, hits, proj, lefty, given=True):
    """Pad places as a soundcheck would have learned them: the mean of a few hits, else where the simulated player's pad hangs, with an error. (5,2), known?"""
    home = HOME * ([-1, 1] if lefty else [1, 1])
    if not given or np.isnan(proj).any(): return home.astype('f4'), 0.
    out = np.zeros((5, 2), 'f4')
    for l in range(5):
        h = hits[(hits[:, 2] == l) & (hits[:, 1] < 2)]
        if len(h) >= 3 and rng.random() < .85:
            h = h[rng.choice(len(h), min(len(h), int(rng.integers(3, 8))), replace=False)]; out[l] = np.mean([W[int(x[1])][min(np.searchsorted(t, x[4]), len(t) - 1)] for x in h], 0) + rng.normal(0, .06, 2)
        else: out[l] = proj[int((l > 1) != lefty), l] + rng.normal(0, .11, 2)
    return out, 1.


def told(rng, mv):
    """What the eyes may say about a moving camera: half the time nearly the truth, else nothing. Never anything for one that stands still."""
    if not mv.any() or rng.random() < .5: return np.zeros_like(mv)
    return mv * (1 + rng.normal(0, .06, (len(mv), 1))) + rng.normal(0, .0006, mv.shape) * (np.abs(mv).sum(1, keepdims=True) > 0)


def thin(rng, t):
    """Which pictures arrive: all, or with holes (a busy PC), or half of them for a while (a webcam that drops from 60 to 30 in the dark). Boolean (T)."""
    keep = np.ones(len(t), bool); u = rng.random()
    if u < .22: keep = rng.random(len(t)) >= rng.uniform(.01, .15)
    elif u < .34 and len(t) > 1 and np.median(np.diff(t)) < .02: a, b = sorted(rng.uniform(t[0], t[-1], 2)); i = np.arange(len(t)); keep = (t < a) | (t > b) | (i % 2 == 0)
    return keep


class Set:
    """hands / feet: lists of dict(x, trig, mask, about, clip, side). clips: everything needed to score."""
    def __init__(s, move=0): s.move = move; s.hands = []; s.feet = []; s.clips = []

    def add(s, kp, t, hits, meta, pads, rng, move=None, ready=None, tip=None):
        """One clip. hits: rows of data.pack with the clip number in front. pads: where the knuckles are when they hit."""
        X = None if ready else features(kp[None], t[None], [meta['aspect']], None if move is None else move[None], None if tip is None else tip[None]); H, F, W, O = ready or [X[k][0] for k in (0, 1, 2, 5)]; i = len(s.clips); lefty = meta['lefty']; rest = resting(meta, t); ks = 0 if lefty else 1
        hits = hits[np.argsort(hits[:, 4])]; h = hits[hits[:, 1] < 2]; proj = pads + (np.median([O[int(x[1])][min(np.searchsorted(t, x[4]), len(t) - 1)] for x in h], 0) if len(h) and not meta.get('tips') else 0)      # what they drum with is above its pad then
        places = [soundcheck(rng, W, t, hits, proj, lefty) for _ in range(2)]
        s.clips.append(dict(t=t, hits=hits, meta=meta, places=places, home=soundcheck(rng, W, t, hits, proj, lefty, False)[0], ks=ks))
        for q in (0, 1):
            h = hits[hits[:, 1] == q][:, [4, 2, 6, 7]]; tr, m, a = aim(t, h); s.hands.append(dict(x=H[q].astype('f2'), w=W[q].astype('f2'), trig=tr, mask=m, about=a, rest=rest, clip=i, side=q))
        for f, code in ((ks, 2), (1 - ks, 3)):
            h = hits[hits[:, 1] == code][:, [4, 2, 6, 7]]
            if code == 3 and not len(h): continue
            tr, m, a = aim(t, h); s.feet.append(dict(x=F[f].astype('f2'), trig=tr, mask=m, about=a, rest=rest, clip=i, side=f, code=code))

    def shard(s, p, seed=0):
        rng = np.random.default_rng([seed, int(os.path.basename(p)[-9:-4])]); z = np.load(p); M = json.loads(str(z['meta'])); K = z['kp']; T = z['t']; n = z['n']; h = z['hits']; P = z['pads']; MV = z['move']; TP = z['tip']
        tr = 'train' in os.path.basename(p); G = []
        for j in range(len(n)): m = n[j]; mv = MV[j, :m]; k = np.flatnonzero(thin(rng, T[j, :m])) if tr else np.arange(m); c = np.cumsum(told(rng, mv) if tr else mv * s.move, 0)[k]; G.append((K[j, :m][k], T[j, :m][k], np.diff(c, axis=0, prepend=c[:1]), TP[j, :m][k]))
        # all clips at once: many times faster than one by one
        L = [len(g[1]) for g in G]; X = max(L); fill = lambda i: np.stack([np.concatenate([g[i], np.repeat(g[i][-1:], X - len(g[i]), 0)]) for g in G]); H, F, W, _, _, O = features(fill(0), fill(1), [m['aspect'] for m in M], fill(2), fill(3))
        for j, g in enumerate(G): s.add(g[0], g[1], h[h[:, 0] == j], M[j], P[j], rng, ready=(H[j, :, :L[j]], F[j, :, :L[j]], W[j, :, :L[j]], O[j, :, :L[j]]))
        return s

    def join(s, o):
        k = len(s.clips); s.clips += o.clips
        for a, b in ((s.hands, o.hands), (s.feet, o.feet)):
            for x in b: x['clip'] += k; a.append(x)
        return s


def _ready(p):
    """One shard's features, kept on disk next to it."""
    from data import idle; idle(); wait(); c = p[:-4] + '.pkl'; here = os.path.dirname(os.path.abspath(__file__)); src = max(os.path.getmtime(q) for q in (os.path.join(here, 'clips.py'), os.path.join(here, 'features.py'), p))
    if os.path.exists(c) and os.path.getmtime(c) > src: return c
    s = Set().shard(p)
    with open(c + '.tmp', 'wb') as f: pickle.dump(s, f, 4)
    os.replace(c + '.tmp', c); return c


def cached(folder, split, limit=0, jobs=2):
    from multiprocessing import Pool
    P = [p for p in sorted(glob.glob(os.path.join(folder, split + '-*.npz'))) if '.tmp.' not in p][:limit or None]; s = Set()
    with Pool(min(jobs, 2)) as pool:
        for c in pool.imap(_ready, P):
            with open(c, 'rb') as f: s.join(pickle.load(f))
    return s
