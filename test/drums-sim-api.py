"""Does the joints generator keep its promises (README a)? python test/drums-sim-api.py      Exit code 1 when something is off."""
import sys, os, json, glob, time; H = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.join(H, '../tools/drums/sim'))
import numpy as np, drumsim, jobs
from drumsim import Sim, targets, JOINTS, LANES
ok = True
def check(name, v, text=''):
    global ok; ok &= bool(v); print('ok  ' if v else 'FAIL', name, text)

js = open(os.path.join(H, '../src/drums/joints.js'), encoding='utf8').read(); at = [js.find(f"'{n}'") if f"'{n}'" in js else js.find(n) for n in JOINTS]
check('17 joints in the order of joints.js', len(JOINTS) == 17 and min(at) >= 0 and at == sorted(at))
for split in ('train', 'validation', 'test'):
    a, b = Sim(split, 3).batch(4, 6.), Sim(split, 3).batch(4, 6.); c = Sim(split, 4).batch(4, 6.)
    check(f'{split}: same seed, same clips; other seed, other clips', all(np.array_equal(a[k], b[k]) for k in ('kp', 't', 'true', 'mask')) and a['hits'] == b['hits'] and (a['kp'].shape != c['kp'].shape or not np.allclose(a['kp'], c['kp'])))
A = [Sim(s, 0).batch(1, 2.) for s in ('train', 'validation', 'test')]; check('splits are different streams', not np.allclose(A[0]['kp'][0, :20], A[1]['kp'][0, :20]) and not np.allclose(A[1]['kp'][0, :20], A[2]['kp'][0, :20]))
d = drumsim.DRUMMERS; s = [set(d[k]) for k in ('train', 'validation', 'test')] if isinstance(d, dict) and 'train' in d else None
if s: check('no drummer in two splits', not (s[0] & s[1] or s[0] & s[2] or s[1] & s[2]), str(d))
P = [{f'Adults/{g}_Adult_{i:02d}' for g in ('Male', 'Female') for i in range(1, 22) if jobs.part(f'{g}_Adult_{i:02d}', k)} for k in ('train', 'validation', 'test')]; check('no person in two splits', sum(map(len, P)) == len(set.union(*P)))
S = Sim('train', 11); t0 = time.time(); B = S.batch(48, 8.); dt = time.time() - t0; kp, t, m = B['kp'], B['t'], B['mask']; n, T = m.shape
check('shapes and types', kp.shape == (n, T, 17, 3) and kp.dtype == np.float32 and B['true'].shape == (n, T, 17, 2) and t.dtype == np.float64, f'{kp.shape}, {48 * 8 / dt:.0f} x real time in one process')
check('finite, confidence 0..1, x and y near the picture', np.isfinite(kp).all() and kp[..., 2].min() >= 0 and kp[..., 2].max() <= 1 and -.1 <= kp[m][..., :2].min() and kp[m][..., 0].max() < 2, f'x {kp[m][..., 0].min():.2f}..{kp[m][..., 0].max():.2f}  y {kp[m][..., 1].min():.2f}..{kp[m][..., 1].max():.2f}')
check('time runs forward', (np.diff(t, axis=1) > 0).all()); hits = [h for q in B['hits'] for h in q]
check('hits lie inside the clip, tb before t', all(0 <= h['t'] <= 8 and h['tb'] <= h['t'] + 1e-9 and h['t'] - h['tb'] < .2 for h in hits), f'{len(hits)} hits')
check('lanes and limbs', all(h['lane'] in range(6) and (h['limb'] in ('kick', 'kickL')) == (h['lane'] == 5) and 0 <= h['vel'] <= 1 for h in hits), str(np.bincount([h['lane'] for h in hits], minlength=6)))
x = np.median(np.concatenate([B['true'][i][m[i]][:, 2, 0] - B['true'][i][m[i]][:, 1, 0] for i in range(n)])); check("mirrored: the player's right shoulder is on the right", x > 0, f'{x:.3f}')
# the clock: near a hit the hand (true joints) is at its lowest point at the label, not a picture earlier or later
F = S.batch(30, 8., fps=60, noise=None, kinds=['drum'], view='feet'); off = []
for i in range(30):
    q = F['mask'][i]; tt = F['t'][i][q]
    for h in F['hits'][i]:
        if h['lane'] == 5 or not h['care'] or h['gap'] < .4 or h['next'] < .3 or not .3 < h['t'] < 7.7: continue
        lefty = F['meta'][i]['lefty']; y = F['true'][i][q][:, 7 if h['limb'] == 'L' else 8, 1]; w = np.abs(tt - h['t']) < .07; k = np.flatnonzero(w); off.append(tt[k[np.argmax(y[k])]] - h['t'])
off = np.array(off) * 1000; check('labels and pictures share one clock (60 fps, lowest picture - label)', len(off) > 60 and abs(np.median(off)) < 17, f'median {np.median(off):.1f} ms, half of them within {np.percentile(abs(off), 50):.1f} ms, n {len(off)}')
g = targets(F['hits'][0], F['t'][0]); check('targets()', g['age'].shape == (F['t'].shape[1], 3) and np.nanmin(g['age']) >= 0)
idle = sum(max(0, min(b, 8) - max(a, 0)) for q in B['sections'] for k, a, b in q if k != 'drum') / (48 * 8); check('at least a quarter is not drumming', idle > .25, f'{idle:.2f}')
from drumsim import Camera
rng = np.random.default_rng(4); left = {True: [], False: []}
for k in range(6):
    c = S.clip(8., rng=np.random.default_rng([8, k])); cam = Camera(rng, c.player, fps=60, moving=True); cam.follow(c, rng, 8.); tt = np.arange(0, 8, 1 / 60); mid = np.array([cam.aspect / 2, .5])
    for narrow in (False, True):      # through a lens of a few degrees three numbers describe a turn exactly; through a wide one the edges move faster than the middle
        if narrow: cam.F = 12.; cam.k1 = 0.
        f0, r0, u0 = cam.axes(tt); M = cam.motion(tt); g = np.array([[.05, .02], [-.3, .2], [.5, -.3]]); wall = cam.pos + 6 * (f0[:-1, None] + r0[:-1, None] * g[None, :, :1] / cam.F + u0[:-1, None] * g[None, :, 1:] / cam.F); q0 = cam.project(wall, tt[:-1])[0]; q1 = cam.project(wall, tt[1:])[0]
        step = np.linalg.norm(q1 - q0, axis=2); e = np.linalg.norm(mid + (q0 - mid) * (1 + M[1:, None, 2:]) + M[1:, None, :2] - q1, axis=2); big = step > .002; left[narrow] += list(e[big] / step[big])
check("moving camera: 'move' is what the wall does in the picture (narrow lens)", len(left[True]) > 50 and np.percentile(left[True], 95) < .03, f'95 % of the moves met within {100 * np.percentile(left[True], 95):.1f} %'); print(f'     through the real wide lens one shift and zoom leaves {100 * np.median(left[False]):.0f} % of a move over (median), {100 * np.percentile(left[False], 95):.0f} % (95th)')
check('cameras that stand still report no movement', all(np.abs(B['move'][i]).max() == 0 for i in range(n) if not B['meta'][i]['moving']), f"{sum(q['moving'] for q in B['meta'])} of {n} move, {sum(q['fps'] == 60 for q in B['meta'])} at 60 fps")
r = S.batch(2, 4., pose='sit', lefty=True); check('forced facts', all(q['pose'] == 'sit' and q['lefty'] for q in r['meta']))
sys.exit(0 if ok else 1)
