"""Compares trackers on the same pictures. python compare.py photos <bench.npz> | clip <video.mp4> <truth.npz> [every nth picture] | coco <images> <annotations.json>   [--only=a,b] [--body=run.pt --limb=run.pt]
Every network gets the player's true window (finding him is a different question); MediaPipe finds him itself in the same window. Errors in cm: the shoulder line to hip line counts as 50 cm.
Not in the table: MoveNet and the COCO ViTPose models have no knuckles and no toes, which the drums need."""
import sys, os, glob, json, numpy as np, torch, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import rtm
DL = 'test/out/drums/dl'; G = dict(shoulder=[1, 2], elbow=[3, 4], wrist=[5, 6], knuckle=[7, 8], knee=[11, 12], ankle=[13, 14], toe=[15, 16]); MEAN, STD = rtm.MEAN.cuda()[:, None, None], rtm.STD.cuda()[:, None, None]
torch.cuda.set_per_process_memory_fraction(.17)
def crop(x, c, s, hw, mirror=None):
    """x (B,3,H,W) 0..255, windows centre c (B,2) height s (B,) -> network input, area averaged"""
    B, _, H, W = x.shape; h, w = hw; k = 2 if (s / h).max() > 1.3 else 1; hh, ww = h * k, w * k; yy, xx = torch.meshgrid((torch.arange(hh, device='cuda') + .5) / hh - .5, ((torch.arange(ww, device='cuda') + .5) / ww - .5) * w / h, indexing='ij'); g = torch.stack([xx, yy], -1)[None] * s[:, None, None, None]
    if mirror is not None: g = g * torch.stack([1 - 2 * mirror.float(), torch.ones_like(s)], -1)[:, None, None]
    g = g + c[:, None, None]; g = torch.stack([g[..., 0] / W * 2 - 1, g[..., 1] / H * 2 - 1], -1); y = torch.nn.functional.grid_sample(x, g, align_corners=False); return ((torch.nn.functional.avg_pool2d(y, k) if k > 1 else y) - MEAN) / STD
class Rtm:
    def __init__(s, size): s.m = rtm.load(glob.glob(f'{DL}/rtmpose-{size}-h26/*.pth')[0], size).cuda().eval(); s.hw = (256, 192); s.ix = [0, 5, 6, 7, 8, 9, 10, 9, 10, 11, 12, 13, 14, 15, 16, 20, 21]
    def __call__(s, x, c, h):
        h = h * 1.05; a = s.m(crop(x, c, h, s.hw)); (px, qx), (py, qy) = rtm.decode(a[0]), rtm.decode(a[1]); w = h * .75; return torch.stack([c[:, None, 0] + (px - .5) * w[:, None], c[:, None, 1] + (py - .5) * h[:, None], qx * qy], -1)[:, s.ix]
class Whole(Rtm):
    def __init__(s, folder): from onnxtorch import Net; s.m = Net(glob.glob(f'{DL}/{folder}/**/*.onnx', recursive=True)[0], False); s.hw = tuple(s.m.shape[2:]); s.ix = [0, 5, 6, 7, 8, 9, 10, 96, 117, 11, 12, 13, 14, 15, 16, 17, 20]
class Ours:
    def __init__(s, body, limb=None):
        s.b, s.l = s.get(body), limb and s.get(limb)
    def get(s, f): q = torch.load(f, map_location='cpu', weights_only=False); m = rtm.Eye(q['size'], q['K'], tuple(q['hw']), q.get('mult', 1)); m.load_state_dict(q['net']); return m.cuda().eval()
    def run(s, m, x, c, h, mirror=None, r=4): a = m(crop(x, c, h, m.hw, mirror)); (px, qx), (py, qy) = rtm.decode(a[0], r), rtm.decode(a[1], r); f = 1 if mirror is None else (1 - 2 * mirror.float())[:, None]; return torch.stack([c[:, None, 0] + (px - .5) * h[:, None] * f, c[:, None, 1] + (py - .5) * h[:, None], qx * qy], -1)
    def __call__(s, x, c, h):
        s.H = float(x.shape[2]); k = s.run(s.b, x, c, h * .95); k = s.run(s.b, x, *s.box(k)) if True else k; out = k[:, :17].clone()
        if s.l is None: return out
        sh = (k[:, 1, :2] - k[:, 2, :2]).norm(dim=-1); to = ((k[:, 1, :2] + k[:, 2, :2]) / 2 - (k[:, 9, :2] + k[:, 10, :2]) / 2).norm(dim=-1); S = torch.where(k[:, 9:11, 2].min(1).values > .2, torch.maximum(to, sh * 1.25), sh * 1.35).clamp(min=8)
        for i, (a, b) in enumerate(((5, 7), (6, 8), (13, 15), (14, 16))):
            at = (k[:, a, :2] + k[:, b, :2]) / 2; q = s.run(s.l, x, at, S * 1.15, torch.full((len(x),), i % 2 == 1, device='cuda'), 6)[:, (0 if i < 2 else 4):][:, :2]
            for n, j in enumerate((a, b)): use = (q[:, n, 2] > .05) & (((q[:, n, :2] - k[:, j, :2]).norm(dim=-1) < S * .45) | (k[:, j, 2] < .1)); out[use, j] = q[use, n]
        return out
    def box(s, k):
        v = k[..., 2] > .1; big = 1e9; x0 = torch.where(v, k[..., 0], big).min(1).values; x1 = torch.where(v, k[..., 0], -big).max(1).values; y0 = torch.where(v, k[..., 1], big).min(1).values; y1 = torch.where(v, k[..., 1], -big).max(1).values; sh = (k[:, 1, :2] - k[:, 2, :2]).norm(dim=-1); y1 = torch.where((k[:, 1:3, 2].min(1).values > .1) & (k[:, 13:17, 2].max(1).values < .1), torch.maximum(y1, torch.minimum((k[:, 1, 1] + k[:, 2, 1]) / 2 + sh * 4, torch.full_like(y1, s.H))), y1); H, W = y1 - y0, x1 - x0; m = torch.maximum(H, W * .8) * .11; y0, y1, x0, x1 = y0 - m * 1.5, y1 + m, x0 - m, x1 + m; return torch.stack([x0 + x1, y0 + y1], -1) / 2, torch.maximum(y1 - y0, x1 - x0)
