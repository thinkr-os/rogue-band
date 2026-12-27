"""python tools/drums/train/train.py <run> [--steps 9000] [--c 64] [--workers 3 1] [--init other run]      Trains both nets at once, in one process with one thread per worker (hands, feet), on the processor. Checkpoints <run>-hand.pt and <run>-foot.pt in test/out/drums/strike/runs every 100 steps; the same command goes on where it stopped. Saves and stands still while the player's game is open (guard.py)."""
import argparse, os, sys, time
os.environ.setdefault('OMP_NUM_THREADS', '1')
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from data import idle, ROOT
from clips import cached, NF, NH
from features import FOOT, GONE
from guard import wait
OUT = os.path.join(ROOT, 'test/out/drums/strike')


class Loader:
    """Batches of streams of similar length, on the graphics card."""
    def __init__(s, S, what, dev, train=True, seed=0, dear=1.):
        import torch; s.torch = torch; s.L = S.hands if what == 'hand' else S.feet; s.C = S.clips; s.what = what; s.dev = dev; s.rng = np.random.default_rng(seed); s.train = train; s.dear = dear; s.len = np.array([len(x['x']) for x in s.L])
    def batches(s, frames):
        """Index lists: similar lengths together, about `frames` pictures each."""
        k = np.argsort(s.len + (s.rng.uniform(0, 25, len(s.len)) if s.train else 0)); B = []; i = 0
        while i < len(k): n = max(1, frames // int(s.len[k[min(i + 32, len(k) - 1)]] + 1)); B.append(k[i:i + n]); i += n
        if s.train: s.rng.shuffle(B)
        return B
    def get(s, k, know=None):
        t = s.torch; L = [s.L[i] for i in k]; T = max(len(x['x']) for x in L); n = len(L); f = L[0]['x'].shape[1]; X = np.zeros((n, T, f + (11 if s.what == 'hand' else 0)), 'f4'); Y = np.zeros((n, T, 3), 'f4'); M = np.zeros((n, T, 3), 'f4'); A = np.full((n, T, 3), np.nan, 'f4')
        for i, x in enumerate(L):
            m = len(x['x']); X[i, :m, :f] = x['x']; Y[i, :m] = x['trig']; M[i, :m] = x['mask'] * (1 + (s.dear - 1) * x['rest'][:, None]); A[i, :m] = x['about']
            if s.what == 'hand':
                c = s.C[x['clip']]; kn = (s.rng.random() < .65) if know is None else know; p, flag = c['places'][s.rng.integers(2) if s.train else 0] if kn else (c['home'], 0.)
                X[i, :m, f:f + 10] = np.clip((x['w'].astype('f4')[:, None] - p[None]) * [1 if x['side'] else -1, 1], -4, 4).reshape(m, 10); X[i, :m, f + 10] = flag
            elif s.train and s.rng.random() < .15: X[i][:, FOOT] = 0; X[i][:, GONE] = 1
        return [t.from_numpy(v).to(s.dev, non_blocking=True) for v in (X, Y, M, A)]


def loss(o, Y, M, A, what):
    import torch, torch.nn.functional as F
    n = M.clamp(max=1).sum() + 1; a = (F.binary_cross_entropy_with_logits(o[..., :3], Y, reduction='none') * M).sum() / n * 20; on = ~torch.isnan(A[..., 0]); o = o[on]; A = A[on]
    if not len(A): return a
    # what matters are the pictures in which the hit goes out: 40 ms before it to 60 ms after it
    w = torch.exp(-((A[:, 0] + .005) / .06) ** 2) + .05; w = w / w.sum(); b = o[:, 4].clamp(-4, 2); t = ((o[:, 3] - A[:, 0] / .05).abs() * torch.exp(-b) + b)
    l = a + .5 * (t * w).sum() + .5 * ((o[:, -1] - A[:, 2]).abs() * w).sum()
    return l + .5 * (F.cross_entropy(o[:, 5:10], A[:, 1].long(), reduction='none') * w).sum() if what == 'hand' else l


def outputs(net, S, what, dev='cpu', know=True, frames=40000):
    """Raw outputs per stream, in the order of S.hands / S.feet."""
    import torch; L = Loader(S, what, dev, train=False); R = [None] * len(L.L)
    with torch.no_grad():
        for k in L.batches(frames):
            wait(); o = net(L.get(k, know)[0]).float().cpu().numpy()
            for i, j in enumerate(k): R[j] = o[i, :L.len[j]]
    return R


def learn(what, a, S, V, workers, R=None):
    """One net. Each worker is a thread with a share of the batch and gradients of its own; they only meet once a step, so a busy PC slows them down but never makes them wait for each other for long."""
    import copy, torch; from concurrent.futures import ThreadPoolExecutor; from net import Strike; from score import decode, Tally, quiet
    n_in, n_out = (NH + 11, 11) if what == 'hand' else (NF, 6); torch.manual_seed(1); net = Strike(n_in, n_out, a.c); path = os.path.join(OUT, 'runs', f'{a.run}-{what}.pt'); L = [Loader(S, what, 'cpu', seed=[len(what) + ord(what[0]), i, int(time.time())], dear=a.dear) for i in range(workers)]; step = 0; steps = a.steps if what == 'hand' else a.steps * 2 // 3; log = lambda x: print(f'{what} {x}', flush=True)
    x = np.concatenate([L[0].get(k)[0].numpy().reshape(-1, n_in) for k in L[0].batches(20000)[:12]]); x = x[np.abs(x).sum(1) > 0]; net.mean[:] = torch.from_numpy(x.mean(0)); net.gain[:] = torch.from_numpy(1 / np.maximum(x.std(0), .05))
    opt = torch.optim.AdamW(net.parameters(), a.lr, weight_decay=1e-3); start = path if os.path.exists(path) else os.path.join(OUT, 'runs', f'{a.init}-{what}.pt') if a.init else ''
    if start: c = torch.load(start, weights_only=False); net.load_state_dict(c['net']); 
    if start == path and start: opt.load_state_dict(c['opt']); step = c['step']; log(f'goes on at {step}')
    ema = copy.deepcopy(net) if not start else copy.deepcopy(net); 
    if start and 'raw' in c: net.load_state_dict(c['raw'])
    twins = [net] + [copy.deepcopy(net) for _ in range(workers - 1)]
    for t in twins[1:]:
        for p, q in zip(t.parameters(), net.parameters()): p.data = q.data
    B = [[] for _ in L]; pool = ThreadPoolExecutor(workers)
    def part(i):
        if not B[i]: B[i] = L[i].batches(a.frames)
        for p in twins[i].parameters(): p.grad = None
        X, Y, M, A = L[i].get(B[i].pop()); 
        with torch.autocast('cpu', torch.bfloat16): o = twins[i](X)
        l = loss(o.float(), Y, M, A, what); l.backward(); return float(l.detach())
    def check(V):
        o = outputs(ema, V, what); y = Tally()
        for x, q in zip(V.hands if what == 'hand' else V.feet, o): c = V.clips[x['clip']]; h = c['hits']; y.add(decode(c['t'], q), h[h[:, 1] == x.get('code', x['side'])], quiet(c['meta'], c['t'][0], c['t'][-1]))
        return y
    def save(): torch.save(dict(net=ema.state_dict(), raw=net.state_dict(), opt=opt.state_dict(), step=step, cfg=net.cfg, what=what), path + '.tmp'); os.replace(path + '.tmp', path)
    run = 0.; n = 0; t0 = time.time()
    while step < steps:
        t0 += wait(save)
        for g in opt.param_groups: g['lr'] = float(a.lr * min(1, (step + 1) / 200) * (.5 + .5 * np.cos(np.pi * min(1, step / steps))) + 1e-5)
        l = list(pool.map(part, range(workers)))
        for ps in zip(*[t.parameters() for t in twins]):
            for q in ps[1:]: ps[0].grad.add_(q.grad)
            ps[0].grad.div_(workers)
        torch.nn.utils.clip_grad_norm_(net.parameters(), 1.); opt.step(); step += 1; run += sum(l) / workers; n += 1; k = min(.998, step / (step + 20))
        with torch.no_grad():
            for p, q in zip(ema.parameters(), net.parameters()): p.lerp_(q, 1 - k)
        if step % 100 == 0 or step == steps: save(); log(f'{step} loss {run / n:.3f} {time.time() - t0:.0f} s' + (f'  | {check(V)}' + (f'\n{what}      films: {check(R)}' if R and R.clips else '') if step % 500 == 0 or step == steps else '')); run = 0.; n = 0


def main():
    p = argparse.ArgumentParser(); p.add_argument('run'); p.add_argument('--steps', type=int, default=9000); p.add_argument('--c', type=int, default=64); p.add_argument('--lr', type=float, default=2.5e-3); p.add_argument('--shards', type=int, default=0); p.add_argument('--frames', type=int, default=16000); p.add_argument('--workers', type=int, nargs=2, default=[3, 1]); p.add_argument('--init', default=''); p.add_argument('--data', default=os.path.join(OUT, os.environ.get('STRIKE_DATA', 'data'))); p.add_argument('--films', default='train1', help='sets of rendered films, tracked by the real tracker, to mix in; - for none'); p.add_argument('--tracks', default='j', help='folder of the .joints inside each set of films: a new tracker gets a new one'); p.add_argument('--dear', type=float, default=4., help='how many times worse a false hit is while nobody drums'); p.add_argument('--copies', type=int, default=12); a = p.parse_args(); idle()
    import torch; from threading import Thread
    torch.set_num_threads(1); t0 = time.time(); S = cached(a.data, 'train', a.shards); V = cached(a.data, 'validation', 3, 2); R = None
    if a.films != '-': from real import real; k = len(S.clips); q, nets, n = real(a.films.split(','), a.copies, tracks=a.tracks); S.join(q); R = real(['val1', 'tipsval'], tracks=a.tracks)[0]; print(f'{n} films of {nets} make {len(S.clips) - k} clips; {len(R.clips)} films to check with', flush=True)
    os.makedirs(os.path.join(OUT, 'runs'), exist_ok=True); print(f'{len(S.clips)} clips, {len(S.hands)} hands, {len(S.feet)} feet, read in {time.time() - t0:.0f} s', flush=True)
    W = [Thread(target=learn, args=(w, a, S, V, k, R)) for w, k in zip(('hand', 'foot'), a.workers) if k]; [w.start() for w in W]; [w.join() for w in W]; print('done', flush=True)


if __name__ == '__main__': main()
