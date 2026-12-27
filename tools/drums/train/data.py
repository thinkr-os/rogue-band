"""Makes the training clips: python tools/drums/train/data.py <split> <clips> [--jobs 2] [--seconds 12] [--first 0] [--fps 60] [--pan 0..1] [--kinds talk,glasses] [--out test/out/drums/strike/data]
Each shard is 64 clips in one .npz; shards that exist are left alone, so stop and start as you like. Simulated players, simulated tracker mistakes."""
import os, sys, json, argparse, ctypes
for k in ('OMP_NUM_THREADS', 'OPENBLAS_NUM_THREADS', 'MKL_NUM_THREADS'): os.environ.setdefault(k, '1')
import numpy as np
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../..')); sys.path[:0] = [os.path.join(ROOT, 'tools/drums/sim'), os.path.dirname(os.path.abspath(__file__))]
DATA = os.path.join(ROOT, 'test/out/drums/strike', os.environ.get('STRIKE_DATA', 'data'))      # STRIKE_DATA: another folder, so that clips made with an older noise.json are never reused
from drumsim import Sim, Camera, Player, NOISE, mocap, tip
from guard import wait
SHARD = 64; LIMBS = {'L': 0, 'R': 1, 'kick': 2, 'kickL': 3}


def idle():
    """Lowest priority: the player's game and everybody else go first."""
    try: ctypes.windll.kernel32.SetPriorityClass(ctypes.c_void_p(-1), 0x40)
    except Exception: pass


def louder(k, rng):
    """The tracker's mistakes, this much bigger or smaller. The tracker may still be replaced by a better one, so the model learns a range."""
    n = dict(NOISE)
    for q in ('offset', 'pose', 'slow', 'white', 'blur'): f = k * float(np.exp(rng.normal(0, .15))); n[q] = {a: b * f for a, b in NOISE[q].items()}
    n['lost'] = {**NOISE['lost'], 'rate': NOISE['lost']['rate'] * k * float(np.exp(rng.uniform(0, 1.4)))}; return n      # measured: on new people the real tracker loses wrists 2.4 times as often as the model fitted to the training people


def places(clip, cam):
    """Where this player's knuckles are over the five pads, for each hand: (2,5,2) in s from the neck, as in features.py; for who has a kit for the tips: where that hangs. NaN for recorded people, who have none."""
    p = clip.player
    if not hasattr(clip, 'motion') or clip.motion is None or not hasattr(clip.motion, 'eval'): return np.full((2, 5, 2), np.nan, 'f4')
    if getattr(p, 'goal', None) is not None: return np.stack([p.goal] * 2).astype('f4')
    J = clip.joints(np.arange(0, clip.seconds, .25)); mid = (J[:, 1] + J[:, 2]).mean(0) / 2; m = -1 if p.lefty else 1
    w = np.array([[p.pad(h, l) for l in range(5)] for h in (0, 1)]) * np.array([m, 1, 1]) + mid
    if p.lefty: w = w[::-1]      # the pad of the player's own left hand first
    tr, cam.track = cam.track, None; P = lambda x: cam.project(x)[0]
    q = P(J); n = (q[:, 1] + q[:, 2]) / 2; s = .5 * (np.linalg.norm(n - (q[:, 9] + q[:, 10]) / 2, axis=1) + 1.3 * np.linalg.norm(q[:, 1] - q[:, 2], axis=1)).mean(); w = P(w); cam.track = tr; return ((w - n.mean(0)) / s).astype('f4')      # as a camera that stands still sees them


def pack(H):
    """Hits as numbers: limb, lane, t, tb, ti, vel, care, h."""
    return np.array([[LIMBS[h['limb']], h['lane'], h['t'], h['tb'], h.get('ti', h['t']), h['vel'], h.get('care', True), h.get('h', 0)] for h in H], 'f8').reshape(-1, 8)


