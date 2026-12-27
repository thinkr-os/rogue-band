"""How good is it, through the game's own JavaScript runtime:  python tools/drums/train/eval.py [test30 test60 testpan checked | films:test/out/drums/sim/val1[@folder of the tracks, j]] [--limit shards] [--weights file.js] [--known 0|1] [--move 0|1] [--song]
Prints one line per set and limb and, below, the kinds of playing apart. --known 1 gives the pad places of the simulated player (as after a soundcheck); `checked` runs the real fitSoundcheck instead. Everything is simulated; `films:` has the real tracker in the loop."""
import argparse, glob, json, os, subprocess, sys, tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from data import ROOT, idle, pack
from score import Tally, match, quiet
SONG = '--song' in sys.argv      # the hits come out of a song whose notes the game knows (strike.expect): the note is where the player meant to hit
D = os.path.join(ROOT, 'test/out/drums/strike', os.environ.get('STRIKE_DATA', 'data'))      # data-final: made with the final simulator


def load(name, limit):
    """→ list of dict(kp, t, ok, move, tip, hits (with a column in front), meta, pads)"""
    if name.startswith('films:'):
        from real import tracked; folder, _, tr = name[6:].partition('@')
        for f in tracked(os.path.join(ROOT, folder), tr or 'j'):
            m = f['meta']; p = m['player']; c = m['camera']; H = pack(f['hits']); yield dict(kp=f['kp'], t=f['t'], ok=f['ok'], move=f['move'], tip=f['tip'], hits=np.concatenate([np.zeros((len(H), 1)), H], 1), name=f['name'], net=f['net'], pads=None,
                       meta=dict(fps=m['fps'], view=c['view'], lefty=p['lefty'], pose=p['pose'], kick=p['kick'], tap=p['tap'], aspect=m['w'] / m['h'], pan=bool(c.get('moving')), source=[str(m.get('source', ''))], sections=f['sections'], gestures=f['gestures'], taps=[x['t'] for x in f['taps']], exposure=c.get('exposure', 0), skill=p.get('skill', 0)))
        return
    for f in sorted(glob.glob(os.path.join(D, name, '*.npz')))[:limit or None]:
        if '.tmp.' in f: continue
        z = np.load(f); M = json.loads(str(z['meta'])); K, T, V, n, h, P = z['kp'], z['t'], z['move'], z['n'], z['hits'], z['pads']; E = z['tip'] if 'tip' in z else np.zeros((*K.shape[:2], 2, 3), 'f4')
        for j in range(len(n)): k = n[j]; yield dict(kp=K[j, :k], t=T[j, :k], ok=np.ones(k, 'f4'), move=V[j, :k], tip=E[j, :k], hits=h[h[:, 0] == j], meta=M[j], pads=P[j])


def play(C, known, move, weights, plan=False, jobs=2):
    """Two processes side by side."""
    from concurrent.futures import ThreadPoolExecutor
    P = [C[i::jobs] for i in range(jobs) if C[i::jobs]]
    with ThreadPoolExecutor(jobs) as pool: R = list(pool.map(lambda c: _play(c, known, move, weights, plan), P))
    out = [None] * len(C)
    for i, r in enumerate(R): out[i::jobs] = r['clips']
    return dict(usPerFrame=float(np.mean([r['usPerFrame'] for r in R])), clips=out)


def _play(C, known, move, weights, plan):
    head = []; body = []; pad = lambda b: b + bytes(-len(b) % 8)
    for c in C:
        m = c['meta']; h = dict(n=len(c['t']), aspect=m['aspect'], lefty=bool(m['lefty']), double=bool((c['hits'][:, 1] == 3).any()))
        if plan: from checked import plan as pl; h['plan'] = pl(m['lefty'])
        elif known and c['pads'] is not None and not np.isnan(c['pads']).any(): h['places'] = [float(x) for x in c['pads'].mean(0).ravel()]
        if SONG: h['song'] = [[float(x[5] * 1000), int(x[1] >= 2)] for x in c['hits']]
        head.append(h); body += [pad((c['t'] * 1000).astype('<f8').tobytes()), pad(c['ok'].astype('<f4').tobytes()), pad(c['kp'].astype('<f4').tobytes()), pad((c['move'] * move).astype('<f4').tobytes()), pad(c['tip'].astype('<f4').tobytes())]
    J = json.dumps(head).encode(); f = tempfile.mktemp(dir=os.path.join(ROOT, 'test/out/drums/strike')); open(f, 'wb').write(pad(len(J).to_bytes(4, 'little') + J) + b''.join(body))
    subprocess.run(['node', os.path.join(ROOT, 'tools/drums/train/play.mjs'), f, f + '.json'] + ([f'--weights={weights}'] if weights else []), check=True, cwd=ROOT); R = json.load(open(f + '.json')); os.remove(f); os.remove(f + '.json'); return R


