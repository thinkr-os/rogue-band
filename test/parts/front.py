"""The note ears' front end in PyTorch: the same numbers as src/analysis/parts/front.js (test/parts.test.mjs compares them)."""
import math, numpy as np, torch, torch.nn.functional as F
FPS, P0, NP = 80, 24, 72
M0 = P0 - 12
FINE, COARSE = 353, 118
SPLIT, TOP, LAM = 520, 9500, 1000
hz = lambda m: 440 * 2 ** ((m - 69) / 12)

def bank(centres, half, fs, N, lo, hi):
    b, K = fs / N, N // 2; W = np.zeros((K + 1, len(centres)), np.float32)
    for j, m in enumerate(centres):
        f = hz(m)
        if f < lo or f >= hi or f > fs * .47: continue
        a, z = f * 2 ** (-half / 12) / b, f * 2 ** (half / 12) / b
        if z - a <= 1:
            c = f / b; k = min(K - 1, math.floor(c)); W[k, j] += 1 - (c - k); W[k + 1, j] += c - k; continue
        k, e = max(0, math.ceil(a - .5)), min(K, math.floor(z + .5))
        for i in range(k, e + 1): W[i, j] += max(0, min(z, i + .5) - max(a, i - .5))
    return torch.from_numpy(W)

def decimator(M, half_taps=8):
    h = half_taps * M; i = np.arange(h + 1); x = i * .92 / M
    w = np.where(i > 0, np.sin(np.pi * x) / np.where(x > 0, np.pi * x, 1), 1) * (.42 + .5 * np.cos(np.pi * i / (h + 1)) + .08 * np.cos(2 * np.pi * i / (h + 1)))
    w /= w[0] + 2 * w[1:].sum(); return torch.from_numpy(np.concatenate([w[:0:-1], w]).astype(np.float32))

class Front(torch.nn.Module):
    """x (B, samples) at fs (22050..24000) -> (B, frames, FINE + COARSE)"""
    def __init__(self, fs):
        super().__init__(); self.fs = fs; N = self.N = 2048; S = N // 4; NL = N // 2
        win = lambda n: (lambda w: w * 2 / w.sum())(torch.from_numpy((.5 - .5 * np.cos(2 * np.pi * np.arange(n) / n)).astype(np.float32)))
        fine, coarse = [M0 + (j - 1) / 3 for j in range(FINE)], [M0 + j for j in range(COARSE)]
        for k, v in dict(wH=win(N), wS=win(S), wL=win(NL), bL=bank(fine, 1 / 6, fs / 4, NL, 20, SPLIT), bH=bank(fine, 1 / 6, fs, N, SPLIT, TOP), bS=bank(coarse, .5, fs, S, 30, TOP), fir=decimator(4)).items(): self.register_buffer(k, v)
    def spec(self, x, c, win, W):
        n = len(win); x = F.pad(x, (n, n)); i = (c + n // 2)[:, None] + torch.arange(n, device=x.device); X = torch.fft.rfft(x[:, i] * win); return (X.real ** 2 + X.imag ** 2) @ W
    def forward(self, x):
        T = int(x.shape[1] / self.fs * FPS); k = torch.arange(T, device=x.device, dtype=torch.float64); c = torch.floor(k * self.fs / FPS + .5).long(); cl = torch.floor(c.double() / 4 + .5).long()
        low = F.conv1d(F.pad(x, (32, 32))[:, None], self.fir[None, None], stride=4)[:, 0]
        fine = self.spec(low, cl, self.wL, self.bL) + self.spec(x, c, self.wH, self.bH); return torch.log10(1 + LAM * torch.sqrt(torch.cat([fine, self.spec(x, c, self.wS, self.bS)], -1) + 1e-14))

st = [12 * math.log2(h) for h in (.5, 1, 2, 3, 4, 5, 6, 7)]
def index():
    f = lambda s, q: [j if j < FINE else FINE + COARSE for j in (math.floor((s + 12) * 3 + .5) + 1 + q + 3 * p for p in range(NP))]
    c = lambda s: [j if j < FINE + COARSE else FINE + COARSE for j in (FINE + math.floor(s + .5) + 12 + p for p in range(NP))]
    a = [f(s, q) for s in st for q in (-1, 0, 1)] + [c(s) for s in st]; b = [[j if j <= FINE - 2 else FINE + COARSE for j in f(s, 0)] for s in st]; return torch.tensor(a), torch.tensor(b), torch.tensor([c(s) for s in st])
IA, IB, IC = index()
def gather(stem, mix):
    """(B, T, BINS) twice -> (B, 48, T, 72)"""
    z = lambda x: F.pad(x, (0, 1)); s, m = z(stem), z(mix); d = s.device; w = torch.maximum(torch.maximum(m, F.pad(m, (0, 1))[..., 1:]), F.pad(m, (1, 0))[..., :-1]); w[..., -1] = 0
    return torch.cat([s[..., IA.to(d)], w[..., IB.to(d)], m[..., IC.to(d)]], 2).transpose(1, 2)
