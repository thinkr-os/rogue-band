"""Test pictures for comparing trackers: held-out people (never trained on) as a 720p webcam would show them, sharp and with limbs in motion. python bench.py <photos folder> <out.npz> [people]
Truth = the big teachers' joints on the sharp full-size photo, moved with the limb. So a network close to the teachers has a small home advantage; the simulated clips and COCO (people's own labels) do not have it."""
import sys, numpy as np, torch
sys.path.insert(0, __file__.rsplit('bench.py')[0]); import aug
folder, out = sys.argv[1:3]; N = int(sys.argv[3]) if len(sys.argv) > 3 else 400; T = aug.Photos(folder, test=True); ids = T.ids[:N]; torch.manual_seed(5); torch.cuda.manual_seed(5); torch.cuda.set_per_process_memory_fraction(.17); O = dict(x=[], u=[], c=[], S=[], move=[], path=[]); H = 640
with torch.no_grad():
    for mv in (0., 1.):
        for i in range(0, len(ids), 8):
            im, kp, ed = T.batch(ids[i:i + 8]); B = len(im); S = aug.scale_of(kp); v = kp[..., 2] > .25; big = 1e9; x0 = torch.where(v, kp[..., 0], big).min(1).values; x1 = torch.where(v, kp[..., 0], -big).max(1).values; y0 = torch.where(v, kp[..., 1], big).min(1).values; y1 = torch.where(v, kp[..., 1], -big).max(1).values
            size = torch.maximum(y1 - y0, x1 - x0) * 1.35; c = torch.stack([x0 + x1, y0 + y1], -1) / 2; z = torch.zeros(B, device='cuda'); g = aug.affine(c, size, z, z > 1, (H, H)); x, X, _ = aug.expose(im, kp, S, g, 24, mv); x = aug.webcam(x, .7) * aug.within(g, ed); u = aug.back(X[:, :aug.K], c, size, z, z > 1); still = aug.back(kp[:, :aug.K, :2], c, size, z, z > 1)
            O['x'].append((x * 255).round().byte().permute(0, 2, 3, 1).cpu().numpy()); O['u'].append(((u + .5) * H).cpu().numpy()); O['c'].append((kp[..., 2] * (u.abs().max(-1).values < .5)).cpu().numpy()); O['S'].append((S / size * H).cpu().numpy()); O['move'].append(np.full(B, mv))
np.savez(out, **{k: np.concatenate(v) for k, v in O.items() if v}); print({k: np.concatenate(v).shape for k, v in O.items() if v})
