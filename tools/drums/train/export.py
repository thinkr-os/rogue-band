"""python tools/drums/train/export.py <run> [foot run] [--on .35 .35] [--calm .25] [--head 1 1] [--soon .3 .3] [--lift 1 1.5 1 1.5]      → src/drums/strike/weights.js, and test/drums-strike.golden.json (what PyTorch and the Python decoder make of a few clips)"""
import argparse, base64, json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np, torch
from data import ROOT, Sim, NOISE
OUT = os.path.join(ROOT, 'test/out/drums/strike')
NAMES = lambda n: dict(mean='mean', gain='gain', wi='inp.weight', bi='inp.bias', **{f'{a}{i}': f'conv.{i}.{b}' for i in range(n) for a, b in (('w', 'weight'), ('b', 'bias'))}, wo='out.weight', bo='out.bias')


def pack(run):
    """16-bit whole numbers and one scale per block; the checkpoint gets the rounded weights back, so Python and the game compute with the same ones."""
    c = torch.load(os.path.join(OUT, 'runs', run + '.pt'), map_location='cpu', weights_only=False); W = c['net']; sh = []; sc = {}; D = []
    for k, n in NAMES(len(c['cfg']['dil'])).items(): a = W[n].numpy().astype('f8').ravel(); s = max(np.abs(a).max(), 1e-9) / 32767; q = np.round(a / s).astype('<i2'); sh.append([k, len(q)]); sc[k] = float(f'{s:.9g}'); D.append(q.tobytes()); W[n] = torch.from_numpy((q * np.float32(sc[k])).astype('f4').reshape(W[n].shape))
    return dict(cfg=c['cfg'], shapes=sh, scale=sc, data=base64.b64encode(b''.join(D)).decode()), c


def net_of(c):
    from net import Strike
    n = Strike(**c['cfg']); n.load_state_dict(c['net']); return n.eval()


if __name__ == '__main__':
    A = argparse.ArgumentParser(); A.add_argument('hand'); A.add_argument('foot', nargs='?'); A.add_argument('--on', type=float, nargs=2, default=[.35, .35]); A.add_argument('--free', type=float, nargs=2, default=None, help='hands, feet: the same as --on, for the practice pad and everywhere else without a song'); A.add_argument('--calm', type=float, default=.25); A.add_argument('--soon', type=float, nargs=2, default=[0, 0], help='hands, feet: how sure to be of a hit that is about to come, where the song waits for one; 0 = wait until it has happened'); A.add_argument('--lift', type=float, nargs=4, default=[0, 0, 0, 0], help='hands early, main, feet early, main: how much more willingly hits are believed where the song waits for them'); A.add_argument('--to', default='', help='only write the weights, to this file: for trying them'); A.add_argument('--head', type=int, nargs=2, default=[1, 1]); a = A.parse_args(); H, hc = pack(a.hand + '-hand'); F, fc = pack((a.foot or a.hand) + '-foot')
    tune = dict(calm=a.calm, hand=dict(on=a.on[0], free=(a.free or a.on)[0], head=a.head[0], soon=a.soon[0], lift=a.lift[:2]), foot=dict(on=a.on[1], free=(a.free or a.on)[1], head=a.head[1], soon=a.soon[1], lift=a.lift[2:]), runs=[a.hand, a.foot or a.hand], tracker=json.load(open(os.path.join(ROOT, 'tools/drums/sim/drumsim/noise.json')))['net'])
    js = '/** Weights of the strike model, written by tools/drums/train/export.py. Do not edit: train again and export. Trained on a simulated drummer (tools/drums/sim) that follows performances of the Groove MIDI Dataset (Google LLC, CC BY 4.0). */\n' + f'export const TUNE = {json.dumps(tune)};\nexport const HAND = {json.dumps(H, separators=(",", ":"))};\nexport const FOOT = {json.dumps(F, separators=(",", ":"))};\n'
    p = os.path.abspath(a.to) if a.to else os.path.join(ROOT, 'src/drums/strike/weights.js'); open(p + '.tmp', 'w', encoding='utf8').write(js); os.replace(p + '.tmp', p); print('weights.js', len(js) // 1024, 'KB')
    if a.to: sys.exit()
    from clips import Set; from data import one; from score import together; from features import knees_only
    S = Set(move=1); G = []; rng = np.random.default_rng(5)
    for i, (fps, pan, lefty) in enumerate([(30, 0, 0), (60, 1, 0), (30, 0, 1)]):
        sim = Sim('test', seed=77 + i)
        while True:
            kp, t, h, pads, meta, mv, tp = one(sim, 5., 'as measured', fps, pan, ['drum'])
            if meta['lefty'] == bool(lefty) and (meta['held'] != 'none') == (i == 1) and (h[:, 0] == 2).sum() >= 5 and (h[:, 0] < 2).sum() >= 10 and (i < 2 or meta['view'] == 'feet'): break
        S.add(kp, t, np.concatenate([np.zeros((len(h), 1)), h], 1), meta, pads, rng, mv, tip=tp); k = len(S.clips) - 1; c = S.clips[k]; place = c['places'][0][0]; know = i != 2; pl = place if know else c['home']; g = dict(fps=fps, aspect=meta['aspect'], lefty=bool(meta['lefty']), places=[float(x) for x in place.ravel()] if know else None, t=[float(x) for x in t], kp=base64.b64encode(kp.astype('<f4').tobytes()).decode(), move=base64.b64encode(mv.astype('<f4').tobytes()).decode(), tip=base64.b64encode(tp.astype('<f4').tobytes()).decode(), limbs={})
        from features import features
        X, Y, W, _, _, _ = features(kp[None], t[None], [meta['aspect']], mv[None], tp[None])
        with torch.no_grad():
            O = [None] * 3; first = [None] * 3
            for q in (0, 1): x = np.concatenate([X[0, q], np.clip((W[0, q][:, None] - pl[None]) * [1 if q else -1, 1], -4, 4).reshape(-1, 10).astype('f4'), np.full((len(t), 1), float(know), 'f4')], 1); first[q] = x[20]; O[q] = net_of(hc)(torch.from_numpy(x.astype('f4'))[None])[0].numpy()
            first[2] = Y[0, c['ks']][20]; O[2] = net_of(fc)(torch.from_numpy(Y[0, c['ks']])[None])[0].numpy()
        for k, (o, d) in enumerate(zip(O, together(t, O, a.free or a.on, a.calm, a.head[0]))): g['limbs'][('L', 'R', 'kick')[k]] = dict(first=[round(float(v), 5) for v in first[k]], last=[round(float(v), 5) for v in o[-1]], hits=[[round(float(r[0]), 6), round(float(r[1]), 5), 5 if k == 2 else int(np.argmax(r[2:7])), round(float(r[7]), 4)] for r in d])
        G.append(g)
    p = os.path.join(ROOT, 'test/drums-strike.golden.json'); json.dump(G, open(p, 'w')); print('golden', os.path.getsize(p) // 1024, 'KB', [{k: len(v['hits']) for k, v in g['limbs'].items()} for g in G])
