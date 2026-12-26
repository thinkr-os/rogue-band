"""Performances that are not in the Groove data: single pads, first beats, rolls, fills, kick practice, the soundcheck, and note patterns shaped like game charts."""
import numpy as np
from .stick import stick
S, H, T, C, F, K = range(6)
PADS = {'beginner': [0, 1, 5], 'easy': [0, 1, 3, 5], 'medium': [0, 1, 3, 4, 5], 'hard': [0, 1, 2, 3, 4, 5], 'expert': [0, 1, 2, 3, 4, 5]}


def _pack(ev, bpm, rng, style, spb=None):
    ev.sort(); t = np.array([e[0] for e in ev]) * 60 / bpm; l = np.array([e[1] for e in ev], int); v = np.clip(np.array([e[2] for e in ev]) + rng.normal(0, .06, len(ev)), .08, 1.)
    return dict(t=t, lane=l, vel=v, limb=stick(t, l, v, style, rng).astype(int) if len(ev) else l, bpm=bpm)


def single(rng, sec, style):
    """One pad over and over, sometimes with the kick under it."""
    l = int(rng.choice(6, p=[.2, .16, .16, .16, .16, .16])); bpm = rng.uniform(55, 150); step = float(rng.choice([.25, .5, 1, 2], p=[.1, .35, .4, .15])); step = max(step, .14 * bpm / 60); n = int(sec * bpm / 60 / step); v = rng.uniform(.45, .95)
    ev = [(i * step, l, v) for i in range(n) if rng.random() > .04]
    if l != K and rng.random() < .3: ev += [(float(i), K, .8) for i in range(int(sec * bpm / 60))]
    return _pack(ev, bpm, rng, style)


def beat(rng, sec, style):
    """What everybody plays first: hat, kick on one and three, snare on two and four."""
    bpm = rng.uniform(60, 145); bars = int(sec * bpm / 240) + 1; hs = float(rng.choice([1, .5, .5, .25], p=[.25, .35, .3, .1])) if bpm < 105 else float(rng.choice([1, .5])); ev = []; ks = [0, 2] if rng.random() < .4 else sorted(rng.choice([0, .5, 1.5, 2, 2.5, 3.5, 2.75], int(rng.integers(2, 5)), replace=False)); fill = int(rng.choice([2, 4, 8])); top = H if rng.random() < .8 else C
    for b in range(bars):
        o = b * 4; isf = b % fill == fill - 1 and rng.random() < .7; end = 4 if not isf else float(rng.choice([2, 3]))
        for i in range(int(end / hs)): ev.append((o + i * hs, top, .7 if i * hs % 1 == 0 else .5))
        for k in ks:
            if k < end: ev.append((o + k, K, .85))
        for x in (1, 3):
            if x < end: ev.append((o + x, S, .85))
        if isf:
            st = float(rng.choice([.5, .25] if bpm < 115 else [.5])); m = int((4 - end) / st); path = np.sort(rng.choice([S, T, F], m)) if rng.random() < .7 else rng.choice([S, T, F], m); path = np.where(path == S, S, path); ev += [(o + end + i * st, int(path[i]), .8) for i in range(m)]
        if b and (b % fill == 0) and rng.random() < .8: ev = [e for e in ev if not (e[1] == H and abs(e[0] - o) < .01)] + [(o, C, .95)]
    return _pack(ev, bpm, rng, style)


def roll(rng, sec, style):
    """Alternating strokes as fast as this player goes, on one pad or walking round the kit."""
    rate = rng.uniform(4, 11.5); bpm = rng.uniform(70, 140); st = bpm / 60 / rate; ev = []; t = 0.
    while t * 60 / bpm < sec:
        n = int(rng.integers(6, 40)); l = int(rng.choice([S, S, T, F, H])); walk = rng.random() < .5; v0, v1 = rng.uniform(.3, .9, 2)
        for i in range(n):
            if walk and i % 4 == 0 and i: l = int(rng.choice([S, T, F]))
            ev.append((t + i * st, l, v0 + (v1 - v0) * i / n))
        t += n * st + rng.uniform(.5, 4)
    ev = [e for e in ev if e[0] * 60 / bpm < sec]; return _pack(ev, bpm, rng, 2)


