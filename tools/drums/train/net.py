"""The net: causal dilated convolutions over the last 257 pictures (4 s at 60 a second), one copy for hands and one for feet. Outputs per picture:
hand: 3 triggers (40 ms before the hit, 10 and 30 ms after it), time of the hit (tb - t, in 50 ms), log of its spread, 5 pads, loudness = 11.   foot: the same without pads = 6."""
import torch, torch.nn as nn, torch.nn.functional as F
DIL = [1, 1, 2, 4, 8, 16, 32, 64]


class Strike(nn.Module):
    def __init__(s, n_in, n_out, c=64, dil=DIL):
        super().__init__(); s.cfg = dict(n_in=n_in, n_out=n_out, c=c, dil=list(dil)); s.inp = nn.Conv1d(n_in, c, 1); s.conv = nn.ModuleList(nn.Conv1d(c, c, 3, dilation=d) for d in dil); s.out = nn.Conv1d(c, n_out, 1); s.register_buffer('mean', torch.zeros(n_in)); s.register_buffer('gain', torch.ones(n_in))
        with torch.no_grad():
            s.out.bias[:3] = -3.
            for q in s.conv: q.weight *= .6
    def forward(s, x, drop=0.):
        x = F.relu(s.inp(((x - s.mean) * s.gain).transpose(1, 2)))
        for q in s.conv: x = x + F.relu(q(F.pad(x, (2 * q.dilation[0], 0))))
        return s.out(x).transpose(1, 2)
