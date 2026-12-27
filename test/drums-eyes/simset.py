"""Training pictures out of the simulated drummer's videos (tools/drums/sim), in the format of teach.py. python simset.py <dl folder> <out folder> <clip.mp4 or folder, ...> [every nth picture]
These already carry a true exposure blur, so aug.py adds no motion to them. The simulation's joints are bones, the photos' joints are what people point at (its toe is the ball of the foot, ours the big toe...).
So each clip's truth is moved by the constant offset, in the limb's own direction, between it and what the big teachers see while that limb is slow. Heels and finger tips are marked 'unknown'."""
import sys, os, glob, json, numpy as np, cv2
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from teach import Team; from aug import WB
S = 720; PARENT = [(1, 9), (1, 9), (2, 10), (1, 3), (2, 4), (3, 5), (4, 6), (3, 5), (4, 6), (1, 9), (2, 10), (9, 11), (10, 12), (11, 13), (12, 14), (13, 15), (14, 16)]     # whose direction joint j's offset turns with
def frame_of(u):
    a = np.stack([u[:, q] - u[:, p] for p, q in PARENT], 1); a = a / np.linalg.norm(a, axis=-1, keepdims=True).clip(1e-3); return a, np.stack([-a[..., 1], a[..., 0]], -1)
def clips(names):
    for n in names.split(','): yield from sorted(glob.glob(n + '/train-*.mp4')) if os.path.isdir(n) else [n]
if __name__ == '__main__':
    D, O, names = sys.argv[1:4]; every = int(sys.argv[4]) if len(sys.argv) > 4 else 9; os.makedirs(O, exist_ok=True); T = Team(D); raw = open(O + '/canvas.tmp', 'wb'); L, meta = [], []; stats = []
    for v in clips(names):
        z = np.load(v[:-4] + '.npz'); tru, src = z['true'], z['src']; rod = z['tip'] if 'tip' in z else np.full((len(tru), 2, 2), np.nan if json.load(open(v[:-4] + '.json'))['player']['held'] == 'none' else np.inf); first = {}; [first.setdefault(int(s), i) for i, s in enumerate(src)]; c = cv2.VideoCapture(v); ims, us, vel, rods, n = [], [], [], [], 0; sp = np.linalg.norm(np.gradient(tru, axis=0), axis=-1); r = np.random.default_rng(abs(hash(os.path.basename(v))) % 2 ** 31); at = int(r.integers(every))
        while True:
            ok, im = c.read()
            if not ok: break
            if n == at: at += every + int(r.integers(-2, 3)); (ims.append(im), us.append(tru[first[n]]), vel.append(sp[first[n]]), rods.append(rod[first[n]])) if n in first else None
            n += 1
        if len(ims) < 8: continue
        H, W = ims[0].shape[:2]; u = np.stack(us) * H; u[..., 0] = W - u[..., 0]; vel = np.stack(vel) * H; inside = (u[..., 0] > 3) & (u[..., 0] < W - 3) & (u[..., 1] > 3) & (u[..., 1] < H - 3); bs = float(np.median(np.maximum(np.linalg.norm((u[:, 1] + u[:, 2] - u[:, 9] - u[:, 10]) / 2, axis=-1), np.linalg.norm(u[:, 1] - u[:, 2], axis=-1) * 1.25))); x0, x1, y0, y1 = u[..., 0].min(1), u[..., 0].max(1), u[..., 1].min(1) - .35 * bs, u[..., 1].max(1) + .1 * bs
        box = np.stack([x0.clip(0, W), y0.clip(0, H), x1.clip(0, W), y1.clip(0, H)], 1); k = np.concatenate([T(ims[i:i + 32], box[i:i + 32]) for i in range(0, len(ims), 32)])[:, WB[:17]]; a, b = frame_of(u); d = k[..., :2] - u; good = (k[..., 2] > .5) & inside & (vel < .02 * bs); loc = np.stack([(d * a).sum(-1), (d * b).sum(-1)], -1); off = np.zeros((17, 2)); far = np.linalg.norm(d, axis=-1) > .4 * bs
        for j in range(17): g = good[:, j] & ~far[:, j]; off[j] = np.median(loc[g, j], 0) if g.sum() >= 6 else np.nan
        off = np.where(np.isfinite(off), off, np.nanmean(np.stack(stats), 0) * bs if stats else 0); stats.append(np.where(np.isfinite(off), off, 0) / bs); y = u + off[None, :, :1] * a + off[None, :, 1:] * b; left = np.linalg.norm(k[..., :2] - y, axis=-1) / bs * 50
        print(os.path.basename(v), len(ims), 'offset cm', (np.linalg.norm(off, axis=-1) / bs * 50).round(1).tolist(), 'left over on slow limbs', np.round([np.median(left[good[:, j], j]) if good[:, j].any() else -1 for j in range(17)], 1).tolist(), flush=True)
        for i, im in enumerate(ims):
            if not inside[i, 1:3].all(): continue
            K = min(1., S / H); cx = np.clip((x0[i] + x1[i]) / 2 + r.normal() * 60, min(S / K / 2, W / 2), max(W - S / K / 2, W / 2)); cy = H / 2; M = np.array([[K, 0, S / 2 - K * cx], [0, K, S / 2 - K * cy]], 'f4'); raw.write(cv2.warpAffine(im, M, (S, S), flags=cv2.INTER_AREA).tobytes()); q = np.full((135, 3), 0, 'f4')
            for j in range(17): q[WB[j]] = [(y[i, j, 0] - cx) * K + S / 2, (y[i, j, 1] - cy) * K + S / 2, .95 * inside[i, j]]
            q[WB[17:], 2] = -1; q[WB[17:], :2] = q[[WB[j] for j in (15, 16, 7, 8)], :2]; 
            for h in (0, 1):      # the tip of the stick: none (0), unknown (-1), here
                tx, ty = rods[i][h][0], rods[i][h][1]
                if np.isnan(tx): continue
                if np.isinf(tx): q[133 + h, 2] = -1; continue
                px, py = W - tx * H, ty * H; q[133 + h] = [(px - cx) * K + S / 2, (py - cy) * K + S / 2, .95 * (3 < px < W - 3 and 3 < py < H - 3)]
            L.append(q); meta.append(dict(id='ffffff' + os.path.basename(v)[:-4], author='simulated', sim=True, img=[float(S / 2 - cx * K), float(S / 2 - cy * K), float(S / 2 + (W - cx) * K), float(S / 2 + (H - cy) * K)], scale=K))
    raw.close(); C = np.lib.format.open_memmap(O + '/canvas.npy', 'w+', 'u1', (len(L), S, S, 3)); R = np.memmap(O + '/canvas.tmp', 'u1', 'r', shape=C.shape)
    for i in range(0, len(L), 64): C[i:i + 64] = R[i:i + 64]
    C.flush(); del R, C; os.remove(O + '/canvas.tmp'); np.save(O + '/labels.npy', np.stack(L)); json.dump(meta, open(O + '/meta.json', 'w')); np.save(O + '/offsets.npy', np.stack(stats)); print('done', len(L), flush=True)
