"""How well does move.js see the camera of the simulated moving films? python test/drums-eyes/move-check.py <folder with films> <folder with .joints written by track.mjs>. Everything simulated."""
import sys, os, json, glob, numpy as np
def joints(p):
    b = open(p, 'rb').read(); L = int.from_bytes(b[4:8], 'little'); h = json.loads(b[8:8 + L]); n = h['n']; o = 8 + L; k = np.frombuffer(b, '<f4', n * 51, o + 12 * n).reshape(n, 17, 3)
    return h, np.frombuffer(b, '<f8', n, o), k, np.frombuffer(b, '<f4', n * 3, o + 12 * n + 204 * n).reshape(n, 3) if h.get('move') else None
def steady(kp, mv, asp):
    out = kp.copy(); T = np.zeros(2); k = 1.; c = np.array([asp / 2, .5])
    for i in range(len(kp)): z = 1 + mv[i, 2]; T = T * z + mv[i, :2]; k *= z; out[i, :, :2] = (kp[i, :, :2] - c - T) / k + c
    return out
A = {n: {'as seen': [], 'put back': [], 'camera still': []} for n in ('shoulders', 'ankles', 'wrists')}; err = []; miss = tot = false = quiet = 0
for f in sorted(glob.glob(sys.argv[1] + '/*.npz')):
    n = os.path.basename(f)[:-4]; z = np.load(f); m = json.load(open(f[:-4] + '.json')); h, t, kp, mv = joints(f'{sys.argv[2]}/{n}.joints')
    if mv is None: sys.exit('these .joints have no camera motion: made by an older track.mjs')
    tm = z['move']; asp = m['w'] / m['h']; fast = np.hypot(tm[:, 0], tm[:, 1]) + np.abs(tm[:, 2]) * .5; go = fast > .0008; seen = np.abs(mv).sum(1) > 0; dt = np.diff(z['t'], prepend=z['t'][0] - 1 / m['fps']).clip(.004, .2); body = np.median(np.linalg.norm(z['true'][:, 1] + z['true'][:, 2] - z['true'][:, 9] - z['true'][:, 10], axis=1)) / 2
    near = np.convolve(go, np.ones(25), 'same') > 0; tot += go.sum(); miss += (go & ~seen).sum(); quiet += (~near).sum(); false += (~near & seen).sum(); e = np.hypot(*(mv - tm)[go & seen, :2].T); err += list(e / np.maximum(fast[go & seen], .002)); lab = steady(z['true'], tm, asp); st = steady(kp, mv, asp)
    print(n, f'moving {go.sum()} pictures, seen {(go & seen).sum() / max(1, go.sum()) * 100:.0f} %, false {(~near & seen).sum()} of {(~near).sum()} quiet ones; sum of shift, seen / true:', np.round(np.abs(mv[:, :2]).sum() / max(1e-9, np.abs(tm[:, :2]).sum()), 2), 'ms', h['ms'])
    for g, J in (('shoulders', (1, 2)), ('ankles', (13, 14)), ('wrists', (5, 6))):
        for j in J:
            ins = (z['true'][:, j, 1] < .97) & (z['true'][:, j, 1] > .02) & (z['true'][:, j, 0] > .02) & (z['true'][:, j, 0] < asp - .02); ins[1:] &= ins[:-1]; T = np.diff(lab[:, j], axis=0, prepend=lab[:1, j])
            for name, k in (('as seen', kp), ('put back', st)): v = np.linalg.norm(np.diff(k[:, j, :2], axis=0, prepend=k[:1, j, :2]) - T, axis=1) / dt / body; A[g][name] += list(v[go & ins]); (A[g]['camera still'].extend(v[~near & ins]) if k is kp else None)
print(f'all: camera moving in {tot} pictures, missed {miss / tot * 100:.1f} %, false alarms {false / max(1, quiet) * 100:.2f} % of quiet pictures; shift error, share of the movement (50, 90 %)', np.round(np.percentile(err, [50, 90]), 2))
print('error of joint speed against the truth, body lengths per second (50, 95 %)')
for g, d in A.items(): print(f'  {g:10}', '   '.join(f'{k}: ' + ' '.join(f'{x:.2f}' for x in np.percentile(v, [50, 95])) for k, v in d.items() if len(v)))