def kinds(c, h):
    """Which piles a true hit belongs to."""
    r = ['fast (< 180 ms apart)' if h[8 + 1] < .18 else 'slow'] if len(h) > 9 else []
    r.append('quiet (< .35)' if h[6] < .35 else 'loud'); m = c['meta']; r.append('left-handed' if m['lefty'] else 'right-handed'); r.append('view ' + m['view']); r.append(m['pose']); r.append(f'{m["fps"]:.0f} fps'); return r


def report(name, C, R):
    T = {'hands': Tally(), 'kick': Tally()}; K = {}; I = {}; sign = dict(star=[0, 0], power=[0, 0]); wrong = 0; minutes = 0; F = []; tap = [0, 0]; per = []
    for c, r in zip(C, R['clips']):
        t = c['t']; m = c['meta']; det = np.array([[x[0] / 1000, x[1] / 1000, *(np.eye(5)[min(x[3], 4)] if x[2] < 2 else np.zeros(5)), x[4], x[5]] for x in r['hits']]).reshape(-1, 9); limb = np.array([x[2] for x in r['hits']], int); a, b = t[0], t[-1]
        if 'fit' in r:
            a = r['plan_end'] if 'plan_end' in r else c['end']; F.append((r['fit'], c)); keep = det[:, 1] >= a if len(det) else np.zeros(0, bool); det, limb = det[keep], limb[keep]
        H = c['hits']; H = H[(H[:, 4] > a + .15) & (H[:, 4] < b - .15)]; det_in = (det[:, 1] > a) if len(det) else np.zeros(0, bool); q = quiet(m, a, b); g = [np.inf] * len(H)
        for k, name_, codes in ((0, 'hands', [0]), (1, 'hands', [1]), (2, 'kick', [2, 3])):
            if k == 2 and r['kick'] == 'key': continue
            h = H[np.isin(H[:, 1], codes)]; h = h[np.argsort(h[:, 4])]; gap = np.diff(h[:, 4], prepend=-9); d = det[(limb == k) & det_in] if len(det) else det; h2 = np.concatenate([h, gap[:, None]], 1); good, miss, extra = T[name_].add(d, h, q)
            if k == 2 and m.get('taps'): w = np.array(m['taps']); w = w[(w > a + .15) & (w < b - .15)]; w = w[[not len(h) or np.abs(h[:, 4] - x).min() > .12 for x in w]] if len(w) else w; tap[0] += sum(1 for x in w if any(abs(d[i, 1] - x) < .08 for i in extra)); tap[1] += len(w)      # the other foot keeps time: does that sound like a kick?
            if name.startswith('films'): per.append((name_, c.get('name', ''), m['fps'], len(good), len(miss), len(extra)))
            for (_, j), ok in [(x, 1) for x in good] + [((0, j), 0) for j in miss]:
                for w in kinds(c, h2[j]): e = K.setdefault((name_, w), [0, 0]); e[0] += ok; e[1] += 1
            for u, v, z in m['sections']:
                if u != 'drum' and min(z, b) - max(v, a) > .8: e = I.setdefault(u, [0., 0, 0]); e[0] += (min(z, b) - max(v, a) - .6) * (k == 0); e[1 + (k == 2)] += sum(1 for i in extra if max(v, a) + .6 <= d[i, 1] < min(z, b))
        found = set()
        for x in r['signs']:
            x_ = x[0] / 1000
            if x_ < a: continue
            hit = [n for n, y in enumerate(m['gestures']) if y['type'] == x[1] and y['t0'] - .1 <= x_ <= y['t1'] + .3]
            if hit: found.add(hit[0])
            else: wrong += 1; I.setdefault('sign ' + x[1] + ' in ' + next((u for u, v, z in m['sections'] if v <= x_ < z), '?'), [0., 0, 0])[1] += 1
        for n, y in enumerate(m['gestures']): use = y['t1'] - y['t0'] > .45 and y['t0'] > a and y['t1'] < b; sign[y['type']][1] += use; sign[y['type']][0] += use and n in found
        minutes += (b - a) / 60
    print(f'== {name}: {len(C)} clips, {minutes:.0f} min, {R["usPerFrame"]:.0f} us a picture'); [print(f'   {k:6}', v) for k, v in T.items()]; tot = sum(v.idlef for v in T.values()) / max(T['hands'].idle / 2 / 60, 1e-9); print(f'   false hits, all limbs, while not drumming: {tot:.2f} a minute of {T["hands"].idle / 120:.0f}')
    print(f'   signs: star {sign["star"][0]}/{sign["star"][1]}, power {sign["power"][0]}/{sign["power"][1]}, wrong {wrong}'); print('   found: ' + ' · '.join(f'{a} {w} {v[0] / v[1]:.3f} ({v[1]})' for (a, w), v in sorted(K.items()) if v[1] > 30))
    if tap[1]: print(f'   the other foot taps {tap[1]} times away from any kick: {tap[0]} of them were taken for one ({100 * tap[0] / tap[1]:.1f} %)')
    if per and '--films' in sys.argv: print('   found/missed/false: ' + ' · '.join(f'{q[1]} {q[2]:.0f} fps {q[0]} {q[3]}/{q[4]}/{q[5]}' for q in per))
    print('   false while: ' + ' · '.join(f'{k} {v[1]}+{v[2]} in {v[0] / 60:.1f} min' for k, v in sorted(I.items(), key=lambda x: -x[1][1] - x[1][2]) if v[1] + v[2])); return T, F


