"""Makes confidence mean something: about the chance that the joint is within 5 cm of the truth. Measured on held-out people, half of them in motion. python calibrate.py <run.pt> <photos folder>   (writes the result into the checkpoint, export.py passes it on)
The tip of a stick gets a scale of its own: there it also has to mean that there is a stick at all."""
import sys, os, numpy as np, torch
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import rtm, aug
d = 'cpu'; torch.set_num_threads(4); pt, folder = sys.argv[1:3]; q = torch.load(pt, map_location='cpu', weights_only=False); body = q['kind'] == 'body'; hw = tuple(q['hw']); m = rtm.eye(q).to(d).eval(); T = aug.Photos(folder, test=True); win = 5 if body else 6; E, C, TE, TC = [], [], [], []; torch.manual_seed(3); pass
with torch.no_grad():
    for r in range(4):
        for i in range(0, len(T.ids), 32):
            im, kp, ed = T.batch(T.ids[i:i + 32], d); s = float(r % 2)
            if body: x, u, c, z = aug.body_batch(im, kp, ed, hw, train=False, strength=s); keep = slice(0, 17)
            else: w = (torch.arange(len(im), device=d) + r) % 4; x, u, c, z = aug.limb_batch(im, kp, ed, w, hw, train=False, strength=s); keep = [0, 1, 4, 5]
            o = m(x); (px, qx), (py, qy) = rtm.decode(o[0], win), rtm.decode(o[1], win); e = (torch.stack([px, py], -1) - .5 - u).norm(dim=-1) * (z / aug.scale_of(kp))[:, None] * 50; seen = (c >= 0); e = torch.where((c > .5) & (u.abs().max(-1).values < .5), e, 99.); ask = seen & ((c > .5) | (c < .1)); (TE.append(e[ask[:, 8], 8].cpu().numpy()), TC.append((qx * qy)[ask[:, 8], 8].cpu().numpy())) if not body and q['K'] > 8 else 0; e, k, ask = e[:, keep], (qx * qy)[:, keep], ask[:, keep]; E.append(e[ask].cpu().numpy()); C.append(k[ask].cpu().numpy())
def fit(E, C, near, note=''):
    """Logistic curve from the network's certainty to the chance of being right. Newton, but only steps that make it better."""
    e, c = np.concatenate(E), np.concatenate(C).clip(1e-4, 1 - 1e-4); y = (e < near).astype(float); x = np.log(c / (1 - c)); v = np.array([1., 0.])
    def loss(v): z = v[0] * x + v[1]; return (np.logaddexp(0, z) - y * z).mean() + 1e-4 * (v[0] - 1) ** 2
    for _ in range(60):
        p = 1 / (1 + np.exp(-(v[0] * x + v[1]))); w = p * (1 - p); g = np.array([((p - y) * x).mean() + 2e-4 * (v[0] - 1), (p - y).mean()]); H = np.array([[(w * x * x).mean() + 2e-4, (w * x).mean()], [(w * x).mean(), w.mean()]]) + np.eye(2) * 1e-6; d = np.linalg.solve(H, g); t = 1.
        while t > 1e-6 and loss(v - t * d) > loss(v): t /= 2
        v = v - t * d
    a, b = v; assert .02 < a < 20 and abs(b) < 20, f'calibration makes no sense: {a} {b}'
    p = 1 / (1 + np.exp(-(a * x + b))); print(f'{note}a {a:.3f} b {b:.3f}, {len(e)} joints; says -> is (share)')
    for lo, hi in ((0, .2), (.2, .4), (.4, .6), (.6, .8), (.8, .9), (.9, .95), (.95, 1.01)): s = (p >= lo) & (p < hi); print(f'  {lo:.2f}..{hi:.2f}: {p[s].mean() if s.any() else 0:.2f} -> {y[s].mean() if s.any() else 0:.2f}  ({s.mean():.3f})')
    return a, b, e, c
a, b, e, c = fit(E, C, 5); np.savez(pt[:-3] + '.cal.npz', e=e, c=c); cal = dict(a=round(float(a), 4), b=round(float(b), 4), min=round(float(1 / (1 + np.exp(-(np.log(.25 / .75) - b) / a))), 4) if not body else .1)
if TE: a, b, e, c = fit(TE, TC, 7, 'tip of the stick: '); cal['tip'] = dict(a=round(float(a), 4), b=round(float(b), 4))
q['meta'] = dict(win=win, cal=cal); torch.save(q, pt); print('done', q['meta'])
