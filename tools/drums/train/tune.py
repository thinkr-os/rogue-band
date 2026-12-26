"""python tools/drums/train/tune.py <run> [--shards 3]      Looks for the best thresholds on the VALIDATION split (never on test): `on`, and `calm` = how much more certainty the first hit after a pause needs. Simulated players, and the val1 films with the real tracker."""
import argparse, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np, torch
from multiprocessing import Pool
from data import ROOT, idle
from score import Tally, together, quiet
from guard import wait
OUT = os.path.join(ROOT, 'test/out/drums/strike')


def job(a):
    C, sets = a; idle(); R = []
    for on, calm in sets:
        T = {'hands': Tally(), 'kick': Tally()}
        for c, o in C:
            wait(); d = together(c['t'], o, on, calm); h = c['hits']; q = quiet(c['meta'], c['t'][0], c['t'][-1])
            for k, n, code in ((0, 'hands', 0), (1, 'hands', 1), (2, 'kick', 2)): T[n].add(d[k], h[h[:, 1] == code], q)
        R.append(T)
    return R


def outs(run, S, know):
    from export import net_of; from train import outputs
    o = {w: outputs(net_of(torch.load(os.path.join(OUT, 'runs', f'{run}-{w}.pt'), weights_only=False)), S, w, know=know) for w in ('hand', 'foot')}; C = [[None] * 3 for _ in S.clips]
    for x, y in zip(S.hands, o['hand']): C[x['clip']][x['side']] = y
    for x, y in zip(S.feet, o['foot']):
        if x['code'] == 2: C[x['clip']][2] = y
    return [(c, o) for c, o in zip(S.clips, C)]


if __name__ == '__main__':
    A = argparse.ArgumentParser(); A.add_argument('run'); A.add_argument('--shards', type=int, default=3); A.add_argument('--on', type=float, nargs='*', default=[.35, .45, .55]); A.add_argument('--calm', type=float, nargs='*', default=[0., .25, .4]); A.add_argument('--tracks', default='j'); a = A.parse_args(); idle(); torch.set_num_threads(2)
    from clips import cached; from real import real
    sets = [((o, o), c) for o in a.on for c in a.calm]
    with Pool(2) as pool:
        for name, S, know in (('simulated', cached(os.path.join(OUT, os.environ.get('STRIKE_DATA', 'data')), 'validation', a.shards, 2), True), ('films val1', real(['val1'], tracks=a.tracks)[0], False), ('films moveval1', real(['moveval1'], tracks=a.tracks)[0], False)):
            C = outs(a.run, S, know); R = pool.map(job, [(C, sets[i::2]) for i in range(2)]); print('==', name, len(C), 'clips')
            for i, (o, c) in enumerate(sets):
                T = R[i % 2][i // 2]; h, k = T['hands'], T['kick']; print(f'on {o[0]:.2f} calm {c:.2f} | hands F1 {h.f1:.3f} P {h.tp / max(1, h.tp + h.fp):.3f} R {h.tp / max(1, h.tp + h.fn):.3f} idle {2 * h.idlef / max(1e-9, h.idle / 60):.2f} | kick F1 {k.f1:.3f} P {k.tp / max(1, k.tp + k.fp):.3f} R {k.tp / max(1, k.tp + k.fn):.3f} idle {k.idlef / max(1e-9, k.idle / 60):.2f}', flush=True)