if __name__ == '__main__':
    A = argparse.ArgumentParser(); A.add_argument('sets', nargs='*', default=['test30', 'test60']); A.add_argument('--limit', type=int, default=0); A.add_argument('--weights', default=''); A.add_argument('--known', type=int, default=1); A.add_argument('--move', type=float, default=0); A.add_argument('--deaf', type=int, default=0, help='1: films without what the eyes reported about a moving camera'); A.add_argument('--films', action='store_true', help='each film apart'); A.add_argument('--song', action='store_true', help='as in a song: the game knows when a hit is due'); a = A.parse_args(); idle()
    for s in a.sets:
        C = list(load(s, a.limit)); pl = s == 'checked'
        if pl:
            from checked import plan
            for c in C: c['end'] = plan(c['meta']['lefty'])['end'] / 1000 + .5
        if not C: print('nothing in', s); continue
        R = play(C, a.known, 1 - a.deaf if s.startswith('films') else a.move, a.weights, pl); T, F = report(s + (' (soundcheck by fitSoundcheck)' if pl else ' (pads known)' if a.known and not s.startswith('films') else ' (no soundcheck)') + (f' tracker {sorted({str(c.get("net")) for c in C})}' if s.startswith('films') else ''), C, R)
        if s.startswith('films'):
            K = [i for i, c in enumerate(C) if c['ok'].mean() > .95]; print(f'   the tracker loses or never finds the player in {len(C) - len(K)} films: ' + ', '.join(f'{c["name"]} {100 * c["ok"].mean():.0f} %' for c in C if c['ok'].mean() <= .95))
            if len(K) < len(C): report(s + ', only films in which it follows the player', [C[i] for i in K], dict(R, clips=[R['clips'][i] for i in K]))
        if pl:
            f = [x for x, _ in F if x]; print(f'   fits {len(f)}/{len(F)}; offset sd {np.std([x["offsetMs"] for x in f]):.1f} median {np.median([x["offsetMs"] for x in f]):.0f} ms, spread median {np.median([x["spreadMs"] for x in f]):.0f} ms, false hits while frozen {np.mean([x["falseHits"] for x in f]):.2f}, {np.median([x["ms"] for x in f]):.0f} ms of sums'); E = []
            for x, c in F:
                if not x: continue
                H = c['hits']; H = H[H[:, 4] > c['end']]; E.append(np.median((H[:, 4] - H[:, 5]) * 1000) if len(H) else np.nan)      # what this player's braking is late by, against what was meant
            G = []
            for (x, c), r in zip(F, R['clips']):
                if not x: continue
                H = c['hits']; H = H[(H[:, 4] > c['end']) & (H[:, 7] > 0)]; D = np.array([[q[0], q[1] - x['offsetMs'], 5 if q[2] == 2 else 0] for q in r['hits']]).reshape(-1, 3); D = D[D[:, 0] > c['end'] * 1000]; g = []
                for h in H: d = D[(D[:, 2] == 5) == (h[2] == 5)]; e = d[:, 1] - h[5] * 1000; g += [e[np.abs(e).argmin()]] if len(e) and np.abs(e).min() < 100 else []
                if len(g) > 8: G.append(np.median(g))
            G = np.array(G); print(f'   as the judge sees it: after the soundcheck a player is off the beat they mean by {G.mean():+.0f} ms on average, sd {G.std():.0f}; more than 20 ms: {(np.abs(G) > 20).sum()} of {len(G)}; first player of the fixtures {G[0]:+.0f}')
            print(f'   offset learned in the soundcheck minus the one that fits the playing after it: mean {np.nanmean([x["offsetMs"] - e for x, e in zip(f, E)]):+.0f}, sd {np.nanstd([x["offsetMs"] - e for x, e in zip(f, E)]):.0f} ms')
