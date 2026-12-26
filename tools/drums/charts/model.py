"""The drum ears: a small convolutional network that sees 0.65 s to either side of a frame. Same code path offline and live."""
import torch, torch.nn as nn, torch.nn.functional as F
NC = 11; BANDS = 56
class Block(nn.Module):
    """Depthwise over time, then a full mix of the channels; residual."""
    def __init__(s, w, d, k=5): super().__init__(); s.d = d; s.dw = nn.Conv1d(w, w, k, dilation=d, padding=d * (k // 2), groups=w, bias=False); s.b1 = nn.BatchNorm1d(w); s.pw = nn.Conv1d(w, w, 1, bias=False); s.b2 = nn.BatchNorm1d(w)
    def forward(s, x): return x + s.b2(s.pw(F.relu(s.b1(s.dw(x)))))
class Ears(nn.Module):
    def __init__(s, w=112, c1=16, c2=24, dil=(1, 2, 4, 8, 16, 1, 2)):
        super().__init__(); s.cfg = dict(w=w, c1=c1, c2=c2, dil=list(dil)); s.c1 = nn.Conv2d(1, c1, (3, 5), stride=(1, 2), padding=(1, 2), bias=False); s.b1 = nn.BatchNorm2d(c1); s.c2 = nn.Conv2d(c1, c2, (3, 3), stride=(1, 2), padding=(1, 1), bias=False); s.b2 = nn.BatchNorm2d(c2)
        s.f = nn.Conv1d(c2 * (BANDS // 4), w, 1, bias=False); s.b3 = nn.BatchNorm1d(w); s.t = nn.ModuleList(Block(w, d) for d in dil); s.h = nn.Conv1d(w, NC * 3, 1); s.drop = nn.Dropout(.1); nn.init.constant_(s.h.bias[:NC], -4.)
    def forward(s, x):
        """x [B, T, 56] log values -> logits, loudness, offset, each [B, T, 11]"""
        x = (x[:, None] - 1.) ; x = F.relu(s.b1(s.c1(x))); x = F.relu(s.b2(s.c2(x))); B, C, T, Q = x.shape; x = x.permute(0, 1, 3, 2).reshape(B, C * Q, T); x = s.b3(s.f(x))
        for b in s.t: x = b(x)
        o = s.h(s.drop(F.relu(x))).transpose(1, 2); return o[..., :NC], o[..., NC:2 * NC], o[..., 2 * NC:]
def macs(m): c = m.cfg; return 28 * 15 * c['c1'] + 14 * 9 * c['c1'] * c['c2'] + 14 * c['c2'] * c['w'] + len(c['dil']) * (5 * c['w'] + c['w'] ** 2) + c['w'] * NC * 3
def load(path, where='cpu'):
    """A checkpoint of ours, without letting the file run code (its scores are numpy numbers, which torch wants to be told about)."""
    import numpy as np
    with torch.serialization.safe_globals([(np._core.multiarray.scalar, 'numpy._core.multiarray.scalar'), np.dtype, type(np.dtype('float64')), type(np.dtype('int64'))]): return torch.load(path, weights_only=True, map_location=where)
