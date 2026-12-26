"""Band-split RoFormers (Mel and BS), inference only, written from the paper and the MIT reference of lucidrains/BS-RoFormer.
Reference for the WGSL engine in src/stems/gpu and for the bake-off in test/stems-eval.py."""
import math, torch, torch.nn.functional as F

def mel_bands(sr=44100, n_fft=2048, n_mels=60):
    """Which bins each band reads: the support of librosa's (Slaney) mel triangles, first and last bin forced in."""
    f_sp = 200.0 / 3; mls = 1000.0 / f_sp; step = math.log(6.4) / 27
    to_mel = lambda f: f / f_sp if f < 1000 else mls + math.log(f / 1000.0) / step
    to_hz = lambda m: f_sp * m if m < mls else 1000.0 * math.exp(step * (m - mls))
    top = to_mel(sr / 2); edges = [to_hz(top * i / (n_mels + 1)) for i in range(n_mels + 2)]; bins = [i * sr / n_fft for i in range(n_fft // 2 + 1)]; out = []
    for b in range(n_mels):
        lo, mid, hi = edges[b:b + 3]; on = [i for i, f in enumerate(bins) if max(0.0, min((f - lo) / (mid - lo), (hi - f) / (hi - mid))) > 0]
        if b == 0 and 0 not in on: on.insert(0, 0)
        if b == n_mels - 1 and n_fft // 2 not in on: on.append(n_fft // 2)
        out.append(on)
    return out

BS_BANDS = [2] * 24 + [4] * 12 + [12] * 8 + [24] * 8 + [48] * 8 + [128, 129]

class Roformer:
    def __init__(self, sd, bands, hop, n_fft=2048, stems=1, zero_dc=False, device='cuda', dtype=torch.float32):
        self.w = {k: v.to(device, dtype) for k, v in sd.items()}; self.bands = [torch.tensor(b, device=device) for b in bands]; self.hop, self.n_fft, self.stems, self.dev, self.dtype, self.zero_dc = hop, n_fft, stems, device, dtype, zero_dc
        self.depth = 1 + max(int(k.split('.')[1]) for k in sd if k.startswith('layers.')); self.count = torch.zeros(n_fft // 2 + 1, device=device); [self.count.index_add_(0, b, torch.ones(len(b), device=device)) for b in self.bands]
        self.win = torch.hann_window(n_fft, device=device); assert self.count.min() > 0
        for i, b in enumerate(bands): assert sd[f'band_split.to_features.{i}.0.gamma'].shape[0] == 4 * len(b), (i, len(b), sd[f'band_split.to_features.{i}.0.gamma'].shape)
    def norm(self, x, k): g = self.w[k + '.gamma']; y = x.float(); return (y / y.norm(dim=-1, keepdim=True).clamp_min(1e-12) * math.sqrt(y.shape[-1])).to(x.dtype) * g
    def rot(self, x):
        n, d = x.shape[-2:]; f = 1.0 / 10000 ** (torch.arange(0, d, 2, device=x.device).float() / d); a = torch.arange(n, device=x.device).float()[:, None] * f; c, s = a.cos().to(x.dtype), a.sin().to(x.dtype); p, q = x[..., 0::2], x[..., 1::2]; return torch.stack((p * c - q * s, q * c + p * s), -1).flatten(-2)
    def block(self, x, k):
        w = self.w; a, f = k + '.layers.0.0', k + '.layers.0.1'; b, n, _ = x.shape
        y = self.norm(x, a + '.norm'); q, kk, v = F.linear(y, w[a + '.to_qkv.weight']).view(b, n, 3, 8, -1).permute(2, 0, 3, 1, 4); o = F.scaled_dot_product_attention(self.rot(q), self.rot(kk), v) * F.linear(y, w[a + '.to_gates.weight'], w[a + '.to_gates.bias']).permute(0, 2, 1)[..., None].sigmoid()
        x = x + F.linear(o.transpose(1, 2).reshape(b, n, -1), w[a + '.to_out.0.weight']); y = self.norm(x, f + '.net.0'); x = x + F.linear(F.gelu(F.linear(y, w[f + '.net.1.weight'], w[f + '.net.1.bias'])), w[f + '.net.4.weight'], w[f + '.net.4.bias'])
        return self.norm(x, k + '.norm') if k + '.norm.gamma' in w else x
    @torch.no_grad()
    def __call__(self, x):
        """x (2, n) -> (stems, 2, n)"""
        n = x.shape[-1]; X = torch.stft(x.to(self.dev).float(), self.n_fft, self.hop, window=self.win, center=True, return_complex=True); w = self.w; T = X.shape[-1]
        feats = [torch.view_as_real(X[:, b]).permute(2, 1, 0, 3).reshape(T, -1).to(self.dtype) for b in self.bands]  # T, bins, channels, re/im
        h = torch.stack([F.linear(self.norm(f, f'band_split.to_features.{i}.0'), w[f'band_split.to_features.{i}.1.weight'], w[f'band_split.to_features.{i}.1.bias']) for i, f in enumerate(feats)])  # bands T d
        for l in range(self.depth): h = self.block(h, f'layers.{l}.0'); h = self.block(h.transpose(0, 1), f'layers.{l}.1').transpose(0, 1)
        out = []
        for s in range(self.stems):
            M = torch.zeros_like(X)
            for i, b in enumerate(self.bands):
                y = h[i]; k = f'mask_estimators.{s}.to_freqs.{i}.0'
                y = torch.tanh(F.linear(y, w[k + '.0.weight'], w[k + '.0.bias']))
                if k + '.4.weight' in w: y = torch.tanh(F.linear(y, w[k + '.2.weight'], w[k + '.2.bias'])); y = F.linear(y, w[k + '.4.weight'], w[k + '.4.bias'])
                else: y = F.linear(y, w[k + '.2.weight'], w[k + '.2.bias'])
                m = torch.view_as_complex(F.glu(y, -1).float().reshape(T, len(b), 2, 2).permute(2, 1, 0, 3).contiguous()); M.index_add_(1, b, m)
            Y = X * M / self.count[None, :, None]
            if self.zero_dc: Y[:, 0] = 0
            out.append(torch.istft(Y, self.n_fft, self.hop, window=self.win, center=True, length=n))
        return torch.stack(out)

def mel_guitar(path, **k):
    sd = torch.load(path, map_location='cpu', weights_only=True); return Roformer(sd.get('state_dict', sd), mel_bands(), 441, **k)
def bs_sw(path, **k):
    from safetensors.torch import load_file; b, at = [], 0
    for n in BS_BANDS: b.append(list(range(at, at + n))); at += n
    return Roformer(load_file(path), b, 512, stems=6, zero_dc=True, **k)
