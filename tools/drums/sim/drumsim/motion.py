"""From strikes and activities to a moving body. A Motion is a set of closed-form tracks: joints(t) can be asked at any set of times, so frames, exposures and labels all come from the same curve."""
import numpy as np
from .util import prof, a_for_brake, Track, Noise, norm, dot, rot, euler, two_bone

V = lambda x, y, z: np.array([x, y, z], float)
JN = 17


def pulses(T, A, t, tau, n=3):
    """Sum of the last n little kicks A*(x/tau)*exp(1-x/tau) that started at times T (sorted)."""
    out = np.zeros(len(t))
    if len(T) == 0: return out
    i = np.searchsorted(T, t, 'right') - 1
    for k in range(n):
        j = i - k; ok = j >= 0; x = (t - T[np.maximum(j, 0)]) / tau; out += np.where(ok, A[np.maximum(j, 0)] * x * np.exp(1 - np.clip(x, 0, 40)), 0)
    return out


class Two:
    """Height of the knuckles and of the wrist over the pad, moving together: the wrist makes the share k of every move. What is left bends the hand."""

    def __init__(s, k): s.a = Track(0.); s.b = Track(0.); s.k = k
    def to(s, t0, t1, v, a=2., b=2.): s.a.to(t0, t1, v, a, b); s.b.to(t0, t1, v * s.k, a, b)
    def __call__(s, t): return s.a(t), s.b(t)


