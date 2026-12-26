"""Is the tracker's error model in drumsim/camera.py like the real tracker's error on the simulated films? Prints both side by side. python test/drums-sim-noise.py <films> <joints> [<films> <joints> ...] [--fit]
--fit adjusts the model until its numbers match the real tracker's and writes tools/drums/sim/drumsim/noise.json (use training films). Do it again whenever the tracker's network changes."""
import sys, os, json, copy, importlib.util; H = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.join(H, '../tools/drums/sim'))
import numpy as np
from types import SimpleNamespace as NS
import drumsim.camera as C
sp = importlib.util.spec_from_file_location('trk', os.path.join(H, 'drums-sim-tracker.py')); trk = importlib.util.module_from_spec(sp); sp.loader.exec_module(trk)
G = dict(nose=[0], sh=[1, 2], el=[3, 4], wr=[5, 6], ha=[7, 8], hip=[9, 10], kn=[11, 12], an=[13, 14], toe=[15, 16]); BINS = [0, .01, .03, .07, .15, 9]


def stats(films):
    """films: list of (kp, true, blur, body, inside). Everything in units of shoulder-to-hip length."""
    out = {}
    for g, js in G.items():
        off, who, lev, eps, ac, af, og, far, n = [], [], [], [], [], [], [], 0, 0
        for kp, T, bl, body, ins, dt in films:
            for j in js:
                m = ins[:, j]; u = (T[:, j, 1] > 1.03) | (T[:, j, 1] < -.03); og.append(np.stack([kp[u, j, 2], np.abs(kp[u, j, 1] - np.clip(T[u, j, 1], 0, 1))], 1))
                if m.mean() < .6: continue
                e = (kp[:, j, :2] - T[:, j]) / body; o = np.median(e[m], 0); off.append(o); who.append(j); r = e - o; b = bl[:, j] / body; s = np.linalg.norm(b, axis=1); lev.append(np.median(np.abs(r[m]))); q = m[1:] & m[:-1] & (s[1:] < .05); x = np.clip(r, -.3, .3)
                if q.sum() > 30: ac.append((x[1:][q] * x[:-1][q]).sum() / max((x[1:][q] ** 2).sum(), 1e-9))
                q = m[1:] & m[:-1] & (s[1:] > .03)
                if q.sum() > 15: af.append((x[1:][q] * x[:-1][q]).sum() / max((x[1:][q] ** 2).sum(), 1e-9))
                far += (np.linalg.norm(r[m], axis=1) > .3).sum(); n += m.sum(); d = b / np.maximum(s, 1e-6)[:, None]; eps.append(np.stack([s, (r * d).sum(1), r[:, 0] * d[:, 1] - r[:, 1] * d[:, 0], kp[:, j, 2]], 1)[m])
        A = np.concatenate(eps); k = np.digitize(A[:, 0], BINS) - 1; row = lambda f: [f(A[k == i]) if (k == i).sum() > 60 else np.nan for i in range(5)]
        off, who = np.array(off), np.array(who); bias = {j: np.median(off[who == j], 0) if (who == j).any() else np.zeros(2) for j in js}
        out[g] = dict(bias=bias, offset=float(1.48 * np.median(np.abs(np.concatenate([off[who == j] - bias[j] for j in js])))) if len(off) else np.nan, across=float(np.std(np.log(np.array(lev) + 1e-5))), ac=float(np.median(ac)) if ac else np.nan, af=float(np.median(af)) if af else np.nan, out=np.concatenate(og), far=float(far / max(n, 1)), along=row(lambda a: 1.48 * np.median(np.abs(a[:, 1]))), perp=row(lambda a: 1.48 * np.median(np.abs(a[:, 2]))), p95=row(lambda a: np.percentile(np.hypot(a[:, 1], a[:, 2]), 95)), lag=row(lambda a: np.median(a[:, 1]) / np.median(a[:, 0])), conf=row(lambda a: np.median(a[:, 3])), clow=row(lambda a: np.percentile(a[:, 3], 5)))
    return out


