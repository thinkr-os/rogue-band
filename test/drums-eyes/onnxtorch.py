"""Runs the teachers' ONNX files with PyTorch (CUDA). Only the operators those networks use."""
import numpy as np, onnx, torch, torch.nn.functional as F
from onnx import numpy_helper as nh
class Net(torch.nn.Module):
    def __init__(s, path, half=False):
        super().__init__(); m = onnx.load(path); s.g = m.graph; s.half = half; s.c = {}; s.inp = m.graph.input[0].name; s.out = [o.name for o in m.graph.output]; d = m.graph.input[0].type.tensor_type.shape.dim; s.shape = [x.dim_value for x in d]
        for t in s.g.initializer: a = nh.to_array(t); s.put(t.name, a)
        s.nodes = [(n.op_type, list(n.input), list(n.output), {a.name: onnx.helper.get_attribute_value(a) for a in n.attribute}) for n in s.g.node]
        for op, i, o, a in s.nodes:
            if op == 'Constant': s.put(o[0], nh.to_array(a['value']))
        last = {k: n for n, (_, i, _, _) in enumerate(s.nodes) for k in i}; s.free = [[k for k, m in last.items() if m == n and k not in s.c and k not in s.out] for n in range(len(s.nodes))]
    def put(s, k, a): t = torch.from_numpy(np.array(a)); s.c[k] = (t.half() if s.half and t.is_floating_point() and t.dim() > 0 and t.numel() > 1 else t.float() if t.is_floating_point() else t).cuda() if t.is_floating_point() else t
    @torch.no_grad()
    def forward(s, x):
        v = dict(s.c); v[s.inp] = x.half() if s.half else x; L = lambda t: [int(q) for q in t.reshape(-1).tolist()]
        for (op, i, o, a), free in zip(s.nodes, s.free):
            if op == 'Constant': continue
            z = [v.get(k) if k else None for k in i]; q = z[0]
            if op == 'Conv': p = a.get('pads', [0] * 4); r = F.conv2d(q, z[1], z[2] if len(z) > 2 else None, a.get('strides', [1, 1]), p[:2], a.get('dilations', [1, 1]), a.get('group', 1))
            elif op == 'Mul': r = q * z[1]
            elif op == 'Add': r = q + z[1]
            elif op == 'Sub': r = q - z[1]
            elif op == 'Div': r = q / z[1]
            elif op == 'Pow': r = q ** z[1]
            elif op == 'Sigmoid': r = q.sigmoid()
            elif op == 'Relu': r = q.relu()
            elif op == 'Sqrt': r = q.sqrt()
            elif op == 'HardSigmoid': r = (q * a.get('alpha', .2) + a.get('beta', .5)).clamp(0, 1)
            elif op == 'GlobalAveragePool': r = q.mean((2, 3), keepdim=True)
            elif op == 'MaxPool': k = a['kernel_shape']; r = F.max_pool2d(q, k, a.get('strides', [1, 1]), a.get('pads', [0] * 4)[:2])
            elif op == 'Concat': r = torch.cat([t.to(z[0].dtype) if t.device.type == z[0].device.type else t for t in z], a['axis'])
            elif op == 'MatMul': r = q @ z[1]
            elif op == 'ReduceSum': ax = L(z[1]) if len(z) > 1 and z[1] is not None else a.get('axes'); r = (q.float()).sum(ax, keepdim=bool(a.get('keepdims', 1)))
            elif op == 'Clip': r = q.clamp(min=None if len(z) < 2 or z[1] is None else z[1].item(), max=None if len(z) < 3 or z[2] is None else z[2].item())
            elif op == 'Shape': r = torch.tensor(q.shape)
            elif op == 'Slice': ax = L(z[3]) if len(z) > 3 and z[3] is not None else list(range(len(z[1]))); r = q; st = L(z[4]) if len(z) > 4 else [1] * len(ax); sl = [slice(None)] * q.dim(); [sl.__setitem__(d, slice(b, e if abs(e) < 2 ** 40 else None, t)) for d, b, e, t in zip(ax, L(z[1]), L(z[2]), st)]; r = q[tuple(sl)]
            elif op == 'Reshape': t = L(z[1]); r = q.reshape([q.shape[k] if n == 0 else n for k, n in enumerate(t)])
            elif op == 'Flatten': r = q.flatten(a.get('axis', 1))
            elif op == 'Split': n = L(z[1]) if len(z) > 1 else a.get('split') or [q.shape[a.get('axis', 0)] // len(o)] * len(o); r = torch.split(q, n, a.get('axis', 0))
            elif op == 'Squeeze': r = q.squeeze(L(z[1])[0] if len(z) > 1 else a['axes'][0])
            elif op == 'Unsqueeze': r = q.unsqueeze(L(z[1])[0] if len(z) > 1 else a['axes'][0])
            elif op == 'Transpose': r = q.permute(a['perm'])
            elif op == 'Resize': r = F.interpolate(q, scale_factor=[z[2][2].item(), z[2][3].item()] if len(z) > 2 and z[2] is not None and z[2].numel() else None, size=None if len(z) > 2 and z[2] is not None and z[2].numel() else L(z[3])[2:], mode='nearest')
            elif op == 'DepthToSpace': assert a.get('mode', b'DCR') in (b'CRD', b'DCR'); b = a['blocksize']; r = F.pixel_shuffle(q, b) if a.get('mode', b'DCR') == b'CRD' else q.reshape(q.shape[0], b, b, q.shape[1] // b // b, *q.shape[2:]).permute(0, 3, 4, 1, 5, 2).reshape(q.shape[0], q.shape[1] // b // b, q.shape[2] * b, q.shape[3] * b)
            elif op == 'Cast': r = q
            else: raise NotImplementedError(op)
            for k, t in zip(o, r if isinstance(r, tuple) else (r,)): v[k] = t
            for k in free: v.pop(k, None)
            del z, q, r
        return [v[k].float() for k in s.out]
