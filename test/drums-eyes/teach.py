"""Labels people in openly licensed photos with a large pretrained whole-body network (RTMW, Apache 2.0) on the sharp, full-size picture. These are the 'truth' a small network learns to find again
after we blur, darken and shrink the picture.   python teach.py <dl folder> <out folder> [size of canvas]"""
import sys, os, json, glob, numpy as np, cv2, time, concurrent.futures as cf
MEAN = np.array([123.675, 116.28, 103.53], 'f4'); STD = np.array([58.395, 57.12, 57.375], 'f4')
FLIP = list(range(133))
def _pairs():
    p = [(1, 2), (3, 4), (5, 6), (7, 8), (9, 10), (11, 12), (13, 14), (15, 16), (17, 20), (18, 21), (19, 22)] + [(91 + i, 112 + i) for i in range(21)]
    p += [(23 + i, 23 + 16 - i) for i in range(8)] + [(40 + i, 49 - i) for i in range(5)] + [(54 + 0, 58), (55, 57), (59, 68), (60, 67), (61, 66), (62, 65), (63, 70), (64, 69), (71, 77), (72, 76), (73, 75), (78, 82), (79, 81), (83, 87), (84, 86), (88, 90)]
    for a, b in p: FLIP[a], FLIP[b] = b, a
_pairs()
class Teacher:
    def __init__(s, onnx, batch=16):
        import torch; from onnxtorch import Net; torch.cuda.set_per_process_memory_fraction(.17); s.t = torch; s.net = Net(onnx, False); s.H, s.W = s.net.shape[2:]; s.batch = batch
    def raw(s, x):
        r = [s.net(s.t.from_numpy(np.ascontiguousarray(x[i:i + s.batch])).cuda()) for i in range(0, len(x), s.batch)]; return np.concatenate([q[0].cpu().numpy() for q in r]), np.concatenate([q[1].cpu().numpy() for q in r])
    def crop(s, im, box, pad=1.25):
        x0, y0, x1, y1 = box; cx, cy = (x0 + x1) / 2, (y0 + y1) / 2; h = max(y1 - y0, (x1 - x0) * s.H / s.W) * pad; k = s.H / h
        if k < .5: f = 1 / (2 * k); im = cv2.GaussianBlur(im, (0, 0), f * .6)
        M = np.array([[k, 0, s.W / 2 - k * cx], [0, k, s.H / 2 - k * cy]], 'f4'); c = cv2.warpAffine(im, M, (s.W, s.H), flags=cv2.INTER_LINEAR); return ((c[..., ::-1] - MEAN) / STD).transpose(2, 0, 1).astype('f4'), (cx, cy, k)
    def __call__(s, crops, geo, flip=True, table=FLIP):
        x = np.stack(crops); a, b = s.raw(x)
        if flip: c, d = s.raw(x[..., ::-1].copy()); a = (a + c[:, table, ::-1]) / 2; b = (b + d[:, table]) / 2
        out = np.empty((*a.shape[:2], 3), 'f4')
        for q, (v, n) in enumerate(((a, s.W), (b, s.H))):
            m = v.argmax(-1); r = 4; idx = np.clip(m[..., None] + np.arange(-r, r + 1), 0, v.shape[-1] - 1); w = np.clip(np.take_along_axis(v, idx, -1), 0, None) + 1e-9; pos = (w * idx).sum(-1) / w.sum(-1); g = np.array([[t[q], t[2]] for t in geo], 'f4'); out[..., q] = g[:, None, 0] + ((pos + .5) * n / v.shape[-1] - n / 2) / g[:, None, 1]
        out[..., 2] = np.minimum(a.max(-1), b.max(-1)); return out
