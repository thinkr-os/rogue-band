"""The network part of Hybrid Transformer Demucs (without STFT and levels) in plain PyTorch functions, after the MIT code of adefossez/demucs, and its export as an ONNX graph
without weights: those come from the weight pack that the WebGPU engine uses too (as floats, in the same order).
python tools/packs/htdemucs.py <checkpoint.safetensors> <graph.onnx>"""
import sys, os, math, torch, torch.nn.functional as F
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
def dims(x): return [int(n) for n in x.shape] # plain numbers: the graph is made for one length, and shapes stay out of it
class Core(torch.nn.Module):
    def __init__(self, sd, layers=5, heads=8, bottom=0):
        super().__init__(); self.layers, self.heads, self.bottom = layers, heads, bottom
        for k, v in sd.items(): self.register_parameter(k.replace('.', '__'), torch.nn.Parameter(v.float(), requires_grad=False))
    def w(self, *names): return [getattr(self, n.replace('.', '__')) for n in names]
    def wb(self, k): return self.w(k + '.weight', k + '.bias')
    def dconv(self, x, k):
        for d in (0, 1):
            p = f'{k}.dconv.layers.{d}.'; y = F.gelu(F.group_norm(F.conv1d(x, *self.wb(p + '0'), padding=2 ** d, dilation=2 ** d), 1, *self.wb(p + '1'))); y = F.glu(F.group_norm(F.conv1d(y, *self.wb(p + '3')), 1, *self.wb(p + '4')), 1); x = x + y * self.w(p + '6.scale')[0][:, None]
        return x
    def dconv2(self, x, k): b, c, f, t = dims(x); return self.dconv(x.permute(0, 2, 1, 3).reshape(b * f, c, t), k).view(b, f, c, t).permute(0, 2, 1, 3)
    def attend(self, q, kv, k):
        w, b = self.w(k + '.in_proj_weight', k + '.in_proj_bias'); E = dims(q)[-1]; H = self.heads; cut = lambda i, x: F.linear(x, w[i * E:(i + 1) * E], b[i * E:(i + 1) * E]).view(1, dims(x)[1], H, E // H).transpose(1, 2)
        a = torch.softmax(cut(0, q) @ cut(1, kv).transpose(2, 3) / math.sqrt(E // H), -1) @ cut(2, kv); return F.linear(a.transpose(1, 2).reshape(1, dims(q)[1], E), *self.wb(k + '.out_proj'))
    def block(self, x, other, k):
        ln = lambda y, n: F.layer_norm(y, (dims(y)[-1],), *self.wb(f'{k}.{n}')); cross = other is not None
        x = x + self.w(k + '.gamma_1.scale')[0] * (self.attend(ln(x, 'norm1'), ln(other, 'norm2'), k + '.cross_attn') if cross else self.attend(*[ln(x, 'norm1')] * 2, k + '.self_attn'))
        x = x + self.w(k + '.gamma_2.scale')[0] * F.linear(F.gelu(F.linear(ln(x, 'norm3' if cross else 'norm2'), *self.wb(k + '.linear1'))), *self.wb(k + '.linear2')); return F.group_norm(x.transpose(1, 2), 1, *self.wb(k + '.norm_out')).transpose(1, 2)
    def positions(self, E, f, t, n):
        H = E // 2; d = torch.exp(torch.arange(0., H, 2) * -(math.log(10000.) / H)); two = torch.zeros(E, f, t); a = torch.arange(0., t)[:, None] * d; b = torch.arange(0., f)[:, None] * d
        two[0:H:2] = a.sin().T[:, None]; two[1:H:2] = a.cos().T[:, None]; two[H::2] = b.sin().T[:, :, None]; two[H + 1::2] = b.cos().T[:, :, None]; p = torch.arange(n)[:, None] / 10000 ** (torch.arange(H)[None] / (H - 1)); return two.permute(2, 1, 0).reshape(1, t * f, E), torch.cat([p.cos(), p.sin()], -1)[None]
    def forward(self, x, xt):
        """x (1, 4, bins, frames), xt (1, 2, samples), both with mean 0 and deviation 1 -> the same for every source"""
        skips, tskips, lengths = [], [], []
        for i in range(4):
            lengths.append(dims(xt)[-1]); k = f'tencoder.{i}'; xt = F.pad(xt, (0, -dims(xt)[-1] % 4)); xt = self.dconv(F.gelu(F.conv1d(xt, *self.wb(k + '.conv'), stride=4, padding=2)), k); xt = F.glu(F.conv1d(xt, *self.wb(k + '.rewrite')), 1); tskips.append(xt)
            k = f'encoder.{i}'; x = self.dconv2(F.gelu(F.conv2d(x, *self.wb(k + '.conv'), stride=(4, 1), padding=(2, 0))), k); x = F.glu(F.conv2d(x, *self.wb(k + '.rewrite')), 1)
            if i == 0: x = x + 2 * self.w('freq_emb.embedding.weight')[0].T[None, :, :, None]
            skips.append(x)
        b, c, f, t = dims(x); n = dims(xt)[-1]; y = x.reshape(b, c, f * t)
        if self.bottom: y = F.conv1d(y, *self.wb('channel_upsampler')); xt = F.conv1d(xt, *self.wb('channel_upsampler_t'))
        E = dims(y)[1]; two, one = self.positions(E, f, t, n); k = 'crosstransformer.'; y = y.view(b, E, f, t).permute(0, 3, 2, 1).reshape(b, t * f, E); y = F.layer_norm(y, (E,), *self.wb(k + 'norm_in')) + two; z = F.layer_norm(xt.transpose(1, 2), (E,), *self.wb(k + 'norm_in_t')) + one
        for l in range(self.layers): a = (y, z); y, z = [self.block(a[j], a[1 - j] if l % 2 else None, f'{k}{["layers", "layers_t"][j]}.{l}') for j in (0, 1)]
        y = y.reshape(b, t, f, E).permute(0, 3, 2, 1).reshape(b, E, f * t); xt = z.transpose(1, 2)
        if self.bottom: y = F.conv1d(y, *self.wb('channel_downsampler')); xt = F.conv1d(xt, *self.wb('channel_downsampler_t'))
        x = y.view(b, c, f, t)
        for i in range(4):
            k = f'decoder.{i}'; x = self.dconv2(F.glu(F.conv2d(x + skips.pop(), *self.wb(k + '.rewrite'), padding=1), 1), k); x = F.conv_transpose2d(x, *self.wb(k + '.conv_tr'), stride=(4, 1))[:, :, 2:-2]
            k = f'tdecoder.{i}'; xt = self.dconv(F.glu(F.conv1d(xt + tskips.pop(), *self.wb(k + '.rewrite'), padding=1), 1), k); xt = F.conv_transpose1d(xt, *self.wb(k + '.conv_tr'), stride=4)[..., 2:2 + lengths.pop()]
            if i < 3: x, xt = F.gelu(x), F.gelu(xt)
        return x, xt
def export(path, dst):
    import onnx, weights; cfg, sd = weights.demucs(path); m = Core(sd, cfg['layers'], cfg['heads'], cfg['bottom']).eval(); x, xt = torch.zeros(1, 4, 2048, 336), torch.zeros(1, 2, cfg['chunk'])
    torch.onnx.export(m, (x, xt), dst, input_names=['x', 'xt'], output_names=['y', 'yt'], opset_version=17, do_constant_folding=False, dynamo=False); g = onnx.load(dst); at = {}; n = 0
    for k, v in sd.items(): at[k.replace('.', '__')] = (n, v.numel()); n += v.numel()
    for t in g.graph.initializer:
        if t.name not in at: assert len(t.raw_data) < 1e6, t.name; continue
        o, c = at[t.name]; t.ClearField('raw_data'); t.ClearField('float_data'); t.data_location = onnx.TensorProto.EXTERNAL; del t.external_data[:]
        for key, val in (('location', 'weights'), ('offset', str(4 * o)), ('length', str(4 * c))): e = t.external_data.add(); e.key, e.value = key, val
    onnx.save_model(g, dst); print(dst, os.path.getsize(dst), 'bytes,', len(g.graph.node), 'nodes, weights', n)
if __name__ == '__main__': export(*sys.argv[1:3])
