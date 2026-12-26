"""python train.py <name> [--steps N] [--w 112] ... Trains on test/out/drums/chart/shards/train-*.npz, tests on shards/test-*.npz. Checkpoints and log next to it; stop and rerun to continue."""
import os, sys, glob, json, time, argparse, threading, queue
import numpy as np, torch, torch.nn.functional as F
from kits import OUT
from front import FPS, SCALE, BANDS
from model import Ears, NC, macs, load
from score import pick, match, GROUPS, NAMES
ap = argparse.ArgumentParser(); ap.add_argument('name'); ap.add_argument('--steps', type=int, default=20000); ap.add_argument('--w', type=int, default=112); ap.add_argument('--c1', type=int, default=16); ap.add_argument('--c2', type=int, default=24); ap.add_argument('--dil', default='1,2,4,8,16,1,2'); ap.add_argument('--bs', type=int, default=24); ap.add_argument('--len', type=int, default=640); ap.add_argument('--lr', type=float, default=2.5e-3); ap.add_argument('--init'); ap.add_argument('--eval', action='store_true'); ap.add_argument('--real', type=float, default=0); ap.add_argument('--shards', default='train'); ap.add_argument('--on'); A = ap.parse_args() if __name__ == '__main__' else None
torch.backends.cudnn.benchmark = True; torch.cuda.set_per_process_memory_fraction(.24)
class Data:
    """All shards in memory as uint8; new shards are picked up while training."""
    def __init__(s, pat): s.pat = pat; s.seen = set(); s.X = []; s.Y = []; s.refresh()
    def refresh(s):
        for p in sorted(glob.glob(os.path.join(OUT, 'shards', s.pat))):
            if p in s.seen or p.endswith('.tmp.npz'): continue
            try: z = np.load(p); X, ev, ok = z['X'], z['ev'], z['ok']
            except Exception as e: print('skip', p, e); continue
            s.seen.add(p); n, T = X.shape[:2]; i, f = ev[:, 0].astype(int), ev[:, 1] * FPS; c = ev[:, 2].astype(int); v = ev[:, 3]; k = np.round(f).astype(int); Y = np.zeros((n, T, NC), np.uint8); V = np.zeros((n, T, NC), np.uint8); O = np.zeros((n, T, NC), np.int8)   # Y: 0 nothing, 1 beside, 2 hit, 9 ignore
            for d in (-3, -2, -1, 0, 1, 2, 3):
                j = k + d; g = (v < 0) & (j >= 0) & (j < T); Y[i[g], j[g], c[g]] = 9
            for d in (1, -1, 0):
                j = k + d; g = (v >= 0) & (j >= 0) & (j < T); g &= (Y[i, np.clip(j, 0, T - 1), c] != 2) | (d == 0); Y[i[g], j[g], c[g]] = 2 if d == 0 else 1; V[i[g], j[g], c[g]] = np.clip(v[g] * 255, 0, 255); O[i[g], j[g], c[g]] = np.clip((f - j)[g] * 80, -127, 127)
            Y[~np.repeat(ok[:, None], T, 1)] = 9; s.X.append(X); s.Y.append((Y, V, O))
        s.n = [len(x) for x in s.X[:len(s.Y)]]; return s
    def batch(s, r, bs, L):
        n = s.n; k = r.choice(len(n), bs, p=np.array(n) / sum(n)); o = []
        for q in k: i = int(r.integers(s.n[q])); a = int(r.integers(s.X[q].shape[1] - L)); o.append((s.X[q][i, a:a + L], *(y[i, a:a + L] for y in s.Y[q])))
        return [torch.from_numpy(np.stack(x)) for x in zip(*o)]
    def stream(s, seed, bs, L, threads=3):
        """Batches made ahead of time, so that a busy machine does not leave the graphics card waiting."""
        q = queue.Queue(24)
        def work(k):
            r = np.random.default_rng([seed, k])
            while True: q.put(s.batch(r, bs, L))
        for k in range(threads): threading.Thread(target=work, args=(k,), daemon=True).start()
        while True: yield [x.cuda(non_blocking=True) for x in q.get()]
