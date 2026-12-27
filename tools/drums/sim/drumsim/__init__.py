"""drumsim: a simulated air drummer. See ../README.md."""
import numpy as np
from .player import Player
from .motion import Motion
from .camera import Camera, track, NOISE
from .groove import Groove, DRUMMERS, SNARE, HAT, TOM, CRASH, FLOOR, KICK
from . import idle, patterns, mocap, tip

JOINTS = ['nose', 'shoulderL', 'shoulderR', 'elbowL', 'elbowR', 'wristL', 'wristR', 'handL', 'handR', 'hipL', 'hipR', 'kneeL', 'kneeR', 'ankleL', 'ankleR', 'toeL', 'toeR']
LANES = ['snare', 'hat', 'tom', 'crash', 'floor', 'kick']
_FLIP = {'L': 'R', 'R': 'L', 'kick': 'kick', 'kickL': 'kickL'}


class Clip:
    """A stretch of somebody in front of the camera. joints(t) → (T,17,3) metres. hits, taps, gestures, sections: the truth."""

    def __init__(s, player, motion, seconds, sections, source): s.player = player; s.motion = motion; s.seconds = seconds; s.sections = sections; s.source = source; s.hits, s.taps, s.gestures = labels(motion, sections)
    def joints(s, t, full=False): return s.motion.eval(t, full)


_G = np.arange(-.10, .0501, .002)


def exact(m, hits, others):
    """Put every hand label where the finished body really stops: t = the knuckles' downward speed has fallen under 3 % of the stroke's peak, tb = the hardest braking of that stroke."""
    hs = [h for h in hits if h['lane'] < 5]
    if not hs: return
    t = (np.array([h['t'] for h in hs])[:, None] + _G[None]); J = m.eval(t.ravel()); i = np.array([7 if (h['limb'] == 'L') != m.p.lefty else 8 for h in hs]); n = len(_G)
    P = J.reshape(len(hs), n, -1, 3)[np.arange(len(hs)), :, i]; v = np.gradient(P, .002, axis=1); a = np.linalg.norm(np.gradient(v, .002, axis=1), axis=2); d = -v[..., 1]
    for k, h in enumerate(hs):
        lo = np.searchsorted(_G, max(-.10, -.7 * h['gap'])); hi = np.searchsorted(_G, min(.05, .3 * h['next'])); pk = lo + int(np.argmax(d[k, lo:max(hi - 6, lo + 2)])); lim = max(.03 * d[k, pk], .012); q = np.flatnonzero(d[k, pk:hi] <= lim); h['v'] = float(d[k, pk])
        if len(q) and q[0] > 0: j = pk + q[0]; x = (d[k, j - 1] - lim) / max(d[k, j - 1] - d[k, j], 1e-9); T = h['t'] + _G[j - 1] + .002 * x
        else: j = pk + int(np.argmin(np.abs(d[k, pk:hi]))) if hi > pk + 1 else pk; T = h['t'] + _G[j]
        b = pk + int(np.argmax(a[k, pk:j + 2])); h['tb'] = float(min(h['t'] + _G[b], T)); h['t'] = float(T)


def labels(m, sections):
    hits = sorted((dict(h) for h in m.hits), key=lambda h: h['t']); g = []
    for l in 'LR':
        k = [h for h in hits if h['limb'] == l]
        for a, b in zip(k, k[1:] + [None]): a['next'] = b['t'] - a['t'] if b else 9.
    exact(m, hits, None); hits.sort(key=lambda h: h['t'])
    if m.p.lefty:
        for h in hits: h['limb'] = _FLIP[h['limb']]
    for kind, a, b in m.quiet:
        t = np.arange(a, b, .005); J = m.eval(t); w = J[:, 5:7]; e = J[:, 3:5]
        if kind == 'star': on = np.minimum(w[:, 0, 1], w[:, 1, 1]) > J[:, 0, 1] + .10 * m.p.H / 1.72
        else:
            c = lambda p, q, r: (q[:, 0] - p[:, 0]) * (r[:, 1] - p[:, 1]) - (q[:, 1] - p[:, 1]) * (r[:, 0] - p[:, 0]); a0, a1, b0, b1 = e[:, 0], w[:, 0], e[:, 1], w[:, 1]
            on = (c(a0, a1, b0) * c(a0, a1, b1) < 0) & (c(b0, b1, a0) * c(b0, b1, a1) < 0) & (np.minimum(w[:, 0, 1], w[:, 1, 1]) > J[:, 9, 1] + .15)
        k = np.flatnonzero(on)
        if len(k) > 30: g.append(dict(type=kind, t0=float(t[k[0]]), t1=float(t[k[-1]])))
    return hits, sorted((dict(h) for h in m.taps), key=lambda h: h['t']), g


