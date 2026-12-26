"""Scores what trial.mjs wrote, side by side. python test/drums-eyes/trial.py <folder with the films' .npz> <folder> [<folder> ...]   (simulated)
place: distance to the truth in cm after taking out each film's constant offset; speed: error of the speed, body lengths per second; both at 50 and 90 %. Only joints inside the picture, in pictures where the player was seen."""
import sys, os, json, glob, numpy as np
G = dict(shoulder=(1, 2), elbow=(3, 4), wrist=(5, 6), hand=(7, 8), hip=(9, 10), knee=(11, 12), ankle=(13, 14), toe=(15, 16)); R = {}
for d in sys.argv[2:]:
    P = {g: ([], []) for g in G}; seen = []; low = []
    for f in sorted(glob.glob(d + '/*.json')):
        n = os.path.basename(f)[:-5]; z = np.load(f'{sys.argv[1]}/{n}.npz'); m = json.load(open(f'{sys.argv[1]}/{n}.json')); q = json.load(open(f)); a = np.array(q['rows']); k0 = int(round(q['start'] * m['fps'])); T = z['true']; N = min(len(a), len(T) - k0); I = np.arange(N) + k0; ok = a[:N, 0] > 0; kp = a[:N, 2:].reshape(N, 17, 3)[..., :2]; dt = np.diff(z['t'][I]).clip(.004, .2); asp = m['w'] / m['h']; body = np.median(np.linalg.norm((T[:, 1] + T[:, 2] - T[:, 9] - T[:, 10]) / 2, axis=1)); seen.append(ok.mean()); low.append((round(float(ok.mean()), 2), n[-4:], round(float(np.median(a[:, 1])), 2)))
        for g, J in G.items():
            for j in J:
                t = T[I, j]; ins = ok & (t[:, 0] > .02) & (t[:, 0] < asp - .02) & (t[:, 1] > .02) & (t[:, 1] < .97)
                if ins.sum() < 20: continue
                e = kp[:, j] - t; e = np.linalg.norm(e - np.median(e[ins], 0), axis=1)[ins] / body * 50; v = np.linalg.norm(np.diff(kp[:, j] - t, axis=0), axis=1) / dt / body; P[g][0].extend(e); P[g][1].extend(v[ins[1:] & ins[:-1]])
    print(f'{os.path.basename(d):16} seen {np.mean(seen) * 100:5.1f} %  worst films (seen, name, score):', sorted(low)[:4]); R[d] = P
for g in G:
    print(g)
    for d, P in R.items(): print(f'  {os.path.basename(d):16} place', *(f'{x:5.2f}' for x in np.percentile(P[g][0], [50, 90])), '  speed', *(f'{x:5.2f}' for x in np.percentile(P[g][1], [50, 90])))