def fit(a, model, films, net, rounds=7):
    """Each number of the model is moved by how far its own effect is off, a few times over."""
    N = copy.deepcopy(C.NOISE); L = lambda p: np.log(np.clip(p, .02, .9985) / (1 - np.clip(p, .02, .9985))); ok = lambda *v: all(np.isfinite(x) and x > 0 for x in v); pull = lambda x, y, lo=.55, hi=1.8, e=.8: float(np.clip((x / y) ** e, lo, hi)) if ok(x, y) else 1.
    N['bias'] = np.zeros((17, 2))
    for g, js in G.items():
        for j in js: N['bias'][j] = a[g]['bias'][j]
    for _ in range(rounds):
        b = model(N, _)
        for g in G:
            x, y = a[g], b[g]; N['offset'][g] = float(np.clip(N['offset'][g] * pull(x['offset'], y['offset']), .004, .25))
            r = pull(np.nanmean([x['along'][0], x['perp'][0]]), np.nanmean([y['along'][0], y['perp'][0]])); N['pose'][g] = min(N['pose'][g] * r, .2); N['slow'][g] = min(N['slow'][g] * r, .2)
            if ok(1 - x['ac'], 1 - y['ac']): N['white'][g] = float(np.clip(N['white'][g] * r * pull(1 - x['ac'], 1 - y['ac'], .6, 1.6, .5), .0005, .03))
            q = [pull(x[k][i], y[k][i]) for k in ('along', 'perp') for i in (1, 2, 3) if ok(x[k][i], y[k][i])]; N['blur'][g] = float(np.clip(N['blur'][g] * (np.mean(q) / max(r, .3) ** .5 if q else 1), .01, 1.2))
            N['conf'][g] = float(np.clip(N['conf'][g] + .8 * (L(x['conf'][0]) - L(y['conf'][0])), -2, 7)); N['confsd'][g] = float(np.clip(N['confsd'][g] * pull(L(x['conf'][0]) - L(x['clow'][0]), L(y['conf'][0]) - L(y['clow'][0])), .05, 3))
            q = [(L(y['conf'][i]) - L(y['conf'][0])) - (L(x['conf'][i]) - L(x['conf'][0])) for i in (1, 2, 3) if ok(x['conf'][i], y['conf'][i])]; N['confblur'][g] = float(np.clip(N['confblur'][g] + (.8 * np.mean(q) if q else 0), 0, 5))
            if len(x['out']) > 200: N['confout'][g] = float(np.clip(N['confout'][g] - .8 * (L(np.median(x['out'][:, 0])) - L(np.median(y['out'][:, 0]))), -3, 7))
        N['lost']['rate'] = float(np.clip(N['lost']['rate'] * pull(a['wr']['far'] + .0005, b['wr']['far'] + .0005), .05, 8)); N['tau'] = float(np.clip(N['tau'] * pull(1 - b['wr']['ac'], 1 - a['wr']['ac'], .7, 1.5, .5), .2, 2.5))
    out = {k: (v.round(4).tolist() if isinstance(v, np.ndarray) else v) for k, v in N.items()}; json.dump(dict(about="fitted by test/drums-sim-noise.py --fit to the game's tracker on simulated training films", net=net, films=films, noise=out), open(C._FIT, 'w'), indent=1); print('written', C._FIT, 'net', net, films, 'films'); return N


def main():
    A = [x for x in sys.argv[1:] if not x.startswith('--')]; real, cams, skipped = [], [], []; net = set()
    for d, j in zip(A[::2], A[1::2]):
        net |= {trk.joints(os.path.join(j, f))[0]['net'] for f in os.listdir(j) if f.endswith('.joints')}
        for n, m, z, kp, ok in trk.load(d, j):
            if m.get('fault') or np.mean(ok > .5) < .9: skipped.append(n); continue      # a wrong picture, or a player who is hardly ever found: there `ok` speaks, not the joints
            T = z['true'].astype(float); tm = z['shown'] if 'shown' in z else z['t']; e = m['camera']['exposure']; i = np.flatnonzero((np.diff(tm, prepend=-9) > 1e-4) & (ok > .5)); T, tm, kp = T[i], tm[i], kp[i]
            if len(T) < 60: continue
            v = np.gradient(T, tm, axis=0); bl = v * e; body = float(np.median(np.linalg.norm((T[:, 1] + T[:, 2]) / 2 - (T[:, 9] + T[:, 10]) / 2, axis=1))); asp = m['w'] / m['h']; ins = (T[..., 0] > .02) & (T[..., 0] < asp - .02) & (T[..., 1] > .02) & (T[..., 1] < .98); real.append((kp, T, bl, body, ins, tm))
            cam = NS(aspect=asp, light=m['camera']['light'], exposure=e, fps=m['fps']); cams.append(cam)
    def model(N, k=0): return stats([(C.track(np.random.default_rng([k, i]), c, T, bl, None, N).astype(float), T, bl, body, ins, tm) for i, (c, (_, T, bl, body, ins, tm)) in enumerate(zip(cams, real))])
    print('left out:', skipped); a = stats(real); N = fit(a, model, len(real), sorted(net)) if '--fit' in sys.argv else C.NOISE; b = model(N, 99); f = lambda r: ' '.join('  -  ' if np.isnan(x) else f'{x:5.3f}' for x in r); print(f'{len(real)} films. First line of each pair: real tracker, second: model. Columns = how far the joint moved during the exposure: ' + ', '.join(f'<{x}' for x in BINS[1:5]) + ', more (all in shoulder-to-hip lengths)')
    for g in G:
        for w, s in (('real ', a[g]), ('model', b[g])): print(f"{g:5s}{w} offset {s['offset']:.3f} spread {s['across']:.2f} memory {s['ac']:.2f}/{s['af']:.2f} far {100 * s['far']:.2f}% | along {f(s['along'])} | across {f(s['perp'])} | 95% {f(s['p95'])} | lag {f(s['lag'])} | conf {f(s['conf'])} low {f(s['clow'])}" + (f" | off the picture ({len(s['out'])} frames): conf {np.median(s['out'][:, 0]):.2f}, 95% {np.percentile(s['out'][:, 0], 95):.2f}, {np.median(s['out'][:, 1]):.2f} from the edge" if len(s['out']) > 60 else ''))


if __name__ == '__main__': main()
