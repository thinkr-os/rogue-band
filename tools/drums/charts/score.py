"""Picks hits from the network's curves and scores them against the truth. The picker here is the one in src/drums/chart/ears.js."""
import numpy as np
from front import FPS
NAMES = ['kick', 'snare', 'clap', 'hat', 'ohat', 'tom', 'floor', 'crash', 'ride', 'perc', 'bass']
def pick(p, off, th, gap=2):
    """p [T] probability of one class -> list of (seconds, p, frame)"""
    T = len(p); q = np.pad(p, 2); m = (p >= th) & (p >= q[1:-3]) & (p > q[3:-1]) & (p >= q[:-4]) & (p >= q[4:]); o = []
    for i in np.flatnonzero(m): o.append(((i + float(np.clip(off[i], -1.5, 1.5))) / FPS, float(p[i]), int(i)))
    return o
def match(est, ref, tol, ign=()):
    """greedy one-to-one, nearest first. est, ref sorted seconds -> tp, fp, fn, errors"""
    c = []; j = 0; est = np.asarray(est); ref = np.asarray(ref)
    for i, r in enumerate(ref):
        a, b = np.searchsorted(est, [r - tol, r + tol])
        for k in range(a, b): c.append((abs(est[k] - r), i, k))
    c.sort(); R = set(); E = {}; 
    for d, i, k in c:
        if i in R or k in E: continue
        R.add(i); E[k] = i
    ex = [k for k in range(len(est)) if k not in E and not any(abs(est[k] - g) < tol for g in ign)]; return len(R), len(ex), len(ref) - len(R), [est[k] - ref[i] for k, i in E.items()]
GROUPS = dict(kick=['kick'], snare=['snare', 'clap'], hats=['hat', 'ohat', 'ride'], toms=['tom', 'floor'], crash=['crash'], perc=['perc'], **{n: [n] for n in ('snareonly', 'clap', 'hat', 'ohat', 'ride', 'tom', 'floor', 'bass')})
GROUPS['snareonly'] = ['snare']
