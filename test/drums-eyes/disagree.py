"""When body network and close look disagree about a joint: who is right, and which rule jumps least? python test/drums-eyes/disagree.py <simulated sets' folder> <folder with mix.mjs's .json>"""
import sys, os, json, glob, numpy as np
S, folder = sys.argv[1:3]; G = dict(wrist=(5, 6), hand=(7, 8), ankle=(13, 14), toe=(15, 16)); D = {g: [] for g in G}; Q = {g: [] for g in G}
SET = {'validation-1': 'val1', 'test-1': 'test1', 'validation-2': 'moveval1', 'train-1': 'train1'}
for f in sorted(glob.glob(folder + '/*.json')):
    n = os.path.basename(f)[:-5]; b = f'{S}/{SET[n[:-5]]}/{n}'; z = np.load(b + '.npz'); m = json.load(open(b + '.json')); q = json.load(open(f)); R = q['rows']; k0 = int(round(q['start'] * m['fps'])); T = z['true']; N = min(len(R), len(T) - k0); asp = m['w'] / m['h']; ok = np.array([r['ok'] for r in R])[:N]
    for g, J in G.items():
        for j in J:
            a = np.array([r['r'][str(j)] for r in R])[:N]; t = T[k0:k0 + N, j]; s = np.array([r['S'] for r in R])[:N]; ins = ok & (t[:, 0] > .02) & (t[:, 0] < asp - .02) & (t[:, 1] > .02) & (t[:, 1] < .97) & (s > 0)
            if ins.sum() < 20: continue
            s = np.median(s[ins]); Q[g].append((a, t, s, ins)); d = np.linalg.norm(a[:, :2] - a[:, 3:5], axis=1) / s; D[g].append(np.c_[d, np.linalg.norm(a[:, :2] - t, axis=1) / s, np.linalg.norm(a[:, 3:5] - t, axis=1) / s, a[:, 2], a[:, 5]][ins])
for g in G:
    d = np.concatenate(D[g]); print(g)
    for lo, hi in ((0, .06), (.06, .12), (.12, .18), (.18, .24), (.24, .35), (.35, 9)): w = (d[:, 0] >= lo) & (d[:, 0] < hi); w.sum() > 5 and print(f'  apart {lo:.2f}..{hi:.2f}: {w.mean() * 100:5.1f} % | error body {np.median(d[w, 1]):.2f}, close look {np.median(d[w, 2]):.2f} | body nearer {(d[w, 1] < d[w, 2]).mean() * 100:.0f} %')
def rule(name, f):
    out = []
    for g in G:
        J = n = 0; E = []
        for a, t, s, ins in Q[g]:
            d = np.linalg.norm(a[:, :2] - a[:, 3:5], axis=1) / s; m = f(d, a[:, 2], a[:, 5], .7 if g in ('wrist', 'hand') else .45)[:, None]; p = a[:, :2] * (1 - m) + a[:, 3:5] * m; still = np.linalg.norm(np.diff(t, axis=0), axis=1) / s < .02; i = ins[1:] & ins[:-1] & still; J += (np.linalg.norm(np.diff(p - t, axis=0), axis=1)[i] / s > .1).sum(); n += i.sum(); E += list(np.linalg.norm(p - t, axis=1)[ins] / s * 50)
        out.append(f'{g} {J / n * 100:.2f} % {np.percentile(E, 90):.1f} cm')
    print(f'{name:44}', ' | '.join(out))
print('resting joints that jump, and error at 90 %')
old = lambda d, b, c, w: np.where(c > .03, np.where(d < .24, w, np.where(d < .45, 1., 0.)), 0.); rule('now: close look wins when far apart', old); rule('body only', lambda d, b, c, w: 0 * d); fade = lambda a, z: lambda d, b, c, w: np.where(c > .03, w * np.clip((z - d) / (z - a), 0, 1), 0.)
for a, z in ((.24, .2401), (.12, .24), (.12, .36), (.2, .45)): rule(f'body wins when far apart, fading {a}..{z:.2f}', fade(a, z))
rule('the same .12..36 unless body unsure (<.5)', lambda d, b, c, w: np.where(b < .5, old(d, b, c, w), fade(.12, .36)(d, b, c, w)))