class Media:
    """Google's BlazePose GHUM through MediaPipe Tasks, IMAGE mode = no smoothing. Its 'index' point is the index finger knuckle"""
    def __init__(s, kind):
        import mediapipe as mp; from mediapipe.tasks import python as T; from mediapipe.tasks.python import vision as V; s.mp = mp
        s.p = V.PoseLandmarker.create_from_options(V.PoseLandmarkerOptions(base_options=T.BaseOptions(model_asset_buffer=open(f'{DL}/mp-pose-{kind}/pose_landmarker_{kind}.task', 'rb').read()), running_mode=V.RunningMode.IMAGE, num_poses=1, min_pose_detection_confidence=.1, min_pose_presence_confidence=.1)); s.ix = [0, 11, 12, 13, 14, 15, 16, 19, 20, 23, 24, 25, 26, 27, 28, 31, 32]
    def __call__(s, x, c, h):
        out = []; H, W = x.shape[-2:]
        for im, (cx, cy), r in zip(x.byte().permute(0, 2, 3, 1).cpu().numpy(), c.tolist(), h.tolist()):
            r *= 1.1; x0, y0, x1, y1 = [int(round(v)) for v in (max(0, cx - r / 2), max(0, cy - r / 2), min(W, cx + r / 2), min(H, cy + r / 2))]; im = np.ascontiguousarray(im[y0:y1, x0:x1]); d = s.p.detect(s.mp.Image(image_format=s.mp.ImageFormat.SRGB, data=im)); q = np.full((17, 3), np.nan, 'f4')
            if d.pose_landmarks: q = np.array([[d.pose_landmarks[0][i].x * im.shape[1] + x0, d.pose_landmarks[0][i].y * im.shape[0] + y0, d.pose_landmarks[0][i].visibility or 0] for i in s.ix], 'f4')
            out.append(q)
        return torch.from_numpy(np.stack(out)).cuda()
def trackers(o):
    A = {'MediaPipe lite': lambda: Media('lite'), 'MediaPipe full': lambda: Media('full'), 'MediaPipe heavy': lambda: Media('heavy'), 'RTMPose-t': lambda: Rtm('t'), 'RTMPose-s': lambda: Rtm('s'), 'RTMPose-m': lambda: Rtm('m'), 'DWPose-t': lambda: Whole('dwpose-t'), 'DWPose-s': lambda: Whole('dwpose-s'), 'DWPose-m': lambda: Whole('dwpose-m'), 'RTMW-m': lambda: Whole('rtmw-l-m-256')}
    if o.get('body'): A['ours, body only'] = lambda: Ours(o['body']); 
    if o.get('limb'): A['ours'] = lambda: Ours(o['body'], o['limb'])
    return {k: f for k, f in A.items() if not o.get('only') or any(q in k for q in o['only'].split(','))}
def table(E, title, sub=None):
    """E[name] (n,17) cm, nan = no truth. Prints median / 90 % / share under 5 cm"""
    print(f'\n{title}\n' + ' ' * 18 + ''.join(f'{g:>21}' for g in G))
    for n, e in E.items():
        row = f'{n:18}'
        for g, j in G.items(): v = e[:, j]; v = v[~np.isnan(v)]; row += f'{np.median(v):7.1f}{np.quantile(v, .9):7.1f}{(v < 5).mean() * 100:6.0f}%' if len(v) > 5 else ' ' * 21
        print(row, flush=True)
