"""Trains the note ears. python test/parts/train.py --data test/out/band --out test/out/band/parts/run1 --steps 12000 [--init ckpt.pt] [--pack a,b]
Stopped at any time it carries on from the last 250 steps when started again with the same --out.
Every batch is mixed afresh on the GPU: an instrument (or two) next to a band, drums and voices, then taken out again by an imitation of a
separator: soft masks that are blurred, noisy and leaky, so the ears learn what bleed looks like and to check the stem against the mix."""
import argparse, math, os, sys, time, json
import numpy as np, torch, torch.nn as nn, torch.nn.functional as F
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import front, loader
SR, FPS, NP, P0, SECS = 24000, front.FPS, front.NP, front.P0, loader.SECS

class Net(nn.Module):
    def __init__(self, c=32, dil=(1, 1, 2, 2, 4, 1), g=32, k=3):
        super().__init__(); self.c, self.dil, self.g, self.k = c, dil, g, k
        self.i = nn.Conv2d(48, c, 1, bias=False); self.ib = nn.BatchNorm2d(c)
        self.t = nn.ModuleList(nn.Conv2d(c, c, (5, 1), dilation=(d, 1), padding=(2 * d, 0), groups=c, bias=False) for d in dil)
        self.p = nn.ModuleList(nn.Conv2d(c, c, (1, 9), padding=(0, 4), groups=c, bias=False) for d in dil)
        self.w = nn.ModuleList(nn.Conv2d(c, c, 1, bias=False) for d in dil); self.b = nn.ModuleList(nn.BatchNorm2d(c) for d in dil)
        self.h = nn.Conv2d(c, 2, 1); self.g0 = nn.Conv1d(2 * c, g, 1); self.h0 = nn.Conv1d(g, k, 5, padding=2)
        nn.init.constant_(self.h.bias, -4); nn.init.constant_(self.h0.bias, -2)
    def forward(self, x):
        x = F.relu(self.ib(self.i(x)))
        for t, p, w, b in zip(self.t, self.p, self.w, self.b): x = x + F.relu(b(w(p(t(x)))))
        return self.h(x), self.h0(F.relu(self.g0(torch.cat([x.mean(3), x.amax(3)], 1))))   # (B,2,T,P), (B,k,T)

