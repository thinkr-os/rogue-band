"""RTMPose in plain PyTorch (same parameter names as the OpenMMLab checkpoints), so that we can load, fine-tune and export it without mmcv."""
import math, torch, torch.nn as nn, torch.nn.functional as F

SIZES = {'t': (.167, .375), 's': (.33, .5), 'm': (.67, .75), 'l': (1., 1.)}

class CM(nn.Module):                                            # conv + batch norm + SiLU
    def __init__(s, i, o, k=1, st=1, g=1):
        super().__init__(); s.conv = nn.Conv2d(i, o, k, st, k // 2, groups=g, bias=False); s.bn = nn.BatchNorm2d(o, eps=1e-3, momentum=.03)
    def forward(s, x): return F.silu(s.bn(s.conv(x)))
class DWS(nn.Module):
    def __init__(s, i, o, k): super().__init__(); s.depthwise_conv = CM(i, i, k, g=i); s.pointwise_conv = CM(i, o, 1)
    def forward(s, x): return s.pointwise_conv(s.depthwise_conv(x))
class Block(nn.Module):
    def __init__(s, c, add): super().__init__(); s.conv1 = CM(c, c, 3); s.conv2 = DWS(c, c, 5); s.add = add
    def forward(s, x): y = s.conv2(s.conv1(x)); return y + x if s.add else y
class Attn(nn.Module):
    def __init__(s, c): super().__init__(); s.fc = nn.Conv2d(c, c, 1)
    def forward(s, x): return x * F.hardsigmoid(s.fc(x.mean((2, 3), keepdim=True)))
class CSP(nn.Module):
    def __init__(s, i, o, n, add):
        super().__init__(); m = o // 2; s.main_conv = CM(i, m); s.short_conv = CM(i, m); s.final_conv = CM(2 * m, o); s.blocks = nn.Sequential(*[Block(m, add) for _ in range(n)]); s.attention = Attn(2 * m)
    def forward(s, x): a = s.short_conv(x); b = s.blocks(s.main_conv(x)); return s.final_conv(s.attention(torch.cat((b, a), 1)))
class SPP(nn.Module):
    def __init__(s, c): super().__init__(); s.conv1 = CM(c, c // 2); s.conv2 = CM(c * 2, c)
    def forward(s, x): x = s.conv1(x); return s.conv2(torch.cat([x] + [F.max_pool2d(x, k, 1, k // 2) for k in (5, 9, 13)], 1))
class Backbone(nn.Module):
    def __init__(s, size='t'):
        super().__init__(); d, w = SIZES[size]; ch = [int(c * w) for c in (64, 128, 256, 512, 1024)]; n = [max(round(b * d), 1) for b in (3, 6, 6, 3)]; s.ch = ch
        s.stem = nn.Sequential(CM(3, ch[0] // 2, 3, 2), CM(ch[0] // 2, ch[0] // 2, 3), CM(ch[0] // 2, ch[0], 3))
        for i in range(4):
            L = [CM(ch[i], ch[i + 1], 3, 2)]
            if i == 3: L.append(SPP(ch[i + 1]))
            L.append(CSP(ch[i + 1], ch[i + 1], n[i], i < 3)); setattr(s, f'stage{i + 1}', nn.Sequential(*L))
    def forward(s, x):
        out = []; x = s.stem(x)
        for i in range(1, 5): x = getattr(s, f'stage{i}')(x); out.append(x)
        return out
class ScaleNorm(nn.Module):
    def __init__(s, d): super().__init__(); s.k = d ** -.5; s.g = nn.Parameter(torch.ones(1))
    def forward(s, x): return x / (x.norm(dim=-1, keepdim=True) * s.k).clamp(min=1e-5) * s.g
class Scale(nn.Module):
    def __init__(s, d): super().__init__(); s.scale = nn.Parameter(torch.ones(d))
    def forward(s, x): return x * s.scale
class GAU(nn.Module):
    def __init__(s, d=256, q=128):
        super().__init__(); s.q = q; s.d2 = d * 2; s.gamma = nn.Parameter(torch.rand(2, q)); s.beta = nn.Parameter(torch.rand(2, q)); s.o = nn.Linear(d * 2, d, bias=False); s.uv = nn.Linear(d, d * 4 + q, bias=False); s.ln = ScaleNorm(d); s.res_scale = Scale(d)
    def forward(s, x):
        r = x; u, v, b = torch.split(F.silu(s.uv(s.ln(x))), [s.d2, s.d2, s.q], -1)
        q = b * s.gamma[0] + s.beta[0]; k = b * s.gamma[1] + s.beta[1]
        a = F.relu(q @ k.transpose(1, 2) / math.sqrt(s.q)) ** 2
        return s.res_scale(r) + s.o(u * (a @ v))
class Head(nn.Module):
    def __init__(s, cin, K, hw, split=2):
        super().__init__(); H, W = hw; s.final_layer = nn.Conv2d(cin, K, 7, 1, 3); s.mlp = nn.Sequential(ScaleNorm(H * W // 1024), nn.Linear(H * W // 1024, 256, bias=False)); s.gau = GAU(); s.cls_x = nn.Linear(256, W * split, bias=False); s.cls_y = nn.Linear(256, H * split, bias=False)
    def forward(s, f): x = s.gau(s.mlp(s.final_layer(f).flatten(2))); return s.cls_x(x), s.cls_y(x)
class RTMPose(nn.Module):
    def __init__(s, size='t', K=26, hw=(256, 192)): super().__init__(); s.backbone = Backbone(size); s.head = Head(s.backbone.ch[-1], K, hw); s.hw = hw
    def forward(s, x): return s.head(s.backbone(x)[-1])

class FuseHead(nn.Module):
    """Like Head, but it also sees the finer stage-3 map (half of the detail sits there) and gives every joint `mult` channels.
    thin: and a look at the stage-2 map, in which a stick two pixels wide is still a line. Starts at nothing, so a network trained without it stays what it was."""
    def __init__(s, ch, K, hw, mult=1, thin=False, mid=96, dim=256, split=2):
        super().__init__(); H, W = hw; s.K, s.mult = K, mult; s.thin = CM(ch[-3], mid, 3, 2) if thin else None; thin and nn.init.zeros_(s.thin.bn.weight); s.fine = CM(ch[-2], mid); s.coarse = CM(ch[-1], mid); s.final_layer = nn.Conv2d(mid, K * mult, 5, 1, 2); n = H * W // 256 * mult
        s.mlp = nn.Sequential(ScaleNorm(n), nn.Linear(n, dim, bias=False)); s.gau = GAU(dim); s.cls_x = nn.Linear(dim, W * split, bias=False); s.cls_y = nn.Linear(dim, H * split, bias=False)
    def forward(s, f):
        x = s.fine(f[-2]) + F.interpolate(s.coarse(f[-1]), scale_factor=2, mode='nearest'); x = x + s.thin(f[-3]) if s.thin else x; x = s.gau(s.mlp(s.final_layer(x).flatten(2).reshape(x.shape[0], s.K, -1))); return s.cls_x(x), s.cls_y(x)
class Eye(nn.Module):
    """Our networks: the same backbone, FuseHead, any input size divisible by 32"""
    def __init__(s, size, K, hw, mult=1, thin=False): super().__init__(); s.backbone = Backbone(size); s.head = FuseHead(s.backbone.ch, K, hw, mult, thin); s.thin = thin; s.hw, s.K, s.size, s.mult = tuple(hw), K, size, mult
    def forward(s, x): return s.head(s.backbone(x))
    def start(s, path):
        """begin with the pretrained RTMPose backbone and joint attention"""
        sd = torch.load(path, map_location='cpu', weights_only=False); sd = sd.get('state_dict', sd); s.backbone.load_state_dict({k[9:]: v for k, v in sd.items() if k.startswith('backbone.')}); s.head.gau.load_state_dict({k[9:]: v for k, v in sd.items() if k.startswith('head.gau.')}); return s
def eye(c):
    """the network of one of our checkpoints"""
    m = Eye(c['size'], c['K'], tuple(c['hw']), c.get('mult', 1), c.get('thin', False)); m.load_state_dict(c['net']); return m
def decode(o, r=4, beta=10.):
    """(B,K,n) scores -> position 0..1 along the axis, probability that the truth is within r+.5 bins"""
    p = (o.float() * beta).softmax(-1); n = p.shape[-1]; m = p.argmax(-1); i = (m[..., None] + torch.arange(-r, r + 1, device=o.device)); ok = (i >= 0) & (i < n); w = p.gather(-1, i.clamp(0, n - 1)) * ok; q = w.sum(-1); return ((w * i).sum(-1) / q + .5) / n, q
MEAN = torch.tensor([123.675, 116.28, 103.53]); STD = torch.tensor([58.395, 57.12, 57.375])
def load(path, size, K=26, hw=(256, 192)):
    sd = torch.load(path, map_location='cpu', weights_only=False); sd = sd.get('state_dict', sd); m = RTMPose(size, K, hw)
    r = m.load_state_dict({k: v for k, v in sd.items() if k.startswith(('backbone', 'head'))}, strict=False); assert not r.missing_keys and not r.unexpected_keys, r
    return m.eval()
def macs(m, hw):
    tot = [0]; hs = []
    def h(mod, i, o): tot[0] += (o.shape[-1] * o.shape[-2] * mod.weight.numel() if isinstance(mod, nn.Conv2d) else mod.weight.numel() * (o.shape[1] if o.dim() == 3 else 1))
    for x in m.modules():
        if isinstance(x, (nn.Conv2d, nn.Linear)): hs.append(x.register_forward_hook(h))
    with torch.no_grad(): m(torch.zeros(1, 3, *hw))
    for x in hs: x.remove()
    return tot[0]
if __name__ == '__main__':
    import glob, sys
    D = sys.argv[1]
    for s in 'tsm':
        m = load(glob.glob(f'{D}/rtmpose-{s}-h26/*.pth')[0], s); print(s, 'GMAC', macs(m, (256, 192)) / 1e9, 'Mparams', sum(p.numel() for p in m.parameters()) / 1e6)
