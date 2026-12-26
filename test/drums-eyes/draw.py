"""Look at tracked joints: python draw.py <video> <x.joints> <out.jpg> [first frame] [step] [count] [cols]"""
import sys, json, numpy as np, cv2, subprocess
B = [(1, 2), (1, 3), (3, 5), (5, 7), (2, 4), (4, 6), (6, 8), (1, 9), (2, 10), (9, 10), (9, 11), (11, 13), (13, 15), (10, 12), (12, 14), (14, 16)]
def joints(p):
    b = open(p, 'rb').read(); L = int.from_bytes(b[4:8], 'little'); h = json.loads(b[8:8 + L]); n = h['n']; o = 8 + L
    return h, np.frombuffer(b, '<f8', n, o), np.frombuffer(b, '<f4', n, o + 8 * n), np.frombuffer(b, '<f4', n * 51, o + 12 * n).reshape(n, 17, 3)
def paint(im, kp, thr=.0, s=1.):
    h, w = im.shape[:2]; P = [(int(w - x * h), int(y * h)) for x, y, c in kp]
    for a, b in B:
        if min(kp[a, 2], kp[b, 2]) > thr: cv2.line(im, P[a], P[b], (80, 200, 255) if a % 2 else (120, 255, 80), max(1, int(2 * s)), cv2.LINE_AA)
    for i, p in enumerate(P):
        c = kp[i, 2]
        if c > thr: cv2.circle(im, p, int(4 * s), (0, int(255 * min(1, c)), int(255 * (1 - min(1, c)))), -1 if i not in (7, 8, 15, 16) else 2, cv2.LINE_AA)
    return im
if __name__ == '__main__':
    v, j, out = sys.argv[1:4]; f0, st, cnt, cols = [int(x) for x in (sys.argv[4:] + ['0', '10', '12', '4'][len(sys.argv) - 4:])]
    h, t, ok, kp = joints(j); idx = h.get('index', list(range(h['n']))); pos = {i: k for k, i in enumerate(idx)}
    want = [f0 + st * k for k in range(cnt)]; cap = cv2.VideoCapture(v); tiles = []; n = 0
    while tiles.__len__() < cnt:
        r, im = cap.read()
        if not r: break
        if n in want and n in pos: k = pos[n]; paint(im, kp[k]); im = cv2.resize(im, None, fx=480 / im.shape[0], fy=480 / im.shape[0], interpolation=cv2.INTER_AREA); cv2.putText(im, f'{n} ok{int(ok[k])}', (6, 20), 0, .6, (255, 255, 255), 1, cv2.LINE_AA); tiles.append(im)
        n += 1
    while len(tiles) % cols: tiles.append(np.zeros_like(tiles[0]))
    cv2.imwrite(out, np.vstack([np.hstack(tiles[i:i + cols]) for i in range(0, len(tiles), cols)]), [cv2.IMWRITE_JPEG_QUALITY, 82])
