"""python tools/drums/train/checked.py [players] [--jobs 2]      A player does the game's own soundcheck and then plays: one long simulated clip per player, same body, camera and tracker mistakes throughout. → test/out/drums/strike/data/checked"""
import argparse, json, os, subprocess, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from data import ROOT, DATA, idle, pack, places, tip, NOISE, Sim, Camera
import numpy as np
from guard import wait
from drumsim import Clip
from drumsim.player import Player
from drumsim.motion import Motion
from drumsim import idle as doing
DIR = os.path.join(DATA, 'checked'); AT = 2.


def plan(lefty):
    """The plan of src/ui/drums/plan.js, first beat at AT seconds."""
    f = os.path.join(DIR, f'plan{int(lefty)}.json')
    if not os.path.exists(f):
        js = f"import {{ steps, pin, makePlan }} from './src/ui/drums/plan.js'; let t = {AT * 1000}; const p = steps({{ kick: 'foot', lefty: {str(bool(lefty)).lower()} }}).map(s => {{ const q = pin(s, t); t = q.to; return q; }}); process.stdout.write(JSON.stringify({{ ...makePlan(p, {{ lefty: {str(bool(lefty)).lower()}, kick: 'foot' }}), end: t }}));"
        os.makedirs(DIR, exist_ok=True); s = subprocess.run(['node', '--input-type=module', '-e', js], cwd=ROOT, capture_output=True, text=True, check=True).stdout; open(f, 'w').write(s)
    return json.load(open(f))


def one(i):
    from drumsim.stick import stick
    idle(); f = os.path.join(DIR, f'p{i:04d}.npz')
    if os.path.exists(f): return f
    wait(); rng = np.random.default_rng([91, i]); sim = Sim('test', seed=9000 + i); p = Player(rng); P = plan(p.lefty); fps = 60 if i % 2 else 30; cam = Camera(rng, p, fps=fps, moving=False); tip.kit(p, rng, cam); m = Motion(p, rng, 100.); m.beats[0] = (-1e9, 100., 0.); sec = []; end = P['end'] / 1000
    # the soundcheck: what was asked for, on the click, with this player's own habits
    h = [(x['t'] / 1000, x['lane']) for s in P['steps'] for x in s['hits']]; t = np.array([x[0] for x in h]); l = np.array([x[1] for x in h]); v = np.clip(rng.normal(.75, .07, len(h)), .4, 1.); a, b = t[0] - 1.2, t[-1] + .3
    doing.play(m, 'resting', -2., a); sec.append(('resting', -2., a)); m.drum(a, b, dict(t=t, lane=l, vel=v, limb=stick(t, l, v, p.style, rng).astype(int), bpm=100.), 100., t[0]); sec.append(('drum', a, b))
    s = {x['id']: x for x in P['steps']}; c = s['up']['from'] / 1000; doing.play(m, 'resting', b, c - .3); sec.append(('resting', b, c - .3)); doing.play(m, 'star', c - .3, c + 2.4); sec.append(('star', c - .3, c + 2.4)); x = end + 1.; doing.play(m, 'resting', c + 2.4, x); sec.append(('resting', c + 2.4, x))
    q = sim.performance(rng, 20., p); q = dict(q); q['t'] = q['t'] + x + .5; q.pop('double', None); m.drum(x, x + 20.5, q, q['bpm'], x + .5); sec.append(('drum', x, x + 20.5)); x += 20.8; k = doing.pick(rng, 'sit'); doing.play(m, k, x, x + 5.); sec.append((k, x, x + 5.)); end2 = x + 5.
    clip = Clip(p, m, end2, sec, [q['id']]); f_ = sim.frames(clip, cam, rng, NOISE)
    meta = dict(fps=cam.fps, exposure=cam.exposure, view=cam.view, pose=p.pose, lefty=p.lefty, kick=p.kick, tap=p.tap, aspect=cam.aspect, skill=p.skill, pan=False, held=p.held, mind=p.mind, tips=getattr(p, 'goal', None) is not None, source=[q['id']], sections=sec, gestures=clip.gestures, taps=[]); H = pack(clip.hits)
    np.savez(f[:-4] + '.tmp.npz', kp=f_['kp'][None], move=f_['move'][None], tip=f_['tip'][None], t=f_['t'][None], n=np.array([len(f_['t'])]), hits=np.concatenate([np.zeros((len(H), 1)), H], 1), pads=places(clip, cam)[None], meta=json.dumps([meta])); os.replace(f[:-4] + '.tmp.npz', f); return f


if __name__ == '__main__':
    A = argparse.ArgumentParser(); A.add_argument('n', type=int, nargs='?', default=128); A.add_argument('--jobs', type=int, default=2); a = A.parse_args(); idle(); plan(0); plan(1)
    from multiprocessing import Pool
    with Pool(min(2, a.jobs)) as P:
        for k, f in enumerate(P.imap_unordered(one, range(a.n))):
            if k % 16 == 15: print(k + 1, flush=True)
