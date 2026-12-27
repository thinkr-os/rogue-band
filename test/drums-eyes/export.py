"""Turns a trained network (rtm.py) into the file src/drums/eyes/net/net.js reads. Batch norm is folded into the convolutions; weights become int8 with one step per output channel."""
import json, struct, numpy as np, torch, torch.nn as nn
import rtm
class Out:
    def __init__(s, wide=20000): s.ops = []; s.shapes = []; s.blob = bytearray(); s.wide = wide                  # layers with fewer weights than this travel as int16
    def ten(s, h, w, c): s.shapes.append([h, w, c]); return len(s.shapes) - 1
    def raw(s, a):
        while len(s.blob) % 4: s.blob.append(0)
        p = len(s.blob); s.blob += a.tobytes(); return p
    def conv(s, i, w, b=None, k=1, st=1, act=0, dw=False, op='conv', out=None):
        h, W, c = s.shapes[i]; w = w.detach().double(); co = w.shape[0]; f = w.reshape(co, -1)
        if not dw: f = w.reshape(co, c, -1).permute(0, 2, 1).reshape(co, -1)                          # [cout][tap][cin]
        big = f.numel() < s.wide; top = 32767 if big else 127
        step = (f.abs().max(1).values / top).clamp(min=1e-12); q = (f / step[:, None]).round().clamp(-top, top).to(torch.int16 if big else torch.int8).numpy()
        o = dict(op=op, i=[i], o=i if op == 'attn' else out if out is not None else s.ten((h - 1) // st + 1, (W - 1) // st + 1, co), co=co, ci=1 if dw else c, n=k * k, w=s.raw(q), st=s.raw(step.float().numpy().astype('<f4')))
        if b is not None: o['b'] = s.raw(b.detach().float().numpy().astype('<f4'))
        if op == 'conv': o.update(k=k, s=st, a=act)
        if dw: o['dw'] = 1
        if big: o['i16'] = 1
        s.ops.append(o); return o['o']
    def cm(s, i, m):
        w, bn = m.conv.weight.double(), m.bn; g = (bn.weight.double() / (bn.running_var.double() + bn.eps).sqrt())
        return s.conv(i, w * g[:, None, None, None], (bn.bias.double() - bn.running_mean.double() * g).float(), m.conv.kernel_size[0], m.conv.stride[0], 1, m.conv.groups > 1)
    def op(s, op, i, o, **k): s.ops.append(dict(op=op, i=i, o=o, **k)); return o
    def cat(s, l): h, w, _ = s.shapes[l[0]]; return s.op('cat', l, s.ten(h, w, sum(s.shapes[t][2] for t in l)))
    def walk(s, m, i):
        if isinstance(m, rtm.CM): return s.cm(i, m)
        if isinstance(m, nn.Sequential):
            for x in m: i = s.walk(x, i)
            return i
        if isinstance(m, rtm.Block):
            y = s.cm(s.cm(s.cm(i, m.conv1), m.conv2.depthwise_conv), m.conv2.pointwise_conv); return s.op('add', [y, i], s.ten(*s.shapes[y])) if m.add else y
        if isinstance(m, rtm.CSP):
            a = s.cm(i, m.short_conv); b = s.walk(m.blocks, s.cm(i, m.main_conv)); c = s.cat([b, a]); s.conv(c, m.attention.fc.weight, m.attention.fc.bias, op='attn'); return s.cm(c, m.final_conv)
        if isinstance(m, rtm.SPP):
            x = s.cm(i, m.conv1); l = [x]
            for _ in range(3): x = s.op('max5', [x], s.ten(*s.shapes[x])); l.append(x)
            return s.cm(s.cat(l), m.conv2)
        raise TypeError(type(m))
    def head(s, i, m):
        if isinstance(m, rtm.FuseHead): a = s.cm(i[-2], m.fine); b = s.cm(i[-1], m.coarse); h, w, c = s.shapes[a]; b = s.op('up', [b], s.ten(h, w, c)); a = s.op('add', [a, s.cm(i[-3], m.thin)], s.ten(h, w, c)) if m.thin else a; i = s.op('add', [a, b], s.ten(h, w, c))
        else: i = i[-1]
        x = s.conv(i, m.final_layer.weight, m.final_layer.bias, m.final_layer.kernel_size[0]); h, w, K = s.shapes[x]; k = getattr(m, 'mult', 1); x = s.op('turn', [x], s.ten(1, K // k, h * w * k)); K //= k; s.op('norm', [x], x, g=m.mlp[0].g.item()); x = s.conv(x, m.mlp[1].weight)
        g = m.gau; y = s.op('norm', [x], s.ten(1, K, s.shapes[x][2]), g=g.ln.g.item()); y = s.conv(y, g.uv.weight, act=1)
        y = s.op('gate', [y], s.ten(1, K, g.d2), d=g.d2, q=g.q, v=torch.cat([g.gamma[0], g.gamma[1], g.beta[0], g.beta[1]]).tolist()); y = s.conv(y, g.o.weight); s.op('scaleadd', [x, y], y, v=g.res_scale.scale.tolist())
        return [s.conv(y, m.cls_x.weight), s.conv(y, m.cls_y.weight)]
    def save(s, path, out, **meta):
        h = json.dumps(dict(shapes=s.shapes, ops=s.ops, out=out, **meta), separators=(',', ':')).encode(); h += b' ' * (-(8 + len(h)) % 4)
        open(path, 'wb').write(b'EYE1' + struct.pack('<I', len(h)) + h + bytes(s.blob)); return 8 + len(h) + len(s.blob)
def export(model, path, wide=20000, **meta):
    model = model.cpu().eval(); e = Out(wide); x = e.ten(*model.hw, 3); b = model.backbone; x = e.walk(b.stem, x); f = []
    for k in range(1, 5): x = e.walk(getattr(b, f'stage{k}'), x); f.append(x)
    return e.save(path, e.head(f, model.head), **meta)
def check(m, stem):
    """input and output for check-net.mjs"""
    m = m.cpu().eval(); H, W = m.hw; torch.manual_seed(1); x = torch.nn.functional.interpolate(torch.randn(1, 3, H // 8, W // 8), (H, W), mode='bicubic') * .8; x[0].permute(1, 2, 0).contiguous().numpy().tofile(stem + '.in')
    with torch.no_grad(): a, b = m(x)
    torch.cat([a.flatten(), b.flatten()]).numpy().tofile(stem + '.out')
def ours(pt, path, wide=20000, **meta):
    """a checkpoint of train.py -> a file for the game"""
    c = torch.load(pt, map_location='cpu'); m = rtm.eye(c); n = export(m, path, wide, **{**dict(K=c['K'], beta=10, win=4, cal=dict(a=1, b=0, min=.1), size=1.15), **c.get('meta', {}), **meta}); check(m, path[:-4]); return n
if __name__ == '__main__':
    # python export.py <checkpoint.pt> <out.eye> <name>
    import sys
    print(ours(sys.argv[1], sys.argv[2], name=sys.argv[3]) / 1e6, 'MB')
