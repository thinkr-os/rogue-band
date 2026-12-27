"""Training streams from rendered films as the REAL tracker saw them (tools/drums/track.mjs). The simulator's model of the tracker's mistakes is milder than the mistakes themselves, so these are mixed in.
Films are few: each is used several times, also mirrored, a little faster or slower, and with pictures missing. Training films only ever come from the simulator's train split."""
import glob, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from data import ROOT, pack
from clips import Set, thin
from features import HOME, features
from guard import wait
SIM = os.path.join(ROOT, 'test/out/drums/sim'); SWAP = [0] + [i + (1 if i % 2 else -1) for i in range(1, 17)]


def tracked(folder, tracks='j'):
    """drumsim.films with `move` = what the eyes REPORTED about the camera (f['said'] False for tracks of an older tracker that said nothing: then zeros). tracks: folder of the .joints inside the set; a new tracker gets a new one."""
    sys.path.insert(0, os.path.join(ROOT, 'tools/drums/sim')); from drumsim.films import films, joints
    d = os.path.join(folder, tracks)
    for f in films(folder, d):
        p = os.path.join(d, f['name'] + '.joints'); h = joints(p)[0]; n = len(f['t']); f['said'] = bool(h.get('move')); f['filmed_move'] = f['move']; f['move'] = np.zeros((n, 3), 'f4')
        if f['said']:
            with open(p, 'rb') as g: b = g.read()
            f['move'] = np.frombuffer(b, '<f4', n * 3, 8 + int.from_bytes(b[4:8], 'little') + 12 * n + n * 51 * 4).reshape(n, 3).copy()
        yield f


def mirror(kp, hits, move, aspect, tip):
    """The same film of a player with the other hand in front. Lanes stay: a left-hander's kit is turned round too."""
    k = kp[:, SWAP].copy(); k[..., 0] = aspect - k[..., 0]; h = hits.copy(); a = h[:, 1]; h[:, 1] = np.where(a == 0, 1, np.where(a == 1, 0, a)); m = move.copy(); m[:, 0] *= -1; e = tip[:, ::-1].copy(); e[..., 0] = np.where(e[..., 2] > 0, aspect - e[..., 0], 0); return k, h, m, e


def pads(W, t, hits, lefty):
    """Where the pads seem to hang, from the hits; for a pad never hit, the usual place moved like the others. (2,5,2)"""
    home = HOME * ([-1, 1] if lefty else [1, 1]); P = np.full((5, 2), np.nan)
    for l in range(5):
        h = hits[(hits[:, 2] == l) & (hits[:, 1] < 2)]
        if len(h): P[l] = np.median([W[int(x[1])][min(np.searchsorted(t, x[4]), len(t) - 1)] for x in h], 0)
    d = np.nanmean(P - home, 0) if not np.isnan(P).all() else np.zeros(2); return np.broadcast_to(np.where(np.isnan(P), home + d, P), (2, 5, 2))


def real(folders, copies=1, seed=0, seconds=15., tracks='j'):
    """→ (Set, versions of the tracker). copies = 1: as they are (for scoring); more: training, each copy different and cut into pieces like the simulated clips."""
    S = Set(); nets = set(); n = 0; J = []
    for folder in folders:
        for i, f in enumerate(tracked(os.path.join(SIM, folder), tracks)):
            wait(); m = f['meta']; c = m['camera']; p = m['player']; A = m['w'] / m['h']; H0 = pack(f['hits']); H0 = np.concatenate([np.zeros((len(H0), 1)), H0], 1); nets.add(str(f['net'])); n += 1
            if copies > 1 and m.get('split', 'train') != 'train': raise ValueError(f'{f["name"]} is not a training film')
            for j in range(copies):
                rng = np.random.default_rng([seed, i, j]); go = copies > 1; ok = f['ok'] > 0; kp, t, H, mv, tp, lefty = f['kp'], f['t'], H0.copy(), f['move'], f['tip'], bool(p['lefty']); at = np.cumsum(mv, 0)
                if go and j % 2: kp, H, mv, tp = mirror(kp, H, mv, A, tp); lefty = not lefty; at = np.cumsum(mv, 0)
                k = np.flatnonzero(ok & (thin(rng, t) if go else True))
                if go:      # few people are on film: give each copy a slightly different body, and joints that sit elsewhere on it and wander, so that nobody is learned by heart
                    s_ = float(np.median(np.linalg.norm((kp[:, 1, :2] + kp[:, 2, :2] - kp[:, 9, :2] - kp[:, 10, :2]) / 2, axis=1))); kp = kp.copy(); mid = kp[:, 9:11, :2].mean(1, keepdims=True); z_ = rng.uniform(.9, 1.1, 2); kp[..., :2] = mid + (kp[..., :2] - mid) * z_ + rng.normal(0, .04 * s_, (17, 2)) + rng.normal(0, .004 * s_, kp[..., :2].shape)
                    tp = tp.copy(); tp[..., :2] = mid + (tp[..., :2] - mid) * z_
                    if rng.random() < .25: tp[..., 2] = 0      # and now and then the stick is not seen at all
                if len(k) < 60: continue
                g = rng.uniform(.88, 1.14) if go else 1.; T = t[k] * g; H[:, 4:6] *= g; H[:, 3] *= g; h = H; V = np.zeros((len(k), 3), 'f4')
                if mv.any(): V = np.diff(at[k], axis=0, prepend=at[k][:1]).astype('f4')      # as the eyes reported it, over the pictures left out too
                meta = dict(fps=m['fps'], view=c['view'], lefty=lefty, pose=p['pose'], kick=p['kick'], tap=p['tap'], aspect=A, sections=[(q, a * g, b * g) for q, a, b in f['sections']], gestures=[])
                J.append((kp[k], T, V, h, meta, rng, tp[k]))
    J.sort(key=lambda x: len(x[1]))
    for o in range(0, len(J), 160):      # many clips of about one length at once
        wait(); B = J[o:o + 160]; X = max(len(b[1]) for b in B); fill = lambda q: np.stack([np.concatenate([b[q], np.repeat(b[q][-1:], X - len(b[1]), 0)]) for b in B]); F, Y, W, _, _, O = features(fill(0), fill(1), [b[4]['aspect'] for b in B], fill(2), fill(6))
        for i, (_, T, _, h, meta, rng, _) in enumerate(B):
            m = len(T); P = pads(W[i, :, :m], T, h, meta['lefty'])
            for u in np.arange(T[0], T[-1] - 4, seconds) if copies > 1 else [T[0]]:
                a, b = np.searchsorted(T, [u, u + seconds if copies > 1 else T[-1] + 1])
                if b - a < 60: continue
                S.add(None, T[a:b], h[(h[:, 4] > T[a] - .1) & (h[:, 4] < T[b - 1] + .1)], meta, P, rng, ready=(F[i, :, a:b], Y[i, :, a:b], W[i, :, a:b], O[i, :, a:b] * 0))
    return S, sorted(nets), n


if __name__ == '__main__':
    import time; t = time.time(); S, v, n = real(['train1'], 8); print(n, 'films', len(S.clips), 'clips', sum(len(x['x']) for x in S.hands), 'hand pictures', v, f'{time.time() - t:.0f} s')