class Motion:
    def __init__(self, player, rng, tempo=100.):
        s = self; p = s.p = player; s.R = rng; s.hits = []; s.taps = []; s.gestures = []; s.quiet = []; s.osc = [[], []]
        s.beats = [(-1e9, tempo, 0.)]
        s.n = Noise(rng, 26, .08, .9, 4, .8); s.n2 = Noise(rng, 14, 1.2, 9., 4, .9); s.nt = Noise(rng, 12, .012, .12, 3, .3)
        s.root = Track(V(0, 0, 0)); s.head = Track(V(0, 0, 0)); s.bow = Track(V(0, 0, 0)); s.turnt = Track(0.); s.grv = Track(0.); s.rise = Track(0.)
        s.breath = (2 * np.pi * rng.uniform(.18, .38), rng.uniform(0, 6.3), rng.uniform(.002, .007))
        s._static()
        s.base = [Track(s.anchor['thighL']), Track(s.anchor['thighR'])]; s.att = [Track(0.), Track(0.)]; s.h = [Two(1 - p.wrist), Two(1 - p.wrist)]; s.flex = [Track(-.15), Track(-.15)]; s.bobt = [Track(0.), Track(0.)]
        s.free = [Track(1.), Track(1.)]   # 1 = hand does something else, 0 = playing (only used for the look of the fingers)
        s.ball = [Track(0.), Track(0.)]; s.heel = [Track(p.heelup if p.kick == 'leg' and i == 1 else 0.) for i in (0, 1)]; s.step = [Track(V(0, 0, 0)), Track(V(0, 0, 0))]
        s.rec = [[], []]; s.krec = []; s._r = None; s.away = None

    # ---- the body at rest, and the places a hand can go to
    def _static(s):
        p = s.p
        if p.pose == 'sit':
            s.py = p.seat + .085; s.fp = []; s.thighdir = []
            for i, q in enumerate((1, -1)):
                kh = p.shank * .97 + p.ankle; dy = np.clip(kh - s.py, -p.thigh * .55, p.thigh * .35); r = np.sqrt(p.thigh ** 2 - dy * dy); a = p.knee[i]
                k = V(q * p.hip + r * np.sin(a), s.py + dy, r * np.cos(a)); f = V(k[0] + .03 * q, 0, k[2] + p.reach[i]); s.fp.append(f)
        else:
            L = p.thigh + p.shank; s.fp = [V(q * p.stance, 0, p.fwd[i]) for i, q in enumerate((1, -1))]
            s.py = p.ankle + min(np.sqrt((L * .985) ** 2 - (p.stance - p.hip) ** 2 - f * f) for f in p.fwd)
        s.P0 = V(0, s.py, 0); t = np.zeros(1)
        rp = euler(np.array([p.lean]), np.array([p.turn * .4]), t); rc = euler(np.array([p.lean + p.hunch]), np.array([p.turn]), t); s.top0 = (s.P0 + rp[0] @ V(0, .45 * p.torso, 0) + rc[0] @ V(0, .55 * p.torso, 0))
        H = p.H; top = s.top0; face = top + V(0, p.neck + p.noseup, p.nosefwd + .02); a = s.anchor = {}
        a['nose'] = face; a['mouth'] = face + V(0, -.05 * H / 1.7, 0); a['crown'] = face + V(0, .13, -.09); a['neck'] = top + V(0, .03, .02); a['chest'] = top + V(0, -.16, .13); a['belly'] = top + V(0, -.36, .16)
        for i, (n, q) in enumerate((('L', 1), ('R', -1))):
            sh = top + V(q * p.sw / 2, 0, 0); a['sh' + n] = sh; a['ear' + n] = face + V(q * .085, .02, -.10); a['eye' + n] = face + V(q * .045, .045, -.01); a['up' + n] = sh + V(q * .10, .42 * H / 1.7, .10); a['wave' + n] = sh + V(q * .22, .14, .16)
            a['side' + n] = sh + V(q * .09, -(p.upper + p.fore) * .93 - p.hand * .7, .06); a['out' + n] = sh + V(q * .22, -.22, .30); a['fwd' + n] = V(q * .16, top[1] - .28, top[2] + .42); a['cup' + n] = V(q * .33, top[1] - .42, top[2] + .30)
            if p.pose == 'sit':
                kh = p.shank * .97 + p.ankle; k = s.fp[i] - V(.03 * q, 0, p.reach[i]) + V(0, kh, 0); hipj = V(q * p.hip, s.py, 0); a['thigh' + n] = hipj + (k - hipj) * .72 + V(0, .10, 0); a['knee' + n] = k + V(0, .08, .02); a['low' + n] = V(q * .42, .16, .22)
            else: a['thigh' + n] = a['side' + n]; a['knee' + n] = V(q * p.stance, s.py * .55, .16); a['low' + n] = V(q * .40, .30, .30)

    def beat(s, t):
        """(phase in beats, tempo, 0..1 how much the body follows: fades where the tempo changes) at times t."""
        t0 = np.array([b[0] for b in s.beats]); i = np.clip(np.searchsorted(t0, t, 'right') - 1, 0, None); bpm = np.array([b[1] for b in s.beats])[i]; ph = np.array([b[2] for b in s.beats])[i]
        nx = np.append(t0[1:], 1e9)[i]; return (t - ph) * bpm / 60, bpm, np.clip((t - t0[i]) / .7, 0, 1) * np.clip((nx - t) / .5, 0, 1)

    def padat(s, h, lane, T):
        p = s.p; w = s.nt(np.array([T]))[0]; o = 0 if h == 0 else 3; return s.top0 + p.pad(h, lane) + w[o:o + 3] * p.wander * np.array([1, 1, .8]) + w[6:9] * p.wander * .5

    # ---- drumming
    def drum(s, t0, t1, perf, bpm=None, phase=0.):
        """Play perf (dict t absolute seconds = the moment meant, lane, vel, limb) between t0 and t1."""
        R = s.R; p = s.p
        if bpm: s.beats.append((t0, bpm, phase))
        s.grv.to(t0, t0 + .8, 1.); s.bow.to(t0, t0 + .8, V(0, 0, 0)); s.turnt.to(t0, t0 + .8, 0.); s.head.to(t0, t0 + .6, V(0, 0, 0))
        t = np.asarray(perf['t'], float); lane = np.asarray(perf['lane'], int); vel = np.asarray(perf['vel'], float); limb = np.asarray(perf['limb'], int)
        slow = Noise(R, 1, .05, .4, 3)(t)[:, 0] if len(t) else t; mean = p.late if perf.get('late', True) else 0.
        tb = t + mean + slow * p.drift_t + R.normal(0, p.jit, len(t)) * (1 if not perf.get('tight') else .35)
        for h in (0, 1):
            k = np.flatnonzero(limb == h); s._hand(h, t0, t1, t[k], tb[k], lane[k], vel[k])
        k = np.flatnonzero((lane == 5) & (limb == 2)); s._foot(1, t0, t1, t[k], tb[k], vel[k], p.kick, 5)
        dbl = perf.get('double')
        if dbl is not None and len(dbl[0]): s._foot(0, t0, t1, dbl[0], dbl[0] + R.normal(mean, p.jit, len(dbl[0])), dbl[1], 'heel' if p.kick in ('heel', 'toe') else p.kick, 5)
        elif p.tap != 'none':
            if p.tap == 'pedal': k = np.flatnonzero(limb == 3); tt = t[k]
            else: b = 60 / s.beats[-1][1]; b = b * (2 if b < .4 else 1); tt = np.arange(np.ceil((t0 - s.beats[-1][2]) / b), np.floor((t1 - s.beats[-1][2]) / b)) * b + s.beats[-1][2]
            tt = tt[(tt > t0 + .3) & (tt < t1 - .1)]; s._foot(0, t0, t1, tt, tt + R.normal(mean, p.jit * 1.2, len(tt)), R.uniform(.3, .8, len(tt)), 'toe' if p.tap == 'toe' else 'heel', -1)
        s._r = None

    def _hand(s, h, t0, t1, ti, tb, lane, vel):
        p = s.p; R = s.R; base, H, bob = s.base[h], s.h[h], s.bobt[h]
        if len(tb):   # one hand can only do so much
            keep = [0]
            for i in range(1, len(tb)):
                d = tb[i] - tb[keep[-1]]; far = np.linalg.norm(p.kit[lane[i]] - p.kit[lane[keep[-1]]]); need = p.gapmin + far * (.30 - .14 * p.skill)
                if d >= need: keep.append(i)
                elif vel[i] > vel[keep[-1]] + .3: keep[-1] = i
            ti, tb, lane, vel = ti[keep], tb[keep], lane[keep], vel[keep]
        n = len(tb); q = 1 if h == 0 else -1
        s.att[h].to(t0, t0 + .3, 0.); s.free[h].to(t0, t0 + .3, 0.)
        ready = lambda T, l: s.padat(h, l, T) + V(0, max(p.hover, .02) * p.A0 * .6, 0)
        if not n:   # nothing to play: hang around near a pad, or rest
            if R.random() < .5: base.to(t0, t0 + .7, ready(t0, int(R.choice([0, 1] if h == 0 else [0, 2, 4])))); H.to(t0, t0 + .5, .02)
            else: s._rest(h, t0, t0 + .8)
            return
        g = np.diff(tb, prepend=tb[0] - 9.); gn = np.append(g[1:], 9.); gg = np.minimum(g, gn)
        fat = 1 - p.tire * (1 - np.exp(-(tb - t0) / 45))
        A = p.A0 * ((1 - p.dyn * .6) + p.dyn * .75 * np.clip(vel, 0, 1) ** 1.3) * np.exp(R.normal(0, .06 + .12 * (1 - p.skill), n)) * fat * np.where(lane == 3, 1.15, 1.)
        lim = .0507 * p.amax * g * g; A = np.maximum((A ** -3. + lim ** -3.) ** (-1 / 3), .010)
        brake = p.brake * (np.minimum(gg, 1.2) / 1.2) ** .85 * np.exp(R.normal(0, .18, n)); D = np.minimum(np.maximum(p.down * A ** .4 * (np.minimum(gg, 1.2) / .6) ** .35, .045), .52 * g); brake = np.clip(brake, .076 * D, .32 * D)
        T = tb + brake; prevT, prevP = None, None
        for i in range(1, n): T[i] = max(T[i], T[i - 1] + .04)
        D = np.minimum(D, np.diff(T, prepend=-1e9) * .62); aa = a_for_brake(brake / D)
        for i in range(n):
            Ti, Di, Ai = T[i], D[i], A[i]; H.k = 1 - min(p.wrist, (.80 - p.dig) * p.hand / Ai); P = s.padat(h, lane[i], Ti) + R.normal(0, p.scatter, 3) * V(1, .8, .8)
            if R.random() < p.short: P[1] += R.uniform(.03, .12)     # stops short: the right movement, too high
            Td = Ti - Di; first = prevT is None; tp = prevT if not first else t0; gap = Ti - tp; U = min(p.prep * R.uniform(.8, 1.25), gap * .45); long = gap > Di + U + .30; bk = Ti - .35 * Di
            if first:
                pre = max(t0, Td - U - R.uniform(.2, 1.2)) if gap > 1. else t0
                if gap < Di + .05: Di = D[i] = max(gap * .8, .04); Td = Ti - Di; brake[i] = min(brake[i], .32 * Di); aa[i] = a_for_brake(brake[i] / Di)
                base.to(pre, min(max(pre + .25, Td - .05), bk), P); H.to(pre, max(pre + .02, Td - U), p.hover * Ai * .5)
                H.to(max(pre + .02, Td - U), max(Td, pre + .03), Ai, 1.4, 1.7)
            elif long:
                r = R.uniform(.09, .2); dw = p.dwell * R.uniform(.5, 1.4) if p.dwell else 0.; lo = prevT + dw; hv = p.hover * Ai * R.uniform(.6, 1.3)
                if p.bounce > .15 and gap > .7 and lo + 2.4 * r < Td - U: H.to(lo, lo + r, max(p.bounce * Ai * .6, .01), 1., 2.); H.to(lo + r, lo + 2.4 * r, hv * .5, 1.5, 2.)
                else: H.to(lo, min(lo + 1.6 * r, Td - U), hv, 1.2, 2.)
                tu = Td - U
                if gap > 2.6 and R.random() < .4:       # a long pause: rest the hand, or do something with it
                    s._rest(h, prevT + R.uniform(.25, .6), prevT + 1.1); base.to(max(tu - R.uniform(.25, .6), prevT + 1.2), min(tu + U * .6, bk), P); s.att[h].to(tu - .2, tu, 0.)
                else:
                    early = R.random() < .5; b0 = prevT + max(.03, dw) if early else max(prevT + .05, tu - R.uniform(0, .25)); base.to(b0, min(b0 + R.uniform(.22, .45), bk) if early else min(Td + .3 * Di, bk), P, 1.6, 2.)
                    if gap > 1.3 and R.random() < p.fake: # makes to hit, thinks better of it
                        x = R.uniform(prevT + .5, tu - .35) if tu - .35 > prevT + .5 else None
                        if x: H.to(x - .25, x, Ai * R.uniform(.35, .9), 1.5, 2.); H.to(x + .03, min(x + R.uniform(.3, .5), tu), hv, 1.3, 2.4)
                    if p.bob and gap > .8: bob.to(prevT + .25, prevT + .5, p.bob); bob.to(tu - .12, tu + .02, 0.)
                H.to(tu, Td, Ai, 1.4, 1.7)
            else:
                H.to(prevT + .002, Td, Ai, 1. + .5 * R.random(), 1.6); base.to(prevT + .012, max(bk, prevT + .03), P, 1.6, 2.)
            # knuckles stop at T. The wrist stops up to 9 ms later but starts to brake 5..19 ms later too (Dahl 2015, table 1); whoever only flicks stops the wrist first
            H.a.to(Td, Ti, 0., float(aa[i]), 2.); Tw = Ti + p.wlate * min(Di / .15, 1); Dw = Tw - Td; bw = float(np.clip(brake[i] + p.wlate - p.wlag * min(Di / .15, 1), .076 * Dw, .32 * Dw)); H.b.to(Td, Tw, 0., float(a_for_brake(bw / Dw)), 2.)
            if p.hook: base.to(Ti - .012, Ti + .09, P + V(q * p.hook, 0, p.hook * .5), 1.2, 2.)
            pk = float(Ai / Di * _peak(aa[i]))
            s.hits.append(dict(t=float(Ti), tb=float(Ti - brake[i]), ti=float(ti[i]), lane=int(lane[i]), limb='LR'[h], vel=float(np.clip(vel[i], 0, 1)), h=float(Ai), v=pk, gap=float(min(g[i], 9)), care=bool(Ai > (.012 if p.mind == 'tip' else .03) and vel[i] > .12)))
            s.rec[h].append((Ti, pk)); prevT, prevP = Ti, P
        H.to(prevT + p.dwell + .01, prevT + p.dwell + .3, max(p.hover, .05) * p.A0 * .4)
        if t1 - prevT > 1.2: s._rest(h, prevT + R.uniform(.5, 1.1), prevT + R.uniform(1.2, 1.9))

    def _rest(s, h, t0, t1):
        p = s.p; n = 'LR'[h]; s.h[h].to(t0, t1, 0., 1.5, 2.); s.flex[h].to(t0, t1, -.15); s.bobt[h].to(t0, t0 + .1, 0.)
        a = s.anchor['thigh' + n] + s.R.normal(0, .025, 3); s.base[h].to(t0, t1, a, 1.8, 2.2); s.att[h].to(t0, t1, 0. if p.pose == 'sit' else .8)

    def _foot(s, f, t0, t1, ti, tb, vel, kind, lane):
        """Foot f plays at tb. lane 5 = kick, -1 = only tapping along (never a hit)."""
        p = s.p; R = s.R; ball, heel = s.ball[f], s.heel[f]; Lh = p.foot * .65; other = lane < 0; amp = p.lift * (.75 if other else 1.)
        n = len(tb); up0 = p.heelup if kind == 'leg' else 0.; heel.to(t0, t0 + .5, up0); ball.to(t0, t0 + .3, 0.); last = t0 + .02
        for i in range(n):
            if tb[i] - last < (p.kickgap if last > t0 + .1 else .12): continue
            gap = tb[i] - last; T = float(tb[i]); a = amp * (.55 + .6 * vel[i]) * float(np.exp(R.normal(0, .15))); a = min(a, .0507 * (30 + 50 * p.skill) * gap * gap); D = min(np.clip(R.uniform(.32, .5) * a ** .45, .05, .16), .45 * gap); U = min(R.uniform(.12, .28), gap - D - .012); b = R.uniform(0, .7); ap = R.uniform(1.2, 2.6)
            wait = R.random() < .3 and gap > D + U + .5; tu = T - D - U; tt = T - D
            if wait: tu -= R.uniform(.05, .3); tt = T - D   # lifts early and hangs there
            tu = max(tu, last + .008)
            if kind in ('leg', 'stomp'):
                ball.to(tu, max(tt - (.1 if wait else 0), tu + .01), a, 1.3, 2.); ball.to(tt, T, 0., ap, b)
                if kind == 'leg': heel.to(tu, tt, up0 * R.uniform(.7, 1.3) + a * 1.2, 1.3, 2.); heel.to(tt, T + .03, up0 * R.uniform(.6, 1.), 1.5, 1.5)
                else: heel.to(tu, tt, R.uniform(-.1, .25), 1.3, 2.); heel.to(tt, T, 0., ap, b)
                if kind == 'leg' and gap > .9 and R.random() < .3: heel.to(T + .12, T + .45, 0.); up0 = 0. if R.random() < .5 else up0
            elif kind == 'toe':
                th = np.arcsin(min(a / Lh, .6)); ball.to(tu, tt, a, 1.3, 2.); heel.to(tu, tt, -th, 1.3, 2.); ball.to(tt, T, 0., ap, b); heel.to(tt, T, 0., ap, b)
            else:
                th = np.arcsin(min(a * 1.35 / Lh, .75)); heel.to(tu, tt, th, 1.3, 2.); heel.to(tt, T, 0., ap, b)
            rec = dict(t=T, tb=T, ti=float(ti[i]), lane=lane, limb='kick' if f == 1 else 'kickL', vel=float(np.clip(vel[i], 0, 1)), h=float(a), v=float(a / D * (ap + 1)), gap=float(min(gap, 9)), care=bool(a > .008), how=kind)
            if other: s.taps.append(rec)
            else: s.hits.append(rec); s.krec.append((T, a / .05))
            last = T

    # ---- evaluation
    def eval(s, t, full=False):
        """Everything at times t (sorted or not). Returns joints (T,17,3) in metres in the player's frame, mirrored for left-handers; with full=True also the orientations a skinned character needs."""
        t = np.asarray(t, float); p = s.p; T = len(t); n = s.n(t); n2 = s.n2(t); ph, bpm, bw = s.beat(t); g = s.grv(t) * bw; half = np.where(bpm > 150, .5, 1.); osc = np.cos(2 * np.pi * (ph * half - .06)); osc2 = np.cos(2 * np.pi * (ph * half - .16)); Z = np.zeros(T)
        if s._r is None:
            s._r = [(np.array([r[0] for r in s.rec[h]]), np.array([min(r[1], 5) / 4 for r in s.rec[h]])) for h in (0, 1)] + [(np.array([r[0] for r in s.krec]), np.array([min(r[1], 2) for r in s.krec]))]; k = np.argsort(s._r[2][0], kind='stable'); s._r[2] = (s._r[2][0][k], s._r[2][1][k])
        hitp = [pulses(*s._r[h], t, .055) for h in (0, 1)]; kp = pulses(*s._r[2], t, .07); br = np.sin(s.breath[0] * t + s.breath[1]) * s.breath[2]
        base = [s.base[h](t) for h in (0, 1)]; b2 = [s.base[h](t - .12) for h in (0, 1)]; mx = (base[0][:, 0] + base[1][:, 0] + b2[0][:, 0] + b2[1][:, 0]) / 4; mz = (base[0][:, 2] + base[1][:, 2]) / 2 - .3; play = 1 - (s.free[0](t) + s.free[1](t)) / 2
        bow = s.bow(t); sway = p.sway; stand = p.pose == 'stand'
        P = np.stack([n[:, 0] * sway * (1.6 if stand else .5), np.full(T, s.py), n[:, 1] * sway * (1.2 if stand else .4)], 1)
        dip = p.body * g * (.5 - .5 * osc) + p.recoil * .006 * (hitp[0] + hitp[1]); P[:, 1] -= dip * (1.6 if stand else .25); rise = s.rise(t); P[:, 1] += rise; P[:, 0] += .02 * g * p.groove * np.cos(np.pi * ph * half) * (1.4 if stand else .8)
        pitch = p.lean + n[:, 2] * sway * 1.5 + bow[:, 0] * .55 + .05 * play * mz - .02 * p.recoil * kp; yaw = p.turn + n[:, 3] * sway * 2 + bow[:, 1] + s.turnt(t) + .55 * play * mx / .45; roll = n[:, 4] * sway * 1.5 + bow[:, 2] - .12 * play * mx / .45 * (1 if stand else .7) + .012 * p.recoil * (hitp[1] - hitp[0])
        cp = pitch + p.hunch + bow[:, 0] * .45 + n[:, 5] * sway + .035 * g * p.groove * osc - .4 * br * 3 + .02 * p.recoil * (hitp[0] + hitp[1])
        Rp = euler(pitch, yaw * .35, roll * .4); Rc = euler(cp, yaw, roll); top = P + Rp[:, :, 1] * (.45 * p.torso) + Rc[:, :, 1] * (.55 * p.torso) + Rc[:, :, 1] * br[:, None]
        hd = s.head(t); nod = p.nod * g; hp = .45 * p.hunch * .5 + hd[:, 0] + (.22 if p.look == 'down' else .02) * g + nod * .5 * (.6 + .4 * n[:, 6]) * osc2 + n[:, 7] * .035 + .03 * p.recoil * (hitp[0] + hitp[1]); hy = .4 * yaw + p.lookyaw + hd[:, 1] + n[:, 8] * .09 + .25 * play * mx; hr = hd[:, 2] + n[:, 9] * .04 + .3 * roll
        Rh = euler(hp, hy, hr); neck = top + Rc[:, :, 1] * p.neck; nose = neck + Rh[:, :, 1] * p.noseup + Rh[:, :, 2] * p.nosefwd
        J = np.empty((T, JN, 3)); J[:, 0] = nose; dtop = top - s.top0; ext = {}
        for h in (0, 1):
            q = 1 if h == 0 else -1; K = base[h].copy(); hh, hw = s.h[h](t); hh = hh + s.bobt[h](t) * (.5 - .5 * np.cos(2 * np.pi * ph * half * 2)); K += dtop * s.att[h](t)[:, None]
            K[:, 1] += hh; K[:, 0] += q * p.arc[0] * hh; K[:, 2] -= p.arc[1] * hh * (1 - s.free[h](t)); o = 10 + 3 * h; K += n[:, o:o + 3] * .006 + n2[:, 3 * h:3 * h + 3] * p.tremor
            fl = s.flex[h](t) + n[:, 16 + h] * .05
            for (a0, a1, amp, fr, phs, flx, shp) in s.osc[h]:
                w = np.clip((t - a0) / .15, 0, 1) * np.clip((a1 - t) / .15, 0, 1)
                if w.any():
                    x = np.sin(2 * np.pi * fr * (t - a0) + phs); x = x if shp == 0 else (np.abs(np.sin(np.pi * fr * (t - a0) + phs)) ** shp); K += (w * x)[:, None] * amp; fl = fl + w * x * flx
            S0 = top + Rc[:, :, 0] * (q * p.sw / 2); up = np.clip((K[:, 1] - S0[:, 1] + .08) / .5, 0, 1.2); S = S0 + Rc[:, :, 1] * (up * .055 + n[:, 18 + h] * .004)[:, None] - Rc[:, :, 0] * (q * up * .02)[:, None]
            K = K + Rc[:, :, 2] * (.18 * np.exp(-((K - S) ** 2).sum(1) / .04))[:, None]   # nobody's hand passes through the own shoulder: it goes round in front
            # the elbow hangs down, out and back; the higher the hand, the more it points sideways and forward (along the pole and opposite to it the elbow would flip: both directions are kept where no hand goes)
            pole = Rc[:, :, 0] * (q * (p.wing + .6 * up))[:, None] + Rc[:, :, 2] * (1.15 * up - .3 - .5 * p.elbowback)[:, None] + np.stack([Z, .9 * up - 1, Z], 1); side = V(-q * .012 * p.H / 1.7, 0, 0)
            E = S + np.array([q * .08, -.8, .15]) * p.upper; hx = np.array([1., 0, 0])
            fr = s.free[h](t)[:, None]; sp = np.clip(p.dig + (hh - hw) / p.hand + n[:, 16 + h] * .04, -.92, .95); cp_ = np.sqrt(1 - sp * sp)
            for _ in range(2):
                f = norm(K - E); ax = norm(np.cross(np.array([0, 1., 0]), f) + hx * .6); hv = rot(f, ax, -fl)
                az = f * np.array([1., 0, 1.]) + np.array([-q * p.toe_in, 0, .25]); az = az / np.maximum(np.linalg.norm(az, axis=1, keepdims=True), .05); hv = norm(hv * fr + (az * cp_[:, None] + sp[:, None] * np.array([0, 1., 0])) * (1 - fr)); W = K - hv * p.hand - side; E, W, hx = two_bone(S, W, p.upper, p.fore, pole)
            J[:, 1 + h] = S; J[:, 3 + h] = E; J[:, 5 + h] = W; J[:, 7 + h] = W + hv * p.hand + side
            if full: ext['hand' + 'LR'[h]] = hv; ext['pole' + 'LR'[h]] = pole; ext['roll' + 'LR'[h]] = np.full(T, p.roll) * (1 - s.free[h](t) * .4); ext['free' + 'LR'[h]] = fr[:, 0]
        for f in (0, 1):
            q = 1 if f == 0 else -1; bl = s.ball[f](t); al = s.heel[f](t); az = p.fturn[f]; fw = V(np.sin(az), 0, np.cos(az)); st = s.step[f](t)
            hp_ = P + Rp[:, :, 0] * (q * p.hip); Lf = p.foot; b0 = s.fp[f] + fw * (.42 * Lf) + st; B = b0 + np.array([0, .012, 0]) + np.stack([Z, bl, Z], 1); ca, sa = np.cos(al), np.sin(al)
            A = B + fw * (-.42 * Lf * ca + p.ankle * sa)[:, None]; A[:, 1] += .42 * Lf * sa + p.ankle * ca - .012
            ta = np.minimum(al, 0); toe = B + fw * (.30 * Lf * np.cos(ta))[:, None]; toe[:, 1] -= .30 * Lf * np.sin(ta)
            pole = V(q * (.25 if not stand else .15), .55 if not stand else 0, 1.) + np.stack([n[:, 20 + f] * .05, Z, Z], 1); kn, A2, _ = two_bone(hp_, A, p.thigh, p.shank, pole); d = A2 - A
            J[:, 9 + f] = hp_; J[:, 11 + f] = kn; J[:, 13 + f] = A2; J[:, 15 + f] = toe + d
            if full: ext['foot' + 'LR'[f]] = np.stack([al, np.full(T, az)], 1)
        r = s.root(t); J += r[:, None, :]
        if full: ext.update(pelvis=P + r, top=top + r, neck=neck + r, Rp=Rp, Rc=Rc, Rh=Rh)
        if p.lefty: J = mirror(J)
        return (J, ext) if full else J


_SW = [0, 2, 1, 4, 3, 6, 5, 8, 7, 10, 9, 12, 11, 14, 13, 16, 15]


def mirror(J):
    J = J[..., _SW, :].copy(); J[..., 0] *= -1; return J


_pa = np.linspace(1, 12, 200); _pu = _pa / (_pa + 2); _pv = _pu ** _pa * (1 - _pu) ** 2 * (_pa + 1) * (_pa + 2) * (_pa + 3) / 2


def _peak(a): return np.interp(a, _pa, _pv)