def kicks(rng, sec, style):
    bpm = rng.uniform(55, 150); pat = [[0, 1, 2, 3], [0, 2], [0, .5, 2, 2.5], [0, 1.5, 2], [0, .5, 1, 1.5, 2, 2.5, 3, 3.5], [0]][int(rng.integers(6))]
    return _pack([(b * 4 + x, K, rng.uniform(.5, 1)) for b in range(int(sec * bpm / 240) + 1) for x in pat if (b * 4 + x) * 60 / bpm < sec], bpm, rng, style)


def game(rng, sec, style):
    """Random notes on the grid with the rules of the game's charts: at most two hands at once, nothing a player could not reach."""
    diff = str(rng.choice(list(PADS))); pads = [p for p in PADS[diff] if p != K]; bpm = rng.uniform(70, 160); grid = {'beginner': 1, 'easy': .5, 'medium': .5, 'hard': .25, 'expert': .25}[diff]
    if grid == .25 and bpm > 130: grid = .5
    dens = {'beginner': .55, 'easy': .5, 'medium': .7, 'hard': .55, 'expert': .75}[diff] * rng.uniform(.7, 1.2); n = int(sec * bpm / 60 / grid); ev = []; motif = [(rng.random() < dens, int(rng.choice(pads)), rng.random() < .16, int(rng.choice(pads)), rng.random() < .28) for _ in range(int(4 / grid))]
    for i in range(n):
        if i % (len(motif) * 4) == 0 and i: motif = [m if rng.random() < .5 else (rng.random() < dens, int(rng.choice(pads)), rng.random() < .16, int(rng.choice(pads)), rng.random() < .28) for m in motif]
        a, p, two, p2, k = motif[i % len(motif)]; acc = .9 if i % int(1 / grid) == 0 else .6
        if a: ev.append((i * grid, p, acc))
        if a and two and p2 != p: ev.append((i * grid, p2, acc))
        if k: ev.append((i * grid, K, .85))
    return _pack(ev, bpm, rng, style)


def soundcheck(rng, sec, style):
    """Each pad in turn, a few steady hits, a breath, the next one."""
    bpm = rng.uniform(75, 120); n = int(rng.choice([4, 6, 8])); ev = []; b = 0.
    order = rng.permutation(6) if rng.random() < .3 else np.array([S, H, T, C, F, K])
    k = int(rng.integers(6))
    while b * 60 / bpm < sec:
        for i in range(n): ev.append((b + i, int(order[k % 6]), .8))
        b += n + float(rng.choice([1, 2, 4])); k += 1
    return _pack([e for e in ev if e[0] * 60 / bpm < sec], bpm, rng, style)


KIND = dict(single=(single, .16), beat=(beat, .28), roll=(roll, .09), kicks=(kicks, .09), game=(game, .28), soundcheck=(soundcheck, .10))


def make(rng, sec, style):
    k = list(KIND); w = np.array([KIND[n][1] for n in k]); n = str(rng.choice(k, p=w / w.sum())); p = KIND[n][0](rng, sec, style); m = p['t'] < sec; p.update({q: p[q][m] for q in ('t', 'lane', 'vel', 'limb')}); p['id'] = n; p['drummer'] = 0; return p


def simplify(p, rng, player):
    """A drummer's take as this player would mime it: fewer ghosts, sometimes fewer pads, no tiny doubles."""
    t, l, v, h = p['t'], p['lane'], p['vel'], p['limb']; keep = h >= 0
    if rng.random() < .75: keep &= ~((l < 5) & (v < rng.uniform(.2, .5) * (1.15 - player.skill * .6)))
    if rng.random() < .4 * (1.3 - player.skill):   # leaves out what falls between the eighths
        b = 60 / p['bpm'] / 2; f = np.abs(t / b - np.round(t / b)) * b; keep &= (f < .045) | (l == 5) | (l == 6)
    if rng.random() < .3:
        d = PADS[str(rng.choice(['beginner', 'easy', 'medium']))]; m = {T: S if rng.random() < .5 else F, F: S, C: H}; l = np.array([x if (x in d or x > 5) else (m.get(x, S) if m.get(x, S) in d else S) for x in l], int)
    return {**p, 't': t[keep], 'lane': l[keep], 'vel': v[keep], 'limb': h[keep]}
