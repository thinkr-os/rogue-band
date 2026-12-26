"""How well a real tracker follows the simulated films. python test/drums-sim-tracker.py <folder with .json/.npz> <folder with .joints> [--overlay out.jpg name t,t,t]"""
import sys, os, json, glob, numpy as np
NAMES = ['nose', 'shoulderL', 'shoulderR', 'elbowL', 'elbowR', 'wristL', 'wristR', 'handL', 'handR', 'hipL', 'hipR', 'kneeL', 'kneeR', 'ankleL', 'ankleR', 'toeL', 'toeR']


def joints(p):
    b = open(p, 'rb').read(); L = int.from_bytes(b[4:8], 'little'); h = json.loads(b[8:8 + L]); n = h['n']; o = 8 + L
    return h, np.frombuffer(b, '<f8', n, o), np.frombuffer(b, '<f4', n, o + 8 * n), np.frombuffer(b, '<f4', n * 51, o + 12 * n).reshape(n, 17, 3)


def load(d, j):
    for f in sorted(glob.glob(os.path.join(j, '*.joints'))):
        n = os.path.basename(f).split('.')[0]; m = json.load(open(os.path.join(d, n + '.json'))); z = np.load(os.path.join(d, n + '.npz')); h, t, ok, kp = joints(f)
        if len(kp) != len(z['t']): print(n, 'length differs', len(kp), len(z['t'])); continue
        yield n, m, z, kp, ok


if __name__ == '__main__':
    d, j = sys.argv[1:3]; E = []; B = []; C = []; rows = []; lag = []; hf = []; sw = 0; tot = 0
    for n, m, z, kp, ok in load(d, j):
        if m.get('fault'): print(n, 'left out:', m['fault']); continue
        T = z['true']; body = np.median(np.linalg.norm((T[:, 1] + T[:, 2]) / 2 - (T[:, 9] + T[:, 10]) / 2, axis=1)); ins = (T[..., 0] > 0) & (T[..., 0] < m['w'] / m['h']) & (T[..., 1] > 0) & (T[..., 1] < 1); e = kp[..., :2] - T; e = np.where(ins[..., None], e, np.nan)
        bias = np.nanmedian(e, 0); r = np.linalg.norm(e - bias, axis=2); E.append(np.nanmedian(np.linalg.norm(e, axis=2), 0) / body); B.append(np.nanpercentile(r, [50, 90, 98], axis=0) / body); C.append(np.nanmedian(np.where(ins, kp[..., 2], np.nan), 0)); rows.append((n, m['player']['pose'], m['camera']['view'], ok.mean(), np.nanmedian(r[:, 5:9]) / body, np.nanmean(r[:, 5:9] > .25 * body)))
        a = np.linalg.norm(kp[:, 5, :2] - T[:, 5], axis=1) + np.linalg.norm(kp[:, 6, :2] - T[:, 6], axis=1); b = np.linalg.norm(kp[:, 5, :2] - T[:, 6], axis=1) + np.linalg.norm(kp[:, 6, :2] - T[:, 5], axis=1); sw += np.sum(b < a - .2 * body); tot += len(a)
        dt = 1 / m['fps']
        for w in (5, 6):
            x = np.diff(kp[:, w, 1]); y = np.diff(T[:, w, 1])
            if ins[:, w].mean() > .9 and np.std(y) > .002: c = [np.corrcoef(x[max(0, k):len(x) + min(0, k)], y[max(0, -k):len(y) + min(0, -k)])[0, 1] for k in range(-3, 4)]; i = int(np.argmax(c)); i = min(max(i, 1), 5); p = (c[i - 1] - c[i + 1]) / (2 * (c[i - 1] - 2 * c[i] + c[i + 1]) - 1e-9); lag.append(((i - 3 + p) * dt * 1000, max(c)))
    np.set_printoptions(precision=3, suppress=True, linewidth=200); E, B, C, lag = np.array(E), np.array(B), np.array(C), np.array(lag); print(f'{len(rows)} films. Distances in units of shoulder-to-hip length (about .5 m).'); print('joint      offset  jitter50 jitter90 jitter98  confidence')
    for k in range(17): print(f'{NAMES[k]:10s} {np.nanmedian(E[:, k]):.3f}   {np.nanmedian(B[:, 0, k]):.3f}    {np.nanmedian(B[:, 1, k]):.3f}    {np.nanmedian(B[:, 2, k]):.3f}     {np.nanmedian(C[:, k]):.2f}')
    print('wrist speed curve against the truth: median correlation', np.median(lag[:, 1]).round(3), 'lag ms', np.percentile(lag[:, 0], [10, 50, 90]).round(1), ' left/right wrist swapped in', f'{100 * sw / max(tot, 1):.2f} % of frames'); print('player seen', np.mean([r[3] for r in rows]).round(4))
    for r in sorted(rows, key=lambda r: -r[5])[:8]: print('  hardest:', r[0], r[1], r[2], 'seen %.2f wrist jitter %.3f, far off %.3f' % r[3:])
    if '--overlay' in sys.argv:
        import cv2; k = sys.argv.index('--overlay'); out, name, ts = sys.argv[k + 1:k + 4]; n, m, z, kp, ok = next(x for x in load(d, j) if x[0] == name); v = cv2.VideoCapture(os.path.join(d, name + '.mp4')); want = [int(np.argmin(abs(z['t'] - float(q)))) for q in ts.split(',')]; I = []; i = 0
        while i <= max(want):
            g, im = v.read()
            if not g: break
            if i in want:
                im = im[:, ::-1].copy()
                for q in range(17): c = tuple(int(round(x * 720)) for x in z['true'][i, q]); p = tuple(int(round(x * 720)) for x in kp[i, q, :2]); cv2.circle(im, c, 6, (60, 255, 60), 2, cv2.LINE_AA); cv2.circle(im, p, 4, (40, 40, 255), -1, cv2.LINE_AA)
                I.append(im)
            i += 1
        cv2.imwrite(out, np.concatenate(I, 0) if len(I) < 3 else np.concatenate([np.concatenate(I[a:a + 2], 1) for a in range(0, len(I) // 2 * 2, 2)], 0))
