"""Moving-camera films: does the room in the filmed PICTURE move as `move` in the .npz says, by as much and at the same time? python test/drums-sim-move.py <folder of films> [seconds per film, 30; shorter misjudges cameras that hardly move]
Points on the background are followed from picture to picture (the player's surroundings are left out) and one shift and zoom is fitted to them. Needs no tracker."""
import sys, os, json, glob, numpy as np, cv2
cv2.setNumThreads(1); H = 360


def measure(p, z, m, seconds):
    n = min(len(z['t']), int(seconds * m['fps'])); v = cv2.VideoCapture(p); T = z['true']; asp = m['w'] / m['h']; out = np.full((n, 3), np.nan); last = None
    for i in range(n):
        g, im = v.read()
        if not g: break
        im = cv2.resize(cv2.cvtColor(im, cv2.COLOR_BGR2GRAY)[:, ::-1], (int(round(asp * H)), H), interpolation=cv2.INTER_AREA)
        if last is not None and np.abs(z['move'][i]).max() + np.abs(z['move'][max(0, i - 4):i + 5]).max() > 0:
            q = T[i - 1]; a, b = q.min(0) - .12, q.max(0) + .12; mask = np.full(last.shape, 255, 'u1'); mask[max(0, int(a[1] * H)):max(0, int(b[1] * H)), max(0, int(a[0] * H)):max(0, int(b[0] * H))] = 0
            A = cv2.goodFeaturesToTrack(last, 250, .004, 9, mask=mask)
            if A is not None and len(A) >= 12:
                guess = A.copy(); B, s, _ = cv2.calcOpticalFlowPyrLK(last, im, A, guess, winSize=(17, 17), maxLevel=4); C, s2, _ = cv2.calcOpticalFlowPyrLK(im, last, B, None, winSize=(17, 17), maxLevel=4)
                ok = (s[:, 0] == 1) & (s2[:, 0] == 1) & (np.linalg.norm((A - C)[:, 0], axis=1) < .5); c = np.array([asp / 2, .5]); a, b = A[ok, 0] / H - c, B[ok, 0] / H - c
                for _ in range(6):      # fit, leave out what does not follow (somebody's shadow, a wrong match), fit again
                    if len(a) < 10: break
                    am, bm = a.mean(0), b.mean(0); k = ((a - am) * (b - bm)).sum() / ((a - am) ** 2).sum(); d = bm - k * am; r = np.linalg.norm(b - a * k - d, axis=1); keep = r <= max(2.5 * np.median(r), .0008)
                    if keep.all(): break
                    a, b = a[keep], b[keep]
                if len(a) >= 10: out[i] = *d, k - 1
        last = im
    return out


if __name__ == '__main__':
    d = sys.argv[1]; secs = float(sys.argv[2]) if len(sys.argv) > 2 else 30.; bad = 0; done = 0; F = []
    for f in sorted(glob.glob(os.path.join(d, '*.mp4'))):
        name = os.path.basename(f)[:-4]; m = json.load(open(f[:-4] + '.json', encoding='utf8')); z = dict(np.load(f[:-4] + '.npz'))
        if np.abs(z['move']).max(): F.append((f, z, m, secs))
    from multiprocessing import Pool
    with Pool(2) as pool: L = pool.starmap(measure, F)
    for (f, z, m, _), M in zip(F, L):
        name = m.get('name') or os.path.basename(f)[:-4]; W = z['move'][:len(M)]; ok = np.isfinite(M[:, 0]); say = []
        if ok.sum() < 20: print(f'{name}: only {ok.sum()} pictures could be measured'); continue
        for k, what in enumerate(('dx', 'dy', 'zoom')):
            x, y = W[ok, k], M[ok, k]
            if np.sqrt((x ** 2).mean()) < 2e-4: say.append(f'{what} hardly moves'); continue
            gain = (x * y).sum() / (x * x).sum(); r = np.corrcoef(x, y)[0, 1]; c = []
            for s in range(-4, 5):
                Y = np.roll(M[:, k], -s); g = np.isfinite(Y) & ok; c.append(np.corrcoef(W[g, k], Y[g])[0, 1])
            i = min(max(int(np.argmax(c)), 1), 7); lag = (i - 4 + (c[i - 1] - c[i + 1]) / (2 * (c[i - 1] - 2 * c[i] + c[i + 1]) - 1e-12)) * 1000 / m['fps']
            say.append(f'{what} {gain:.2f} of the label, r {r:.3f}, {lag:+.1f} ms'); done += 1; bad += not (.75 < gain < 1.25 and r > .9 and abs(lag) < 6)
        print(f"{name} {m['fps']} fps, {ok.sum()} pictures: " + ' | '.join(say), flush=True)
    print(f'{done} movements measured, {bad} outside (amount .75-1.25, r > .9, within 6 ms)'); sys.exit(bool(bad) or not done)
