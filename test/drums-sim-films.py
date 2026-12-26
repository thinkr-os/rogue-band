"""Are filmed sets whole and is their clock right? python test/drums-sim-films.py [set ...]      Exit code 1 when something is off."""
import sys, os, json, glob, collections; H = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.join(H, '../tools/drums/sim'))
import numpy as np
from drumsim.films import films
S = os.path.join(H, '../test/out/drums/sim'); sets = sys.argv[1:] or ['train1', 'val1', 'test1']; ok = True; who = {}; where = {}; dr = {}
def check(n, v, t=''):
    global ok; ok &= bool(v); print('ok  ' if v else 'FAIL', n, t)
for s in sets:
    d = os.path.join(S, s); J = [json.load(open(p, encoding='utf8')) for p in sorted(glob.glob(d + '/*.json'))]; have = [m for m in J if os.path.exists(os.path.join(d, m['video']))]
    sec = sum(m['seconds'] for m in have); drum = sum(b - a for m in have for k, a, b in m['sections'] if k == 'drum'); who[s] = {m['person'] for m in have}; where[s] = {m['room'] for m in have}; c = lambda f: dict(sorted(collections.Counter(f(m) for m in have).items(), key=lambda x: -x[1]))
    check(f'{s}: every clip filmed', len(have) == len(J) and J, f'{len(have)} of {len(J)}, {sec / 60:.1f} min, {sum(m["frames"] for m in have)} pictures, not drumming {1 - drum / max(sec, 1):.2f}, hits {sum(len(m["hits"]) for m in have)}, lanes {[sum(h["lane"] == l for m in have for h in m["hits"]) for l in range(6)]}'); print('     people', c(lambda m: m['person']), '\n     pose', c(lambda m: m['player']['pose']), 'view', c(lambda m: m['camera']['view']), 'fps', c(lambda m: int(m['fps'])), 'held', c(lambda m: m['player']['held']), 'left-handed', sum(m['player']['lefty'] for m in have), 'backlit', sum(m['camera']['backlit'] for m in have), 'dim', sum(m['camera']['dim'] for m in have))
    F = list(films(d))
    if not F: continue
    e = np.array([np.abs((f['tj'] - f['tj'][0]) / 1000 - (f['t'] - f['t'][0])).max() for f in F]) * 1000; o = np.array([f['t'][0] - f['tj'][0] / 1000 for f in F]) * 1000
    check(f'{s}: the film keeps the pictures\' times', e.max() < 1, f'{len(F)} tracked, worst {e.max():.3f} ms; the labels\' clock is {o.min():.0f}..{o.max():.0f} ms ahead of the film\'s own (films() corrects that)')
    # does the tracked hand stop where the label says? (mixes the tracker's own delay with the label's error)
    D = []
    for f in F:
        for h in f['hits']:
            if h['lane'] > 4 or not h['care'] or h['gap'] < .5 or h['next'] < .35 or h['h'] < .1 or f['meta']['fps'] < 29: continue
            w = np.flatnonzero(np.abs(f['t'] - h['t']) < .09); j = 5 if h['limb'] == 'L' else 6
            if len(w) > 3 and f['true'][w, j, 1].max() < .98: a = f['kp'][w, j, 1]; b = f['true'][w, j, 1]; D.append((f['t'][w[a.argmax()]] - f['t'][w[b.argmax()]]))
    if len(D) > 20: D = np.array(D) * 1000; check(f'{s}: tracked wrists reach the bottom when the true ones do', abs(np.median(D)) < 17, f'median {np.median(D):.1f} ms, middle half {np.percentile(D, 25):.0f}..{np.percentile(D, 75):.0f}, n {len(D)}')
for a in sets:
    for b in sets:
        if a < b: check(f'{a} and {b} share nobody and no room', not who[a] & who[b] and not where[a] & where[b])
sys.exit(0 if ok else 1)
