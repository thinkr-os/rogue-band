"""Which hand plays which note. A small beam search over: how far and fast each hand has to travel, repeated strokes of one hand, who usually plays what, crossing arms."""
import numpy as np

# where the pads are, in shoulder widths (right-handed, x to the player's right, y down), from src/drums/lanes.js
PAD = np.array([[-.15, 1.15], [-.95, .75], [.25, .55], [1.15, .1], [1.1, 1.2]])
# style 0: right hand leads and crosses over to the hat; 1: open-handed, left hand on the hat; 2: strict alternation, whoever is free
PREF = np.array([[[.0, .35], [.9, .0], [.25, .0], [1.1, .0], [.9, .0]],
                 [[.35, .0], [.0, 1.0], [.1, .1], [1.3, .0], [1.2, .0]],
                 [[.1, .1], [.05, .3], [.1, .1], [.6, .0], [.5, .0]]])          # [style][lane][L,R]
SAME = (.22, .22, .34)


def stick(t, lane, vel, style, rng):
    """limb per note: 0 left hand, 1 right hand, 2 foot, 3 other foot (hat pedal), -1 dropped (a third hand would be needed)."""
    n = len(t); limb = np.full(n, 2, np.int8); limb[lane == 6] = 3; hand = np.flatnonzero(lane < 5)
    if not len(hand): return limb
    groups = []; k = 0
    while k < len(hand):
        g = [hand[k]]; k += 1
        while k < len(hand) and t[hand[k]] - t[g[0]] < .03: g.append(hand[k]); k += 1
        if len(g) > 2:
            keep = sorted(g, key=lambda i: -vel[i] - (lane[i] == 3) * .3)[:2]
            for i in g:
                if i not in keep: limb[i] = -1
            g = sorted(keep)
        groups.append(g)
    pref = PREF[style]; same = SAME[style]
    beam = [(0., (-9., 0), (-9., 1), ())]   # cost, left (time, lane), right, picks
    def step(h, tt, l, last):
        dt = max(tt - last[0], 1e-3); d = float(np.hypot(*(PAD[l] - PAD[last[1]])))
        return pref[l][h] + (same / dt) ** 2 * .35 + (d * .3 / dt) ** 2 * .25
    for g in groups:
        new = []
        for c, L, R, pk in beam:
            opts = ((0,), (1,)) if len(g) == 1 else ((0, 1), (1, 0))
            for o in opts:
                cc = c; LL, RR = L, R
                for i, h in zip(g, o):
                    l = int(lane[i])
                    if h == 0: cc += step(0, t[i], l, L); LL = (t[i], l)
                    else: cc += step(1, t[i], l, R); RR = (t[i], l)
                if len(g) == 2: cc += .8 * max(0., PAD[LL[1]][0] - PAD[RR[1]][0] - .85)   # arms may cross (hat over snare), not knot
                new.append((cc, LL, RR, pk + o))
        new.sort(key=lambda x: x[0]); seen = set(); beam = []
        for b in new:
            key = (b[1], b[2])
            if key not in seen: seen.add(key); beam.append(b)
            if len(beam) == 6: break
        if len(beam[0][3]) > 4000: pass
    for i, h in zip([i for g in groups for i in g], beam[0][3]): limb[i] = h
    return limb
