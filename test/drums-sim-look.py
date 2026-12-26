"""Stick-figure contact sheets. python test/drums-sim-look.py out.png [seed] [rows] [kind,kind] [step_ms] [start]"""
import sys, os; sys.path.insert(0, os.path.join(os.path.dirname(__file__), '../tools/drums/sim'))
import numpy as np, cv2, drumsim
a = sys.argv[1:] + [None] * 6; out = a[0]; seed = int(a[1] or 1); rows = int(a[2] or 5); kinds = a[3].split(',') if a[3] else None; step = float(a[4] or 80) / 1000; st = float(a[5] or 3)
B = [(1, 2), (1, 3), (3, 5), (5, 7), (2, 4), (4, 6), (6, 8), (1, 9), (2, 10), (9, 10), (9, 11), (11, 13), (13, 15), (10, 12), (12, 14), (14, 16)]
s = drumsim.Sim('test', seed); W, H, N = 288, 162 * 1, 12; img = []
for r in range(rows):
    c = s.clip(8., kinds=kinds); rng = np.random.default_rng(r); cam = drumsim.Camera(rng, c.player, view='feet'); t = st + np.arange(N) * step; k, _ = cam.project(c.joints(t)); row = []
    for i in range(N):
        im = np.full((H, W, 3), 24, np.uint8); p = [tuple(int(v * H) for v in q) for q in k[i]]
        for x, y in B: cv2.line(im, p[x], p[y], ((90, 160, 255) if x in (1, 3, 5, 9, 11, 13) else (120, 230, 120)) if (x, y) != (1, 2) else (200, 200, 200), 1, cv2.LINE_AA)
        cv2.circle(im, p[0], 5, (220, 220, 220), 1, cv2.LINE_AA)
        for h in c.hits:
            if -step / 2 <= h['t'] - t[i] < step / 2: j = {'L': 7, 'R': 8, 'kick': 16, 'kickL': 15}[h['limb']]; j = {15: 16, 16: 15}[j] if j > 14 and c.player.lefty else j; cv2.circle(im, p[j], 5, (60, 60, 255), 2, cv2.LINE_AA); cv2.putText(im, drumsim.LANES[h['lane']], (4, 12 + 12 * int(h['lane'] == 5)), 0, .38, (80, 80, 255), 1, cv2.LINE_AA)
        cv2.putText(im, f'{t[i]:.2f}', (W - 34, 12), 0, .33, (150, 150, 150), 1, cv2.LINE_AA)
        if i == 0: cv2.putText(im, f"{c.player.pose} {c.player.grip} {c.player.kick} {[k for k, x, y in c.sections if x <= st < y]}", (4, H - 5), 0, .33, (200, 200, 90), 1, cv2.LINE_AA)
        row.append(im)
    img.append(np.concatenate([np.concatenate(row[:N // 2], 1), np.concatenate(row[N // 2:], 1)], 0)); img.append(np.full((3, W * N // 2, 3), 90, np.uint8))
cv2.imwrite(out, np.concatenate(img, 0))
