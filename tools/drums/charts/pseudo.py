"""Labels for real music. A drum stem (Demucs) is far easier to read than a full mix, so the network trained on rendered clips reads the stems, and what it
is sure of there becomes the truth for the full mix; what it is unsure of is ignored. python pseudo.py <teacher.pt> [<teacher.pt> ...]
Writes shards/real-*.npz (artists used for training) and realtest.npz (held-out artists)."""
import os, sys, json, numpy as np, torch
from kits import OUT, SR, db
from front import features, level_gain, FPS, SCALE, BANDS
from model import Ears, NC, load
from score import pick, NAMES
import train
T = 2900
def main():
    pairs = {}
    for k in ("fma", "fma2"):
        if os.path.exists(os.path.join(OUT, f"pack-{k}.npy")): x = np.load(os.path.join(OUT, f"pack-{k}.npy"), mmap_mode="r"); [pairs.setdefault(m["track"], {}).__setitem__(m["part"], dict(m, x=x)) for m in json.load(open(os.path.join(OUT, f"pack-{k}.json")))]
    torch.cuda.set_per_process_memory_fraction(.24)
    M = []
    for p in sys.argv[1:]: s = load(p, 'cuda'); m = Ears(**s['cfg']).cuda().eval(); m.load_state_dict(s['m']); M.append((m, np.array([s['res'][n]['th'] if n in s['res'] else .4 for n in ('kick', 'snareonly', 'clap', 'hat', 'ohat', 'tom', 'floor', 'crash', 'ride', 'perc', 'bass')])))
    get = lambda m: m["x"][m['a']:m['a'] + m['n']].astype(np.float32) * (m['k'] / 30000); sets = {False: [], True: []}
    for i, (t, q) in enumerate(sorted(pairs.items())):
        if len(q) < 2: continue
        d, r = get(q['drums']), get(q['rest']); n = min(len(d), len(r)); d, r = d[:n], r[:n]; mix = d + r; gx = level_gain(mix); X = features(mix, SR, gx); P = 0; O = 0; V = 0; vs = 0
        # the stem as it is, and louder; a stem that is only bleed stays quiet
        gd = min(level_gain(d), gx * 5)
        for g, sp in ((gd, 1), (gd * db(-4), 1), (gd, 1.04)):
            f = features(d, SR * sp, g); a = np.minimum(255, f * SCALE + .5).astype(np.uint8)[None]
            for m, th in M:
                p, o, v = train.curves(m, a); p, o, v = p[0], o[0], v[0]
                if sp != 1: k = np.arange(len(X)) / sp; j = np.clip(np.round(k).astype(int), 0, len(p) - 1); p, o, v = p[j], (o[j] + (j - k)[:, None]) * sp, v[j]
                L = min(len(X), len(p)); z = np.zeros((len(X), NC), np.float32); z[:L] = np.where(p[:L] < th, .5 * p[:L] / th, .5 + .5 * (p[:L] - th) / (1 - th)); zo = np.zeros_like(z); zo[:L] = o[:L]; zv = np.zeros_like(z); zv[:L] = v[:L]; P = P + z; O = O + zo; V = V + zv; vs += 1
        P, O, V = P / vs, O / vs, V / vs; ev = []
        for c in range(NC - 1):
            for s, p, fr in pick(P[:, c], O[:, c], .22): ev.append((s, c, float(np.clip(V[fr, c], .05, 1)) if p >= .56 else -1))
        pad = np.zeros((T, BANDS), np.uint8); y = np.minimum(255, X * SCALE + .5).astype(np.uint8)[:T]; pad[:len(y)] = y; sets[bool(q['drums']['held'])].append((pad, [e for e in ev if e[0] < T / FPS - .02], t))
        if i % 100 == 0: print(i, len(pairs), flush=True)
    def save(l, path): ev = [(i, *e) for i, (_, el, _) in enumerate(l) for e in el]; ok = np.ones((len(l), NC), bool); ok[:, NC - 1] = False; np.savez(path + '.tmp.npz', X=np.stack([a for a, _, _ in l]), ev=np.array(ev, np.float32), ok=ok); os.replace(path + '.tmp.npz', path); e = np.array(ev); print(path, len(l), {NAMES[c]: [int(((e[:, 2] == c) & (e[:, 3] >= 0)).sum()), int(((e[:, 2] == c) & (e[:, 3] < 0)).sum())] for c in range(NC)}, flush=True)
    for k in range(0, len(sets[False]), 200): save(sets[False][k:k + 200], os.path.join(OUT, 'shards', f'real-{k // 200}.npz'))
    if sets[True]: save(sets[True], os.path.join(OUT, 'realtest.npz'))
if __name__ == '__main__': main()
