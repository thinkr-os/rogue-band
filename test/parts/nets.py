"""Training material with the marks of the nets the game ships. Little bands are put together from the training instruments, mixed, taken apart by
test/parts/separate.py's nets, and every part gets the notes of whoever really ended up in it: separators put a synthetic guitar into "other" often enough.
    tools/.venv/stems/Scripts/python.exe test/parts/nets.py [pieces=120]      goes on where it was stopped; the last 12 pieces are only ever validation
Writes test/out/band/parts/nets/<n>.npz, then (all there) the pack test/out/band/parts/packn.{i16,json} for loader.py: set "nets"."""
import json, os, sys, time, numpy as np, torch
here = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, here); import loader, separate, train
from scipy.signal import resample_poly
SR, SEC, HELD = 24000, 27, 12; OUT = os.path.join(separate.root, 'test/out/band/parts/nets'); os.makedirs(OUT, exist_ok=True); N = SR * SEC; GTR = ('chug', 'strum', 'solo', 'ring', 'pickup', 'direct')

def compose(bank, aug, k, total):
    """-> {who: (stereo at 24 kHz, notes)}: a drummer, a bass, a guitar or two, sometimes keys and a voice, each with his own level and place"""
    r = np.random.default_rng(9000 + k); bank.rng = r; held = k >= total - HELD; items = [i for i in bank.val if i['set'] != 'guitarset'] if held else bank.pitched; of = lambda *kinds: [i for i in items if i['kind'] in kinds]; out = {}
    def take(l, db, amp=0.):
        it = l[int(r.integers(len(l)))]; a = r.uniform(0, max(1, it['n'] - N)); x = torch.from_numpy(bank.cut(it, a, N))[None].cuda(); n = it['notes'] - np.array([a / SR, 0, 0, 0], np.float32) if len(it['notes']) else np.zeros((0, 4), np.float32); n = n[(n[:, 0] < SEC) & (n[:, 0] + n[:, 1] > 0)] if len(n) else n
        if r.random() < amp: x = aug.amp(x)
        x = aug.color(x, 3); x = aug.room(x) if r.random() < .3 else x; x = x / aug.rms(x) * 10 ** (db / 20); p = r.uniform(-.5, .5) if it['bleed'] is None and not it['bass'] else 0; return torch.cat([x * np.sqrt(1 - p), x * np.sqrt(1 + p)]).cpu().numpy(), n
    real = [i for i in of(*GTR) if i['set'] != 'synth']; g = real if real and r.random() < .6 else of(*GTR); out['drums'] = take([i for i in bank.bleed if i['bleed'] == 'drums'], r.uniform(-3, 2)); out['guitar'] = take(g, r.uniform(-6, 2), .55 if g is real else 0)
    if r.random() < .2: x, n = take(of(*GTR), r.uniform(-8, 0)); out['guitar'] = (out['guitar'][0] + x, np.concatenate([out['guitar'][1], n]))
    if r.random() < .85: out['bass'] = take([i for i in items if i['bass']], r.uniform(-5, 1))
    if r.random() < .5: out['keys'] = take(of('melody', 'keys'), r.uniform(-9, -1))
    if r.random() < .5: out['vocals'] = take([i for i in bank.bleed if i['bleed'] == 'vocals'], r.uniform(-6, 2))
    s = .5 / max(np.abs(sum(x for x, _ in out.values())).max(), 1e-6); return {w: (x * s, n) for w, (x, n) in out.items()}

def owners(est, who, step=1.5):
    """whose notes are in this part: those of an instrument that is there with a good share of its sound at that moment; half there = not sure (flag 4)"""
    w = int(step * SR); m = est.mean(0); out = []; loud = np.sqrt((m ** 2).mean()) + 1e-6
    for x, n in who:
        if not len(n): continue
        y = x.mean(0); K = N // w; a, b = m[:K * w].reshape(K, w), y[:K * w].reshape(K, w); e = (b * b).sum(1); share = (a * b).sum(1) / (e + 1e-6); near = (a * b).sum(1) / np.sqrt(((a * a).sum(1) + 1e-9) * (e + 1e-9)); i = np.clip((np.maximum(n[:, 0], 0) / step).astype(int), 0, K - 1); n = n.copy(); yes = (share[i] > .4) & (near[i] > .3); may = (share[i] > .1) & ~yes; n[may, 3] = 4; out.append(n[yes | may])
    return np.concatenate(out) if out else np.zeros((0, 4), np.float32)

if __name__ == '__main__':
    total = int(sys.argv[1]) if len(sys.argv) > 1 else 120; todo = [k for k in range(total) if not os.path.exists(f'{OUT}/{k}.npz')]; print(len(todo), 'to do', flush=True)
    if todo:
        rng = np.random.default_rng(1); bank = loader.Bank(os.path.join(separate.root, 'test/out/band'), rng, ['synth', 'guitarset', 'gtechs'], 'pack,packg,pack3'); aug = train.Augment('cuda', rng); gtr = separate.roformer.mel_guitar(f'{separate.dl}/becruily-guitar/becruily_guitar.ckpt', dtype=torch.float16); rest = separate.band()
        for k in todo:
            t = time.time(); aug.g.manual_seed(k); band = compose(bank, aug, k, total); mix = sum(x for x, _ in band.values()); x = torch.from_numpy(resample_poly(mix, 147, 80, axis=1).astype(np.float32)); est = {'guitar': separate.chunks(gtr, x, 485100, 97020, 8820, 1)[0]}; q = rest(x - est['guitar'])
            for w in ('drums', 'bass', 'vocals', 'keys'): est[w] = q[w]
            low = {w: resample_poly(v.numpy(), 80, 147, axis=1)[:, :N] for w, v in est.items()}; low['other'] = mix - sum(low.values()); who = [v for w, v in band.items() if w not in ('drums', 'vocals')]; save = {'mix': (mix.mean(0) * 32767).round().astype(np.int16)}
            for w in ('guitar', 'bass', 'keys', 'other'):
                if np.sqrt((low[w] ** 2).mean()) > .01 * np.sqrt((mix ** 2).mean()): save[w] = (np.clip(low[w].mean(0), -1, 1) * 32767).round().astype(np.int16); save[w + '_n'] = owners(low[w], who)
            np.savez(f'{OUT}/{k}.tmp.npz', **save); os.replace(f'{OUT}/{k}.tmp.npz', f'{OUT}/{k}.npz'); print(k, *[f'{w} {len(save[w + "_n"])}' for w in ('guitar', 'bass', 'keys', 'other') if w in save], 'of', sum(len(n) for _, n in who), f'{time.time() - t:.1f} s', flush=True)
    d = os.path.join(separate.root, 'test/out/band/parts'); items, at = [], 0
    with open(d + '/packn.i16', 'wb') as f:
        for k in range(total):
            z = np.load(f'{OUT}/{k}.npz'); z['mix'].tofile(f); m = at; at += len(z['mix'])
            for w in ('guitar', 'bass', 'keys', 'other'):
                if w in z: z[w].tofile(f); n = z[w + '_n']; items.append(dict(at=at, n=len(z[w]), mix=m, notes=np.round(n.astype(float), 4).tolist(), set='nets', kind=w, bleed=None, bass=w == 'bass', track=None, test=k >= total - HELD)); at += len(z[w])
    json.dump(items, open(d + '/packn.json', 'w')); print(len(items), 'items', at / SR / 3600, 'hours')
