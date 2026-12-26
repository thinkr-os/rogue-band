"""python baseline.py <events.json> <clips.npz> [<clips.npz>...] : F1 of the signal-processing scores at their best threshold, same rules as train.test()."""
import sys, os, json, numpy as np
from score import match, NAMES
E = json.load(open(sys.argv[1])); ths = np.arange(.1, 1.25, .05); sets = dict(kick=(1, ['kick'], []), snare=(2, ['snare', 'clap'], []), hats=(3, ['hat', 'ohat', 'ride'], []))
def merge(l):
    o = []
    for t in sorted(l):
        if not o or t - o[-1] > .03: o.append(t)
    return o
for g, (col, names, _) in sets.items():
    a = np.zeros((len(ths), 3)); er = []
    for p in sys.argv[2:]:
        z = np.load(p); ev, ok = z['ev'], z['ok']; ks = [NAMES.index(n) for n in names]; base = os.path.basename(p)[:-4]
        for i in range(len(ok)):
            if not ok[i, ks].all(): continue
            e = ev[ev[:, 0] == i]; s = np.isin(e[:, 2], ks); ref = merge(e[s & (e[:, 3] >= 0), 1]); ign = list(e[s & (e[:, 3] < 0), 1]); q = E[f'{base}-{i:04d}.wav']
            for j, th in enumerate(ths): tp, fp, fn, x = match([v[0] for v in q if v[col] >= th], ref, .03, ign); a[j] += (tp, fp, fn); er += x if j == 6 else []
    f = 2 * a[:, 0] / (2 * a[:, 0] + a[:, 1] + a[:, 2]); j = int(f.argmax()); tp, fp, fn = a[j]; print(g, 'F1', round(f[j], 3), 'threshold', round(ths[j], 2), 'precision', round(tp / (tp + fp), 3), 'recall', round(tp / (tp + fn), 3), 'hits', int(tp + fn), 'timing sd', round(1000 * np.std(er), 1), 'ms')