def one(sim, seconds, kind, fps, pan, kinds=None):
    """60 pictures a second is what a good webcam gives, 30 what most give; one clip in seven has something else."""
    wait(); rng = np.random.default_rng(sim.rng.integers(1 << 62)); rate = fps or [30, 60, None][int(rng.choice(3, p=[.3, .55, .15]))]
    if kind == 'loud': noise = louder(float(np.exp(rng.normal(.1, .35))), rng) if rng.random() > .04 else None
    else: noise = NOISE
    if kinds is None and rng.random() < sim.mocap: c = mocap.MocapClip(rng, sim.split, seconds); cam = Camera(rng, c.player, fps=rate, moving=bool(rng.random() < pan))
    else: p = Player(rng); cam = Camera(rng, p, fps=rate, moving=bool(rng.random() < pan)); tip.kit(p, rng, cam); c = sim.clip(seconds, player=p, rng=rng, kinds=kinds)
    f = sim.frames(c, cam, rng, noise); H = [h for h in c.hits if -.2 <= h['t'] <= seconds + .2]
    p = c.player; meta = dict(fps=cam.fps, exposure=cam.exposure, view=cam.view, pose=p.pose, lefty=p.lefty, kick=p.kick, tap=p.tap, aspect=cam.aspect, skill=p.skill, source=[str(x) for x in c.source], late=getattr(p, 'late', 0), held=getattr(p, 'held', 'none'), mind=getattr(p, 'mind', 'fist'), tips=getattr(p, 'goal', None) is not None, A0=getattr(p, 'A0', 0), pan=cam.moving, sections=c.sections, gestures=c.gestures, taps=[h['t'] for h in c.taps])
    return f['kp'], f['t'], pack(H), places(c, cam), meta, f['move'], f['tip']


def shard(a):
    split, seconds, i, out, kind, fps, pan, kinds = a; idle(); path = os.path.join(out, f'{split}-{i:05d}.npz')
    if os.path.exists(path): return path
    sim = Sim(split, seed=1000 + i); R = [one(sim, seconds, kind, fps, pan, kinds) for _ in range(SHARD)]; T = max(len(r[1]) for r in R); kp = np.zeros((SHARD, T, 17, 3), 'f4'); mv = np.zeros((SHARD, T, 3), 'f4'); tp = np.zeros((SHARD, T, 2, 3), 'f4'); t = np.zeros((SHARD, T)); n = np.array([len(r[1]) for r in R])
    for j, r in enumerate(R): kp[j, :n[j]] = r[0]; mv[j, :n[j]] = r[5]; tp[j, :n[j]] = r[6]; t[j, :n[j]] = r[1]
    h = np.concatenate([np.concatenate([np.full((len(r[2]), 1), j), r[2]], 1) for j, r in enumerate(R)]); np.savez(path[:-4] + '.tmp.npz', kp=kp, tip=tp, move=mv, t=t, n=n, hits=h, pads=np.stack([r[3] for r in R]), meta=json.dumps([r[4] for r in R])); os.replace(path[:-4] + '.tmp.npz', path); return path


if __name__ == '__main__':
    A = argparse.ArgumentParser(); A.add_argument('split'); A.add_argument('clips', type=int); A.add_argument('--jobs', type=int, default=2); A.add_argument('--seconds', type=float, default=12.); A.add_argument('--first', type=int, default=0); A.add_argument('--fps', type=float, default=0); A.add_argument('--pan', type=float, default=.3); A.add_argument('--kinds', default=''); A.add_argument('--out', default=DATA); a = A.parse_args(); idle(); os.makedirs(a.out, exist_ok=True)
    from multiprocessing import Pool
    import time; t0 = time.time(); kind = 'loud' if a.split == 'train' else 'as measured'; W = [(a.split, a.seconds, i, a.out, kind, a.fps, a.pan, a.kinds.split(',') if a.kinds else None) for i in range(a.first, a.first + -(-a.clips // SHARD))]
    with Pool(min(2, a.jobs)) as P:
        for k, p in enumerate(P.imap_unordered(shard, W)): print(f'{k + 1}/{len(W)} {os.path.basename(p)} {time.time() - t0:.0f} s', flush=True)
