"""Which mean of body network and close look is best, joint by joint? python test/drums-eyes/mix.py <folder with the films' .npz> <folder with mix.mjs's .json, named like the films> (left and right together; everything simulated)
place: distance to the truth after taking out each film's constant offset, in cm (50, 90 %). speed: error of the joint's speed, in body lengths per second (50, 90 %)."""
import sys, os, json, glob, numpy as np
films, folder = sys.argv[1:3]; G = dict(wrist=(5, 6), hand=(7, 8), ankle=(13, 14), toe=(15, 16)); W = (0, .25, .4, .5, .6, .75, 1); A = {(g, w): ([], []) for g in G for w in W}; far = {g: [] for g in G}; conf = {g: [] for g in G}
for f in sorted(glob.glob(folder + '/*.json')):
    n = os.path.basename(f)[:-5]; z = np.load(f'{films}/{n}.npz'); m = json.load(open(f'{films}/{n}.json')); q = json.load(open(f)); R = q['rows']; k0 = int(round(q['start'] * m['fps'])); T = z['true']; tt = z['t']; body = np.median(np.linalg.norm((T[:, 1] + T[:, 2] - T[:, 9] - T[:, 10]) / 2, axis=1)); ok = np.array([r['ok'] for r in R]); S = np.array([r['S'] for r in R]); N = min(len(R), len(T) - k0); I = np.arange(N) + k0; dt = np.diff(tt[I]).clip(.004, .2); asp = m['w'] / m['h']
    for g, J in G.items():
        for j in J:
            a = np.array([r['r'][str(j)] for r in R])[:N]; t = T[I, j]; ins = ok[:N] & (t[:, 0] > .02) & (t[:, 0] < asp - .02) & (t[:, 1] > .02) & (t[:, 1] < .97) & (a[:, 5] > .1); d = np.linalg.norm(a[:, :2] - a[:, 3:5], axis=1); same = d < .24 * S[:N]; far[g].append((~same[ins]).mean() if ins.any() else 0)
            if ins.sum() < 30: continue
            for w in W:
                ww = np.where(same, w, 1.)[:, None]; p = a[:, :2] * (1 - ww) + a[:, 3:5] * ww; e = p - t; e = np.linalg.norm(e - np.median(e[ins], 0), axis=1)[ins] / body * 50; v = np.linalg.norm(np.diff(p, axis=0) - np.diff(t, axis=0), axis=1) / dt / body; A[g, w][0].extend(e); A[g, w][1].extend(v[ins[1:] & ins[:-1]])
for g in G:
    print(f'{g}: the two disagree in {np.mean(far[g]) * 100:.1f} % of pictures')
    for w in W:
        if A[g, w][0]: print(f'  weight of the close look {w:4}: place', *np.percentile(A[g, w][0], [50, 90]).round(2), ' speed', *np.percentile(A[g, w][1], [50, 90]).round(2))