class Augment:
    def __init__(self, dev, rng):
        self.d, self.r = dev, rng; self.fr = {fs: front.Front(fs).to(dev) for fs in (22050, 24000)}; self.win = torch.hann_window(2048, device=dev); self.g = torch.Generator(dev); self.g.manual_seed(1)
    def rand(self, *s): return torch.rand(*s, device=self.d, generator=self.g)
    def randn(self, *s): return torch.randn(*s, device=self.d, generator=self.g)
    def resample(self, x, start, ratio, L):
        pos = start[:, None] + torch.arange(L, device=self.d)[None].double() * ratio[:, None]; i = torch.floor(pos); f = (pos - i).float(); i = i.long(); o = 0
        for k in range(-5, 7): u = k - f; o = o + x.gather(1, (i + k).clamp(0, x.shape[1] - 1)) * torch.sinc(u) * (.5 + .5 * torch.cos(math.pi * u / 6.5))
        return o
    def curve(self, B, n, db, knots=9):
        """random smooth gain over log frequency"""
        k = self.randn(B, 1, knots) * db; f = torch.linspace(0, SR / 2, n, device=self.d).clamp(min=30); p = (torch.log(f / 30) / math.log(SR / 60)) * 2 - 1; g = F.grid_sample(k[:, :, None], torch.stack([p, torch.zeros_like(p)], -1)[None, None].expand(B, 1, n, 2), mode='bilinear', align_corners=True)[:, 0, 0]; return 10 ** (g / 20)
    def color(self, x, db): X = torch.fft.rfft(x); return torch.fft.irfft(X * self.curve(len(x), X.shape[1], db), x.shape[1])
    def rms(self, x): return x.pow(2).mean(1, keepdim=True).sqrt() + 1e-5
    def amp(self, x):
        """fuzz box and speaker"""
        B, n = x.shape; X = torch.fft.rfft(x); f = torch.linspace(0, SR / 2, X.shape[1], device=self.d)[None]; r0 = self.rms(x); hp = f / (f + 80 + 140 * self.rand(B, 1)); y = torch.fft.irfft(X * hp * (1 + 2 * torch.exp(-((f - 800) / 600) ** 2)), n); y = y / self.rms(y); y = torch.tanh(y * 10 ** (.2 + 1.5 * self.rand(B, 1)) + .15 * self.rand(B, 1)); Y = torch.fft.rfft(y); fc = 2800 + 3000 * self.rand(B, 1)
        y = torch.fft.irfft(Y * (f / (f + 70)) / (1 + (f / fc) ** 4), n); return y / self.rms(y) * r0
    def room(self, x):
        B, n = x.shape; m = int(1.6 * SR); t = torch.arange(m, device=self.d)[None] / SR; ir = self.randn(B, m) * torch.exp(-t * (2.5 + 9 * self.rand(B, 1))) * (t > .008 + .03 * self.rand(B, 1)); ir = ir / ir.pow(2).sum(1, keepdim=True).sqrt(); N = 163840 if n + m <= 163840 else n + m; w = torch.fft.irfft(torch.fft.rfft(x, N) * torch.fft.rfft(ir, N), N)[:, :n]; return x + w * 10 ** ((-22 + 16 * self.rand(B, 1)) / 20)
    def separate(self, t, r):
        B, n = t.shape; S = lambda x: torch.stft(x, 2048, 512, window=self.win, return_complex=True); T, R = S(t), S(r); a, b = T.abs(), R.abs(); kf, kt = [(1, 1), (3, 1), (3, 3), (7, 3), (9, 5)][int(self.r.integers(5))]
        if kf * kt > 1: a, b = (F.avg_pool2d(v[:, None], (kf, kt), 1, (kf // 2, kt // 2))[:, 0] for v in (a, b))
        q = 1 + self.rand(B, 1, 1); lg = q * (torch.log(a + 1e-5) - torch.log(b + 1e-5)); nz = F.interpolate(self.randn(B, 1, 24, 40), a.shape[1:], mode='bilinear')[:, 0] * 1.6 * self.rand(B, 1, 1) + self.randn(*a.shape) * .7 * self.rand(B, 1, 1); M = torch.sigmoid(lg + nz + (self.rand(B, 1, 1) - .4) * 2.5)
        hole = F.interpolate(self.rand(B, 1, 5, 24), a.shape[1:], mode='nearest')[:, 0]; M = M * torch.where(hole < .06 * self.rand(B, 1, 1), .25, 1.); e = torch.istft((T + R) * M, 2048, 512, window=self.win, length=n); return e + r * 10 ** ((-55 + 33 * self.rand(B, 1)) / 20)
    def level(self, m):
        e = m[:, :m.shape[1] // 512 * 512].reshape(len(m), -1, 512).pow(2).mean(2).sqrt(); return (.2 / (torch.quantile(e, .9, 1) + 1e-5)).clamp(max=60)[:, None]
    def __call__(self, b):
        r = self.r; fs = b['fs']; B = len(b['t']); L = int(SECS * fs); g = lambda x: torch.from_numpy(x).to(self.d, non_blocking=True); st, ra = torch.full((B,), 32., device=self.d, dtype=torch.float64), g(b['ratio']); t, s = self.resample(g(b['t']), st, ra, L), self.resample(g(b['s']), st, ra, L); lab = [g(x) for x in b['lab']]; dist = g(b['dist']); real = g(b['real']); t0, s0 = t, s
        if dist.any(): t = torch.where(dist[:, None], self.amp(t), t)
        t = self.color(t, 4); s = self.color(s, 3); wet = torch.from_numpy(r.random(B) < .3).to(self.d); t = torch.where(wet[:, None], self.room(t), t)
        t = t / self.rms(t); has = (s.abs().amax(1, keepdim=True) > 1e-4); s = torch.where(has, s / self.rms(s), 0) * 10 ** ((-9 + 20 * self.rand(B, 1)) / 20); gone = torch.from_numpy(r.random(B) < .07).to(self.d) & has[:, 0] & ~real; t = torch.where(gone[:, None], t * 0, t); mix = t + s
        est = self.separate(t, s); clean = torch.from_numpy(r.random(B) < .15).to(self.d)[:, None]; est = torch.where(clean, t, est); est = torch.where(gone[:, None], s * 10 ** ((-34 + 22 * self.rand(B, 1)) / 20) * 1 + .3 * est, est); est = torch.where(real[:, None], t0, est); mix = torch.where(real[:, None], t0 + s0, mix)   # these come from real nets and stay as they are
        for x in lab[:2]: x[gone] = 0
        lab[3][gone] = 0; lab[4][gone, 1:] = 0
        g = self.level(mix) * 10 ** ((-3 + 6 * self.rand(B, 1)) / 20); lo = 10 ** (-(self.rand(B, 1) ** 3) * 14 / 20); return front.gather(self.fr[fs](est * g * lo), self.fr[fs](mix * g)), lab

def loss_of(out, lab, parts=False):
    y, h = out; on, snd, mask, hd, hm = lab; T = min(y.shape[2], on.shape[1]); y, h = y[:, :, :T], h[:, :, :T]; bce = F.binary_cross_entropy_with_logits
    a = (bce(y[:, 0], on[:, :T], reduction='none') * (1 + 5 * on[:, :T]) * mask[:, :T]).sum(2).mean(); b = (bce(y[:, 1], snd[:, :T], reduction='none')).sum(2).mean() * .25; c = bce(h[:, 0], hd[:, 0, :T], reduction='none').mul((1 + 2 * hd[:, 0, :T]) * hm[:, 0, :T]).mean() * 1.5; d = bce(h[:, 1:], hd[:, 1:, :T], reduction='none').mul(hm[:, 1:, :T]).sum() / (hm[:, 1:, :T].sum() + 1) * .15
    return a + b + c + d, [v.detach() for v in (a, b, c, d)]

def peaks(x, th, w=2):
    m = F.max_pool1d(x[None].T if x.ndim == 1 else x.T[:, None], 2 * w + 1, 1, w); m = m[:, 0].T if x.ndim > 1 else m[0]; return (x >= m) & (x > th)
def match(a, b, tol):
    """one to one, both sorted"""
    i = j = n = 0
    while i < len(a) and j < len(b):
        d = a[i] - b[j]
        if abs(d) <= tol: n += 1; i += 1; j += 1
        elif d < 0: i += 1
        else: j += 1
    return n
@torch.no_grad()
def validate(net, aug, bank, seed=5, n=96):
    """held-out material through the same imitation of a separator: note P R F (pitch and +-50 ms) and strike P R F (+-40 ms)"""
    r = np.random.default_rng(seed); keep = (aug.r, bank.rng, bank.p, bank.by, bank.tracks, bank.pitched, bank.plain); aug.r = bank.rng = r; aug.g.manual_seed(99); res = {}; pool = bank.val
    for s in sorted({i['set'] for i in pool}):
        bank.setup([i for i in pool if i['set'] == s]); bank.p = {s: 1}; c = np.zeros(6)
        for _ in range(n // 12):
            x, lab = aug(bank.batch(12)); y, h = net(x); y, h, on, hd = torch.sigmoid(y[:, 0]).cpu(), torch.sigmoid(h[:, 0]).cpu(), lab[0].cpu(), lab[3][:, 0].cpu()
            for b in range(len(y)):
                T = min(y.shape[1], on.shape[1]); P, Q = peaks(y[b, :T], .4), peaks(on[b, :T], .5)
                for p in torch.nonzero(P.any(0) | Q.any(0))[:, 0]: u, v = torch.nonzero(P[:, p])[:, 0].tolist(), torch.nonzero(Q[:, p])[:, 0].tolist(); c[:3] += [match(u, v, 4), len(u), len(v)]
                u, v = torch.nonzero(peaks(h[b, :T], .4))[:, 0].tolist(), torch.nonzero(peaks(hd[b, :T], .5))[:, 0].tolist(); c[3:] += [match(u, v, 3), len(u), len(v)]
        f = lambda m, a, b: (m / max(1, a), m / max(1, b), 2 * m / max(1, a + b)); res[s] = [round(float(v), 3) for v in f(*c[:3]) + f(*c[3:])]
    aug.r, bank.rng, bank.p, bank.by, bank.tracks, bank.pitched, bank.plain = keep; return res

if __name__ == '__main__':
    ap = argparse.ArgumentParser(); A = ap.add_argument; A('--data'); A('--out'); A('--steps', type=int, default=12000); A('--batch', type=int, default=12); A('--lr', type=float, default=3e-3); A('--init'); A('--pack', default='pack'); A('--sets', default='synth,guitarset,slakh,gtechs,nets'); A('--rest', type=float, default=.2); A('--c', type=int, default=32); A('--seed', type=int, default=1); A('--jobs', type=int, default=3); a = ap.parse_args()
    try: import ctypes; ctypes.windll.kernel32.SetPriorityClass(ctypes.windll.kernel32.GetCurrentProcess(), 0x40)
    except Exception: pass
    import multiprocessing as mp; torch.set_num_threads(2); torch.manual_seed(a.seed); dev = 'cuda'; torch.cuda.set_per_process_memory_fraction(2.5 / 12); torch.backends.cudnn.benchmark = True; os.makedirs(a.out, exist_ok=True); sets = a.sets.split(',')
    q = mp.Queue(8); ps = [mp.Process(target=loader.work, args=(a.data, a.seed * 100 + i, a.batch, sets, q, a.pack), daemon=True) for i in range(a.jobs)]; [p.start() for p in ps]
    rng = np.random.default_rng(a.seed); bank = loader.Bank(a.data, rng, sets, a.pack); print({k: len(v) for k, v in bank.by.items()}, 'bleed', len(bank.bleed), 'held out', bank.hold, len(bank.val), flush=True); aug = Augment(dev, rng); net = Net(a.c).to(dev)
    if a.init: net.load_state_dict(torch.load(a.init, weights_only=True)['net'])
    ema = Net(a.c).to(dev); ema.load_state_dict(net.state_dict()); opt = torch.optim.AdamW(net.parameters(), a.lr, weight_decay=1e-3, betas=(.9, .98)); t0 = time.time(); run = torch.zeros(5, device=dev); first, keep = 1, a.out + '/state.pt'
    if os.path.exists(keep): c = torch.load(keep, weights_only=True); net.load_state_dict(c['net']); ema.load_state_dict(c['ema']); opt.load_state_dict(c['opt']); first = c['step'] + 1; print('carrying on from step', c['step'], flush=True)
    def store(path, what): torch.save(what, path + '.tmp'); os.replace(path + '.tmp', path)
    def manners():
        """how long to pause after a step, in steps: none with the game closed, a lot during a song, and never several steps in one go then"""
        try: t = open(os.path.join(os.environ['TEMP'], 'rbtest', 'state.txt')).read().strip()
        except OSError: t = 'busy'
        return 0 if t == 'free closed' else a.rest if t.startswith('free') else 1.5
    air = manners()
    for s in range(first, a.steps + 1):
        for g in opt.param_groups: g['lr'] = a.lr * min(1, s / 300) * (.5 + .5 * math.cos(math.pi * s / a.steps)) + 1e-5
        b = q.get(); w = time.time(); x, lab = aug(b); l, parts = loss_of(net(x), lab); opt.zero_grad(set_to_none=True); l.backward(); nn.utils.clip_grad_norm_(net.parameters(), 2.); opt.step(); run += torch.stack([l.detach(), *parts]); k = min(.999, s / (s + 100))
        with torch.no_grad():
            for u, v in zip(ema.state_dict().values(), net.state_dict().values()): u.copy_(u * k + v * (1 - k)) if u.dtype.is_floating_point else u.copy_(v)
        if s % 10 == 0: air = manners()
        if air: torch.cuda.synchronize(); time.sleep(air * min(.5, time.time() - w))   # leave the GPU some air: somebody is playing
        if s % 200 == 0: print(s, f'{time.time() - t0:.0f}s', 'loss', *(f'{float(v) / 200:.3f}' for v in run), f'{torch.cuda.max_memory_allocated() / 1e9:.1f} GB', flush=True); run.zero_()
        if s % 250 == 0 or s == a.steps: store(keep, dict(net=net.state_dict(), ema=ema.state_dict(), opt=opt.state_dict(), step=s)); store(a.out + '/net.pt', dict(net=ema.state_dict(), c=a.c, dil=list(ema.dil), g=ema.g, k=ema.k, step=s))
        if s % 1000 == 0 or s == a.steps: ema.eval(); print('  val [note P R F | strike P R F]', json.dumps(validate(ema, aug, bank)), flush=True)