def photos(f, o):
    z = np.load(f); X, u, c, S, mv = z['x'], z['u'][:, :17], z['c'][:, :17], z['S'], z['move']; E = {}
    for n, make in trackers(o).items():
        m = make(); r = []
        with torch.no_grad():
            for i in range(0, len(X), 16): x = torch.from_numpy(X[i:i + 16]).cuda().permute(0, 3, 1, 2).float(); B = len(x); r.append(m(x, torch.full((B, 2), 320., device='cuda'), torch.full((B,), 600., device='cuda')).cpu().numpy())
        k = np.concatenate(r); e = np.linalg.norm(k[..., :2] - u, axis=-1) / S[:, None] * 50; e[np.isnan(e)] = 99; e[c < .5] = np.nan; E[n] = e; del m; torch.cuda.empty_cache(); np.save(f'test/out/drums/eyes/cmp-{n.replace(" ", "_").replace(",", "")}.npy', k)
    for v, t in ((0, 'held-out photos, still'), (1, 'held-out photos, limbs moving during the exposure')): table({n: e[mv == v] for n, e in E.items()}, f'{t} ({(mv == v).sum()} pictures; median, 90 %, share under 5 cm)')
    pair = z['u'][mv == 1][:, :17]; return E
def clip(video, truth, o, every=3):
    import cv2; z = np.load(truth); T = z['true']; src = z['src']; c = cv2.VideoCapture(video); X, n = [], 0; H = None
    while True:
        ok, im = c.read()
        if not ok: break
        if n % every == 0: X.append(im[..., ::-1].copy()); H = im.shape[0]
        n += 1
    X = np.stack(X); at = np.arange(0, n, every); W = X.shape[2]; first = {int(s): i for i, s in reversed(list(enumerate(src)))}; keep = [i for i, a in enumerate(at) if int(a) in first]; X = X[keep]; u = np.stack([T[first[int(at[i])]] for i in keep]) * H; u[..., 0] = W - u[..., 0]
    inside = (u[..., 0] > 2) & (u[..., 0] < W - 2) & (u[..., 1] > 2) & (u[..., 1] < H - 2); S = np.maximum(np.linalg.norm((u[:, 1] + u[:, 2]) / 2 - (u[:, 9] + u[:, 10]) / 2, axis=-1), np.linalg.norm(u[:, 1] - u[:, 2], axis=-1) * 1.25); S = np.full(len(S), np.median(S)); x0, x1 = u[..., 0].min(1), u[..., 0].max(1); y0, y1 = u[..., 1].min(1), np.minimum(u[..., 1].max(1), H); C = np.stack([(x0 + x1) / 2, (y0 + y1) / 2], -1); h = np.maximum(y1 - y0, x1 - x0) * 1.3; E = {}
    vel = np.zeros(u.shape[:2]); sp = np.linalg.norm(np.diff(T, axis=0), axis=-1) * H; vel = np.stack([sp[min(first[int(at[i])], len(sp) - 1)] for i in keep]) / S[:, None] * .5                       # metres per picture
    for n, make in trackers(o).items():
        m = make(); r = []
        with torch.no_grad():
            for i in range(0, len(X), 16): x = torch.from_numpy(X[i:i + 16]).cuda().permute(0, 3, 1, 2).float(); r.append(m(x, torch.from_numpy(C[i:i + 16]).float().cuda(), torch.from_numpy(h[i:i + 16]).float().cuda()).cpu().numpy())
        k = np.concatenate(r)[..., :2]; d = k - u; bias = np.nanmedian(d, axis=0); e = np.linalg.norm(d - bias, axis=-1) / S[:, None] * 50; e[np.isnan(e)] = 99; e[~inside] = np.nan; E[n] = e; print(n, 'constant offset cm', {g: round(float(np.linalg.norm(bias[j], axis=-1).mean() / S[0] * 50), 1) for g, j in G.items()}, flush=True); del m; torch.cuda.empty_cache()
    return E, vel
if __name__ == '__main__':
    a = [q for q in sys.argv[1:] if not q.startswith('--')]; o = dict(q[2:].split('=', 1) for q in sys.argv[1:] if q.startswith('--'))
    if a[0] == 'photos': photos(a[1], o)
    elif a[0] == 'clip':
        A, V = {}, []
        for v in a[1].split(','):
            E, vel = clip(v, v[:-4] + '.npz', o, int(a[2]) if len(a) > 2 else 3); V.append(vel); [A.setdefault(n, []).append(e) for n, e in E.items()]
        A = {n: np.concatenate(e) for n, e in A.items()}; V = np.concatenate(V); table(A, 'SIMULATED video, all pictures (constant offset per clip taken out)'); table({n: np.where(V > .06, e, np.nan) for n, e in A.items()}, 'SIMULATED video, only joints moving more than 6 cm per picture (1.8 m/s)'); table({n: np.where(V > .12, e, np.nan) for n, e in A.items()}, 'SIMULATED video, only joints moving more than 12 cm per picture (3.6 m/s)')
