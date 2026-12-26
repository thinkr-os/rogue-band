"""Measures the simulated motion against itself (are the labels exact?) and against published air-drumming numbers. python test/drums-sim-check.py [clips]"""
import sys, os; sys.path.insert(0, os.path.join(os.path.dirname(__file__), '../tools/drums/sim'))
import numpy as np, drumsim
from drumsim import Sim, Motion, Player
n = int(sys.argv[1]) if len(sys.argv) > 1 else 60; s = Sim('validation', 5)
err, eb, kerr, rows, wl = [], [], [], [], []
idle = tot = 0; cnt = {}; lanes = np.zeros(6); smooth = []; bone = []; under = []; HH = []; reachbad = 0; nh = 0
for c in range(n):
    clip = s.clip(12.); p = clip.player; t = np.arange(-.2, 12.2, .001); J = clip.joints(t); ih = {'L': 7, 'R': 8}
    for k, a, b in clip.sections: d = max(0, min(b, 12) - max(a, 0)); cnt[k] = cnt.get(k, 0) + d; tot += d; idle += d * (k != 'drum')
    v = np.gradient(J, .001, axis=0); a = np.gradient(v, .001, axis=0); jj = np.abs(np.diff(J, axis=0)).max((0, 2)) * 1000; smooth.append(jj); (jj[0] > 5 or jj[5:9].max() > 11) and print('fast', c, np.round(jj, 1), np.abs(np.diff(J, axis=0)).max(2).argmax(0)[[0, 5, 6, 7, 8]] / 1000 - .2, clip.sections); under.append(J[:, 13:17, 1].min())
    for (i, j, l) in ((1, 3, p.upper), (3, 5, p.fore), (9, 11, p.thigh), (11, 13, p.shank)) if clip.sections[0][0] != 'mocap' else (): bone.append(np.abs(np.linalg.norm(J[:, i] - J[:, j], axis=1) - l).max())
    for h in clip.hits:
        if not 0 < h['t'] < 12: continue
        lanes[h['lane']] += 1; i = int(round((h['t'] + .2) * 1000))
        if h['lane'] < 5:
            nh += 1; q = ih[h['limb']]; w = slice(max(i - 45, 0), i + 45); y = J[w, q, 1]; z = np.flatnonzero((v[w, q, 1][:-1] < 0) & (v[w, q, 1][1:] >= 0)); HH.append((h['h'], h['v'], h['gap']))
            if h['h'] > .03 and h['gap'] > .12:
                err.append((z[np.argmin(abs(z - 45))] - 45) if len(z) else 99); jump = 0
                dec = np.linalg.norm(a[max(i - 130, 0):i + 5, q], axis=1); k0 = max(i - 130, 0); vv = -v[k0:i + 5, q, 1]; pk = np.argmax(vv); d = np.argmax(dec[pk:]) + pk; eb.append(k0 + d - int(round((h['tb'] + .2) * 1000)))
                dw = np.linalg.norm(a[max(i - 130, 0):i + 25, q - 2], axis=1); vw = -v[max(i - 130, 0):i + 25, q - 2, 1]; pw = np.argmax(vw); dd = np.argmax(dw[pw:]) + pw; wl.append(dd - d); rows.append((h['gap'], i - (k0 + d), h['t'] - h['ti'], h['tb'] - h['ti']))
        else:
            f = {'kick': 'R', 'kickL': 'L'}[h['limb']]; f = {'L': 'R', 'R': 'L'}[f] if p.lefty else f; an = J[:, 13 if f == 'L' else 14, 1]; to = J[:, 15 if f == 'L' else 16, 1]; m = an + to; w = m[i - 40:i + 40]; dv = np.diff(w); kerr.append(np.argmax(np.diff(dv)) + 1 - 40)
err, eb, kerr, rows, wl, HH = map(np.array, (err, eb, kerr, rows, wl, HH)); q = lambda x: ' '.join(f'{v:.3g}' for v in np.percentile(x, [2.5, 25, 50, 75, 97.5]))
print(f'not drumming {idle / tot:.2f} of {tot:.0f} s; hits/s {nh / tot:.2f}; lanes {np.round(lanes / lanes.sum(), 2)}')
print('label minus lowest point of the knuckles, ms:', q(err), '| within 2 ms', np.mean(abs(err) <= 2).round(3), 'within 5', np.mean(abs(err) <= 5).round(3), 'none', np.mean(err == 99).round(3))
print('tb minus measured deceleration peak, ms:', q(eb)); print('kick label minus landing, ms:', q(kerr))
for nm, lo, hi in (('slow gap>.9 s', .9, 99), ('gap .45-.75 s', .45, .75), ('gap .2-.45 s', .2, .45), ('gap<.2 s', 0, .2)):
    r = rows[(rows[:, 0] >= lo) & (rows[:, 0] < hi)]
    if len(r): print(f'  {nm}: n {len(r)}  brake before lowest {r[:, 1].mean():.0f} ms (sd {r[:, 1].std():.0f});  lowest-beat {r[:, 2].mean() * 1000:.0f}  brake-beat {r[:, 3].mean() * 1000:.0f}  sd {r[:, 3].std() * 1000:.0f}')
print('Dahl 2015: slow (1.2 s) brake before lowest 31..85, fast (.6 s) 15..45; lowest-beat 43 / -3; brake-beat -14 / -33; sd 31 / 26')
print('wrist brake after hand brake, ms:', q(wl), ' (Dahl: 10..19)'); print('stroke height m:', q(HH[:, 0]), '| peak speed m/s:', q(HH[:, 1])); print('largest step per ms, mm, per joint max:', np.round(np.max(smooth, 0) * 1, 1)); print('bone length error max mm', np.max(bone) * 1000, ' lowest foot point m', np.min(under))
print('activities s:', {k: round(v) for k, v in sorted(cnt.items(), key=lambda x: -x[1])})