class Sim:
    """Sim('train', seed). Splits hold different Groove drummers and different random streams, so nothing leaks."""

    def __init__(s, split='train', seed=0, idle_share=.40, mocap_share=.06, move_share=.10): s.split = split; s.move = move_share; s.mocap = mocap_share if mocap.names(split) else 0.; s.g = Groove(split); s.idle = idle_share; s.rng = np.random.default_rng([{'train': 1, 'validation': 2, 'test': 3}[split], seed])

    def performance(s, rng, sec, player):
        """What gets played: 62 % real drummers, the rest first beats, single pads, rolls, kicks, chart-like patterns and soundchecks."""
        if rng.random() < .62:
            p = s.g.pick(rng, sec, player.style, float(np.clip(rng.normal(.93, .13), .6, 1.2)), 3 if rng.random() < .5 else 1)
        else: p = patterns.make(rng, sec, player.style)
        p = patterns.simplify(p, rng, player)
        if rng.random() < .07:   # both feet kick: every other fast one goes to the left foot
            k = np.flatnonzero(p['lane'] == 5); g = np.diff(p['t'][k], prepend=-9); L = np.zeros(len(k), bool)
            for i in range(1, len(k)): L[i] = g[i] < .33 and not L[i - 1]
            p['double'] = (p['t'][k[L]], p['vel'][k[L]]); m = np.ones(len(p['t']), bool); m[k[L]] = False; p.update({q: p[q][m] for q in ('t', 'lane', 'vel', 'limb')})
        return p

    def clip(s, seconds=10., player=None, rng=None, kinds=None, **force):
        """A random clip: bouts of drumming between other things, or (6 %) a recorded real person who does not drum at all. kinds forces the timeline, e.g. ['drum'] or ['talk', 'drum']."""
        rng = rng or np.random.default_rng(s.rng.integers(1 << 62))
        if player is None and kinds is None and not force and rng.random() < s.mocap: return mocap.MocapClip(rng, s.split, seconds)
        player = player or Player(rng, **force); perf = None; bpm = rng.uniform(65, 150); m = Motion(player, rng, bpm); m.beats[0] = (-1e9, bpm, rng.uniform(-1, 0)); src = []; sec = []
        t = -rng.uniform(.5, 4.); i = 0; drumming = rng.random() > s.idle * .9
        while t < seconds + 1:
            if kinds: k = kinds[i % len(kinds)]
            elif drumming and m.away is None: k = 'drum'
            elif m.away is not None: k = 'walk'
            elif i == 0 and player.pose == 'stand' and rng.random() < .05: k = 'walk'; m.away = np.array([rng.choice([-1, 1]) * rng.uniform(1.4, 3.4), 0, rng.uniform(-.4, .4)]); m.root.to(t - 9, t - 8.9, m.away)
            else: k = idle.pick(rng, player.pose)
            if k == 'drum':
                L = float(np.clip(rng.exponential(16), 4, 60)); p = s.performance(rng, L, player); src.append(p['id']); q = dict(p); q['t'] = p['t'] + t + .5
                if 'double' in p: q['double'] = (p['double'][0] + t + .5, p['double'][1])
                m.drum(t, t + L + .5, q, p['bpm'], t + .5); t1 = t + L + .5 + (rng.uniform(.1, .5) if len(q['t']) else 0); drumming = False
            else:
                L = float(np.clip(rng.exponential(3.2), 1.6, 9)); L = min(L, 2.8) if k in ('star', 'power') else L; idle.play(m, k, t, t + L); t1 = t + L
                drumming = drumming or rng.random() < _back(s.idle)
            sec.append((k, float(t), float(t1))); t = t1; i += 1
        return Clip(player, m, seconds, sec, src)

    def frames(s, clip, cam=None, rng=None, noise=NOISE, t0=0., t1=None, seen=None):
        """The clip as the game's frames: dict t (seconds), dt, w, h, kp (T,17,3) as in docs/DRUMS.md, true (T,17,2) without the tracker's mistakes, tip (T,2,3) the tips of the sticks (sureness 0: none seen; seen: force it), move (T,3) how the camera moved since the picture before (Camera.motion), src (picture index)."""
        rng = rng or np.random.default_rng(clip.player.seed + 1); cam = cam or Camera(rng, clip.player, moving=s.move); cam.moving and cam.track is None and cam.follow(clip, rng, clip.seconds); tm, st, src = cam.clock(rng, t0, clip.seconds if t1 is None else t1); T = len(tm); e = cam.exposure * .36
        te = np.concatenate([tm - e, tm, tm + e]); J = clip.joints(te); q, z = cam.project(J, te, np.tile(tm, 3)); q = q.reshape(3, T, 17, 2); z = z.reshape(3, T, 17)
        roll = cam.rolling * (q[1, :, :, 1:2] - .5); v = (q[2] - q[0]) / (2 * e); mean = q.mean(0) + v * roll      # rolling shutter: lower rows are read later
        kp = track(rng, cam, mean, v * cam.exposure, z[1], noise) if noise else np.concatenate([mean, np.ones((T, 17, 1))], 2).astype('f4')
        sticks = np.zeros((T, 2, 3), 'f4'); X = tip.of(clip, te)      # the tips of the sticks as the eyes see them; for some players they never find them
        if X is not None and noise and (seen if seen is not None else rng.random() < tip.NOISE['seen']):
            u = cam.project(X, te, np.tile(tm, 3))[0].reshape(3, T, 2, 2); w = (u[2] - u[0]) / (2 * e); m = u.mean(0) + w * cam.rolling * (u[1, :, :, 1:2] - .5); body = float(np.median(np.linalg.norm((mean[:, 1] + mean[:, 2] - mean[:, 9] - mean[:, 10]) / 2, axis=1))) + 1e-3; sticks = tip.track(rng, cam, m, w * cam.exposure, mean[:, 7:9], body)
        if len(src) and (src != np.arange(T)).any(): kp = kp[src]; sticks = sticks[src]
        return dict(t=st, dt=np.diff(st, prepend=st[0] - 1 / cam.fps), w=round(720 * cam.aspect), h=720, kp=kp, tip=sticks, true=q[1].astype('f4'), move=cam.motion(tm).astype('f4'), src=src, cam=cam)

    def batch(s, n, seconds=8., fps=None, noise=NOISE, view=None, kinds=None, moving=None, **force):
        """n clips, padded to one length. moving: None = the share given to Sim, True, False. kp (n,T,17,3) f4, t (n,T) f8 seconds, dt, mask (n,T); hits, taps, gestures: one list per clip; meta: player and camera facts."""
        out = []
        for _ in range(n):
            rng = np.random.default_rng(s.rng.integers(1 << 62)); c = s.clip(seconds, rng=rng, kinds=kinds, **force); f = s.frames(c, Camera(rng, c.player, view=view, fps=fps, moving=s.move if moving is None else moving), rng, noise); out.append((c, f))
        T = max(len(f['t']) for _, f in out); B = dict(kp=np.zeros((n, T, 17, 3), 'f4'), true=np.zeros((n, T, 17, 2), 'f4'), move=np.zeros((n, T, 3), 'f4'), t=np.zeros((n, T)), dt=np.zeros((n, T), 'f4'), mask=np.zeros((n, T), bool), hits=[], taps=[], gestures=[], sections=[], meta=[])
        for i, (c, f) in enumerate(out):
            k = len(f['t']); B['mask'][i, :k] = True
            for q in ('kp', 'true', 'move', 't', 'dt'): B[q][i, :k] = f[q]
            B['t'][i, k:] = f['t'][-1] + np.arange(1, T - k + 1) / f['cam'].fps; B['hits'].append([h for h in c.hits if 0 <= h['t'] <= seconds]); B['taps'].append(c.taps); B['gestures'].append(c.gestures); B['sections'].append(c.sections)
            B['meta'].append(dict(fps=f['cam'].fps, exposure=f['cam'].exposure, view=f['cam'].view, pose=c.player.pose, lefty=c.player.lefty, kick=c.player.kick, tap=c.player.tap, aspect=f['cam'].aspect, moving=f['cam'].moving, skill=c.player.skill, source=c.source))
        return B


def _back(share):
    """Chance to go back to drumming after an activity, so that about `share` of the time is not drumming (bouts of 16 s, activities of 3.2 s)."""
    return float(np.clip(3.9 * (1 - share) / (share * 16.5), .15, 1.))


def targets(hits, t, limbs=('L', 'R', 'kick')):
    """Per frame and limb, for training: age = seconds since the last hit (inf before), next = seconds to the coming one, idx = its index in hits. Arrays (T, limbs)."""
    n = len(limbs); last = np.full((len(t), n), np.inf); nxt = np.full((len(t), n), np.inf); il = np.full((len(t), n), -1); inx = np.full((len(t), n), -1)
    for j, l in enumerate(limbs):
        k = np.array([i for i, h in enumerate(hits) if h['limb'] == l], int)
        if not len(k): continue
        T = np.array([hits[i]['t'] for i in k]); a = np.searchsorted(T, t, 'right'); ok = a > 0; last[ok, j] = t[ok] - T[a[ok] - 1]; il[ok, j] = k[a[ok] - 1]; ok = a < len(k); nxt[ok, j] = T[a[ok]] - t[ok]; inx[ok, j] = k[a[ok]]
    return dict(age=last, next=nxt, last=il, coming=inx)