H26 = list(range(17)) + [20, 22, 24, 21, 23, 25]; F26 = [0, 2, 1, 4, 3, 6, 5, 8, 7, 10, 9, 12, 11, 14, 13, 16, 15, 17, 18, 19, 21, 20, 23, 22, 25, 24]
class Team:
    """Three teachers, each for what it does best: whole body (RTMW-m) finds the hands, RTMPose-x (Halpe-26) places body and feet, RTMPose-m (Hand5) looks at each hand again, close up"""
    def __init__(s, D):
        f = lambda n: glob.glob(f'{D}/{n}/**/*.onnx', recursive=True)[0]; s.w, s.b, s.h = Teacher(f('rtmw-l-m-256')), Teacher(f('rtmpose-x-h26'), 8), Teacher(f('rtmpose-hand-m'))
    def __call__(s, ims, boxes):
        a = [s.w.crop(i, b) for i, b in zip(ims, boxes)]; w = s.w([x[0] for x in a], [x[1] for x in a]); a = [s.b.crop(i, b) for i, b in zip(ims, boxes)]; b = s.b([x[0] for x in a], [x[1] for x in a], table=F26); out = w.copy(); out[:, :23] = b[:, H26]
        c, g, at = [], [], []
        for n, im in enumerate(ims):
            S = max(np.linalg.norm(b[n, 5:7, :2].mean(0) - b[n, 11:13, :2].mean(0)), np.linalg.norm(b[n, 5, :2] - b[n, 6, :2]) * 1.2)
            for side, (o, wr, el) in enumerate(((91, 9, 7), (112, 10, 8))):
                if b[n, wr, 2] < .3: out[n, o:o + 21, 2] *= .3; continue
                q = w[n, o:o + 21]; far = np.linalg.norm(q[0, :2] - b[n, wr, :2]) > .3 * S; k = b[n, wr, :2] + (b[n, wr, :2] - b[n, el, :2]) * .3 if far or np.median(q[:, 2]) < .25 else (q[:, :2].min(0) + q[:, :2].max(0)) / 2; r = .30 * S
                x, geo = s.h.crop(im, [k[0] - r, k[1] - r, k[0] + r, k[1] + r], 1.); c.append(x); g.append(geo); at.append((n, o, S, wr))
        if c:
            h = s.h(c, g, table=list(range(21)))
            for (n, o, S, wr), k in zip(at, h):
                q = out[n, o:o + 21]; near = np.linalg.norm(k[0, :2] - b[n, wr, :2]) < .3 * S; d = np.linalg.norm(k[:, :2] - q[:, :2], axis=1); good = near & (k[:, 2] > .3); both = good & (d < .12 * S)
                q[:, :2] = np.where(both[:, None], (k[:, :2] * 2 + q[:, :2]) / 3, np.where((good & (k[:, 2] > q[:, 2]))[:, None], k[:, :2], q[:, :2])); q[:, 2] = np.where(both, np.maximum(k[:, 2], q[:, 2]), np.maximum(np.where(good, k[:, 2], 0), q[:, 2]) * .55); out[n, o:o + 21] = q
        out[:, :23, 2] = np.clip(out[:, :23, 2] * 1.0, 0, 1); return out
if __name__ == '__main__':
    D, O = sys.argv[1:3]; S = int(sys.argv[3]) if len(sys.argv) > 3 else 768; os.makedirs(O, exist_ok=True); T = Team(D); picks = json.load(open(f'{D}/openimages/picks.json')); jobs = [(p, b) for p in picks if os.path.exists(f'{D}/openimages/img/{p["id"]}.jpg') for b in p['boxes']]
    print(len(jobs), 'people', flush=True); L, meta = [], []; C = np.lib.format.open_memmap(f'{O}/canvas.tmp.npy', 'w+', 'u1', (len(jobs), S, S, 3)); t0 = time.time()
    def load(j):
        p, b = j; im = cv2.imread(f'{D}/openimages/img/{p["id"]}.jpg')
        if im is None: return None
        h, w = im.shape[:2]; box = [b[0] * w, b[2] * h, b[1] * w, b[3] * h]; cx, cy = (box[0] + box[2]) / 2, (box[1] + box[3]) / 2; side = max(box[2] - box[0], box[3] - box[1]) * 1.4; k = S / side; src = im if k > .5 else cv2.GaussianBlur(im, (0, 0), .3 / k)
        M = np.array([[k, 0, S / 2 - k * cx], [0, k, S / 2 - k * cy]], 'f4'); return im, box, cv2.warpAffine(src, M, (S, S), flags=cv2.INTER_AREA if k < 1 else cv2.INTER_CUBIC), (cx, cy, k), p['id'], p['author'], [w, h]
    ex = cf.ThreadPoolExecutor(5); B = 32
    for i in range(0, len(jobs), B):
        r = [x for x in ex.map(load, jobs[i:i + B]) if x]; kp = T([x[0] for x in r], [x[1] for x in r])
        for x, k in zip(r, kp):
            cx, cy, s = x[3]; k = k.copy(); k[:, 0] = (k[:, 0] - cx) * s + S / 2; k[:, 1] = (k[:, 1] - cy) * s + S / 2; C[len(L)] = x[2]; L.append(k); W, H = x[6]; meta.append(dict(id=x[4], author=x[5], img=[S / 2 - cx * s, S / 2 - cy * s, S / 2 + (W - cx) * s, S / 2 + (H - cy) * s], scale=s))
        if (i // B) % 10 == 0: print(i, f'{(time.time() - t0) / (i + B) * 1000:.0f} ms each', flush=True)
    C.flush(); del C; os.replace(f'{O}/canvas.tmp.npy', f'{O}/canvas.npy'); np.save(f'{O}/labels.npy', np.stack(L)); json.dump(meta, open(f'{O}/meta.json', 'w')); print('done', len(L), flush=True)
