"""Contact sheet of labelled people, to look at. python sheet.py <photos folder> <out.jpg> [how many]"""
import sys, numpy as np, cv2, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from aug import WB
f, out = sys.argv[1:3]; n = int(sys.argv[3]) if len(sys.argv) > 3 else 24; C = np.load(f + '/canvas.npy', mmap_mode='r'); L = np.load(f + '/labels.npy')[:, WB]; r = np.random.default_rng(4); I = []
for i in np.sort(r.choice(len(C), n, replace=False)):
    im = np.ascontiguousarray(C[i]).copy(); k = im.shape[0]
    for a, b in ((1, 3), (3, 5), (5, 7), (7, 19), (2, 4), (4, 6), (6, 8), (8, 20), (9, 11), (11, 13), (13, 15), (13, 17), (10, 12), (12, 14), (14, 16), (14, 18)):
        if min(L[i, a, 2], L[i, b, 2]) > .3: cv2.line(im, *[tuple(int(v) for v in L[i, q, :2]) for q in (a, b)], (80, 180, 255) if a % 2 else (120, 255, 120), 3)
    for j in range(21):
        if L[i, j, 2] > .3: cv2.circle(im, tuple(int(v) for v in L[i, j, :2]), 5, (0, 0, 255), -1)
    I.append(cv2.resize(im, (300, 300), interpolation=cv2.INTER_AREA))
cv2.imwrite(out, np.vstack([np.hstack(I[i:i + 6]) for i in range(0, n - 5, 6)]))