def loss_fn(m, x, y, v, o, train=True):
    x = x.float() / SCALE
    if train:   # another desk: tilt, level, a missing band
        B = x.shape[0]; e = torch.randn(B, 1, 5, device=x.device) * .06; e = F.interpolate(e, BANDS, mode='linear', align_corners=True); x = torch.where(x > .15, (x + e).clamp(min=0), x)
        if torch.rand(1) < .3: a = int(torch.randint(0, BANDS - 6, (1,))); x[: B // 3, :, a:a + 5] = 0
    p, q, f = m(x); t = (y == 2).float() + (y == 1).float() * .35; w = (y != 9).float() * (1 + 2.5 * (y == 2)); L = (F.binary_cross_entropy_with_logits(p, t, reduction='none') * w).sum((0, 1)) / w.sum((0, 1)).clamp(min=1); g = ((y == 1) | (y == 2)).float()
    return L.mean() * 30 + ((q - v.float() / 255) ** 2 * g).sum() / g.sum().clamp(min=1) * .5 + (F.smooth_l1_loss(f, o.float() / 80, reduction='none') * g).sum() / g.sum().clamp(min=1) * .3
@torch.no_grad()
def curves(m, X, bs=16):
    P = []; O = []; V = []
    for i in range(0, len(X), bs):
        with torch.autocast('cuda', torch.float16): p, v, o = m(torch.from_numpy(X[i:i + bs]).cuda().float() / SCALE)
        P.append(torch.sigmoid(p.float()).cpu().numpy()); O.append(o.float().cpu().numpy()); V.append(v.float().cpu().numpy())
    return np.concatenate(P), np.concatenate(O), np.concatenate(V)
def merge(l, gap=.03):
    l = sorted(l); o = []
    for x in l:
        if o and x[0] - o[-1][0] < gap:
            if x[1] > o[-1][1]: o[-1] = x
        else: o.append(x)
    return o
def test(m, files, tol=.03, ths=np.arange(.1, .9, .05), verbose=True):
    """Best threshold and F1 for every group of classes."""
    m.eval(); res = {}; acc = {g: np.zeros((len(ths), 3)) for g in GROUPS}; errs = {g: [] for g in GROUPS}
    for p in files:
        z = np.load(p); X, ev, ok = z['X'], z['ev'], z['ok']; P, O, V = curves(m, X)
        for i in range(len(X)):
            e = ev[ev[:, 0] == i]; c = [pick(P[i, :, k], O[i, :, k], ths[0]) for k in range(NC)]
            for g, l in GROUPS.items():
                ks = [NAMES.index(n) for n in l]
                if not all(ok[i, k] for k in ks): continue
                s = np.isin(e[:, 2], ks); ref = [x[0] for x in merge([(t, 1) for t in e[s & (e[:, 3] >= 0), 1]])]; ign = list(e[s & (e[:, 3] < 0), 1]); est = [x for k in ks for x in c[k]]
                for j, th in enumerate(ths):
                    q = [x[0] for x in merge([x for x in est if x[1] >= th])]; tp, fp, fn, er = match(q, ref, tol, ign); acc[g][j] += (tp, fp, fn)
                    if abs(th - .4) < .01: errs[g] += er
    for g, a in acc.items():
        f = 2 * a[:, 0] / np.maximum(1, 2 * a[:, 0] + a[:, 1] + a[:, 2]); j = int(f.argmax()); tp, fp, fn = a[j]; res[g] = dict(f=round(float(f[j]), 3), th=round(float(ths[j]), 2), p=round(tp / max(1, tp + fp), 3), r=round(tp / max(1, tp + fn), 3), n=int(tp + fn), ms=round(1000 * float(np.std(errs[g])), 1) if errs[g] else None, bias=round(1000 * float(np.mean(errs[g])), 1) if errs[g] else None)
    m.train()
    if verbose: print('   '.join(f"{g} {r['f']:.3f}" for g, r in res.items() if r['n']), flush=True)
    return res
def main():
    d = os.path.join(OUT, 'runs', A.name); os.makedirs(d, exist_ok=True); m = Ears(A.w, A.c1, A.c2, [int(x) for x in A.dil.split(',')]).cuda(); print(A.name, sum(p.numel() for p in m.parameters()) / 1e3, 'k parameters', macs(m) / 1e3, 'k MAC per frame', flush=True)
    opt = torch.optim.AdamW(m.parameters(), 1e-3, weight_decay=2e-2); ck = os.path.join(d, 'last.pt'); step = 0; T = [os.path.join(OUT, f) for f in A.on.split(',')] if A.on else sorted(p for p in glob.glob(os.path.join(OUT, 'shards', 'test-*.npz')) if not p.endswith('.tmp.npz'))
    if A.init: m.load_state_dict(load(A.init, 'cuda')['m'])
    if os.path.exists(ck) and not A.eval: s = load(ck, 'cuda'); m.load_state_dict(s['m']); opt.load_state_dict(s['o']); step = s['step']; print('continuing at', step)
    if A.eval:
        s = load(os.path.join(d, 'best.pt'), 'cuda'); m = Ears(**s['cfg']).cuda(); m.load_state_dict(s['m']); r = test(m, T); [print(g, x) for g, x in r.items()]; return
    D = Data(A.shards + '-*.npz'); RD = Data('real-*.npz') if A.real else None; print(sum(D.n), 'clips', flush=True); nr = max(1, int(A.bs * A.real)) if RD else 0; bd = D.stream(step + 1, A.bs - nr, A.len); br = RD.stream(step + 2, nr, A.len, 1) if RD else None; t0 = time.time(); run = 0; sc = torch.amp.GradScaler('cuda'); ema = {k: v.clone() for k, v in m.state_dict().items()}
    while step < A.steps:
        lr = A.lr * min(1, step / 500) * .5 * (1 + np.cos(np.pi * step / A.steps)) + 1e-5; [g.__setitem__('lr', lr) for g in opt.param_groups]; b = next(bd)
        if RD: b = [torch.cat([x, y]) for x, y in zip(b, next(br))]
        with torch.autocast('cuda', torch.float16): L = loss_fn(m, *b)
        opt.zero_grad(set_to_none=True); sc.scale(L).backward(); sc.unscale_(opt); torch.nn.utils.clip_grad_norm_(m.parameters(), 2); sc.step(opt); sc.update(); run = .98 * run + .02 * L.item() if step % 50 else run; step += 1
        if step % 10 == 0:
            for k, v in m.state_dict().items(): ema[k] = v.clone() if not v.is_floating_point() else ema[k].lerp(v, .01 if step > 1000 else .1)
        if step % 500 == 0: print(step, round(run, 4), f'{time.time() - t0:.0f}s', flush=True)
        if step % 2000 == 0:
            D.refresh()
            e = Ears(**dict(w=A.w, c1=A.c1, c2=A.c2, dil=m.cfg['dil'])).cuda(); e.load_state_dict(ema); res = test(e, T); torch.save(dict(m=ema, cfg=m.cfg, res=res, step=step), os.path.join(d, 'best.pt')); json.dump(res, open(os.path.join(d, 'res.json'), 'w'), indent=1)
            torch.save(dict(m=m.state_dict(), o=opt.state_dict(), step=step), ck + '.tmp'); os.replace(ck + '.tmp', ck)
if __name__ == '__main__': main()
