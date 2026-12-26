"""Procedural beats in the styles the player listens to. Every call draws a new song fragment: hits [(t, class name, vel)], bass notes, and the grid."""
import numpy as np
BPM = dict(boombap=(80, 100), lofi=(68, 90), trap=(125, 162), drill=(136, 148), house=(118, 130), techno=(126, 146), dnb=(164, 178), dubstep=(136, 146), dembow=(86, 108), phonk=(120, 166), rock=(85, 175), punk=(155, 200), funk=(92, 120), halftime=(62, 84), afro=(96, 116), hard=(145, 160), west=(88, 104), sparse=(70, 150), jersey=(130, 145), metal=(110, 220))
WEIGHT = dict(boombap=3, lofi=1.5, trap=5, drill=2, house=2.5, techno=1.2, dnb=1.4, dubstep=1.4, dembow=1.2, phonk=1.8, rock=2.5, punk=.6, funk=1.2, halftime=1.4, afro=1, hard=.8, west=1.4, sparse=1.5, jersey=.6, metal=3.5)
LIVE = ('rock', 'punk', 'funk', 'metal')   # played on a real kit, with a bass player
def pick(r, s, p): return [x for x, q in zip(s, p) if r.random() < q]
def bar_kick(r, st):
    if st in ('house', 'techno', 'hard'): k = [0, 4, 8, 12]; return k + (pick(r, [14, 7, 10], [.15, .08, .08]))
    if st == 'dembow': return [0, 4, 8, 12] if r.random() < .6 else [0, 8] + pick(r, [6, 14], [.4, .3])
    if st == 'dnb': return [0, 10] + pick(r, [2, 6, 11, 14], [.2, .15, .15, .1])
    if st in ('rock', 'punk'): return [0, 8] + pick(r, [2, 6, 10, 14, 7, 15], [.2, .3, .5, .3, .12, .08])
    if st == 'dubstep': return [0] + pick(r, [3, 6, 10, 11, 14], [.25, .4, .4, .15, .3])
    if st == 'jersey': return [0, 4, 8, 11, 14]
    if st == 'metal':   # double kicks, gallops, eighths, or two and three
        k = r.random(); return list(range(16)) if k < .3 else [s for s in range(16) if s % 4 != 1] if k < .45 else list(range(0, 16, 2)) if k < .65 else sorted(set([0, 8] + pick(r, range(16), [.3] * 16)))
    if st == 'afro': return [0] + pick(r, [3, 6, 8, 11, 14], [.5, .3, .6, .3, .3])
    if st == 'sparse': return [0] + pick(r, [6, 8, 10], [.3, .4, .3])
    return ([0] if r.random() < .93 else []) + pick(r, [2, 3, 5, 6, 7, 8, 9, 10, 11, 13, 14, 15], [.12, .22, .08, .3, .3, .25, .1, .4, .22, .1, .2, .1])
def bar_snare(r, st):
    if st in ('trap', 'phonk', 'dubstep', 'sparse') or (st == 'halftime' and r.random() < .7): return [8]
    if st == 'drill': return [6, 14] if r.random() < .5 else [8] if r.random() < .5 else [6, 12]
    if st == 'dembow': return [3, 6, 11, 14]
    if st == 'jersey': return [6, 14]
    if st == 'afro': return [6, 12] if r.random() < .5 else [4, 12]
    if st == 'metal' and r.random() < .45: return [8] if r.random() < .6 else [2, 6, 10, 14]
    return [4, 12]
def fragment(r, seconds, style=None):
    st = style or r.choice(list(WEIGHT), p=np.array(list(WEIGHT.values())) / sum(WEIGHT.values())); bpm = r.uniform(*BPM[st]); s16 = 15 / bpm; t0 = r.uniform(0, 1.2); bars = int(np.ceil((seconds - t0) / (16 * s16))); sw = r.uniform(.08, .34) if st in ('boombap', 'lofi', 'west', 'halftime') and r.random() < .7 else r.uniform(0, .12) if r.random() < .2 else 0
    hum = r.choice([0, 0, .003, .008]); lag = dict(snare=r.normal(0, .004) if hum else 0, hat=r.normal(0, .004) if hum else 0); H = []; B = []; R = []
    at = lambda b, s: t0 + (b * 16 + s + (sw if int(s) % 2 == 1 else 0)) * s16
    def hit(b, s, c, v):
        t = at(b, s) + (r.normal(0, hum) if hum else 0) + lag.get(c, 0)
        if 0 <= t < seconds - .02: H.append((t, c, float(np.clip(v * r.uniform(.92, 1.05), .08, 1))))
    # the pattern of this song: an A bar and a B bar
    K = [bar_kick(r, st), bar_kick(r, st)] if r.random() < .6 else [bar_kick(r, st)] * 2; sn = bar_snare(r, st); SN = [sn, sorted(set(sn + pick(r, [7, 10, 15], [.12, .1, .15])))]
    back = r.choice(['snare', 'clap', 'both', 'perc'], p=[.42, .27, .27, .04]) if st not in LIVE else 'snare'; ghosts = st in ('funk', 'boombap', 'dnb', 'lofi') and r.random() < .6
    every = r.choice([1, 2, 4], p={'trap': [.35, .6, .05], 'drill': [.2, .7, .1], 'house': [.35, .3, .35], 'techno': [.5, .3, .2], 'dnb': [.3, .65, .05], 'rock': [.05, .7, .25], 'punk': [0, .4, .6], 'metal': [.02, .43, .55], 'sparse': [.05, .45, .5]}.get(st, [.25, .65, .1])); hv = r.uniform(.35, .8, 16); hv[::4] = r.uniform(.6, 1); acc = r.uniform(0, .5)
    hatc = 'ride' if st in LIVE and r.random() < .22 else 'hat'; hatc = 'crash' if st in LIVE and r.random() < (.4 if st == 'metal' else .15) else hatc; loose = hatc == 'hat' and st in LIVE and r.random() < .2; holes = r.random(16) < (.18 if st in ('trap', 'drill', 'phonk', 'lofi') else .03); every = 4 if hatc == 'crash' and every < 4 else every; oh = [2, 6, 10, 14] if st in ('house', 'techno', 'hard') and r.random() < .75 else pick(r, [2, 6, 10, 14, 15], [.1, .12, .15, .2, .06]); per = pick(r, range(16), [.12] * 16) if r.random() < .35 else []; pc = r.choice(['perc', 'perc', 'tom', 'hat'])
    # layers come and go in blocks
    blk = int(r.choice([2, 4, 8])); on = lambda p: [r.random() < p for _ in range(bars // blk + 2)]; Lk, Ls, Lh, Lp = on(.86), on(.88), on(.8), on(.6); crashy = r.random() < (.85 if st in ('rock', 'punk', 'metal') else .5); stabs = r.uniform(0, .25) if r.random() < .3 else 0; empty = on(.06); off = int(r.integers(0, blk)) if r.random() < .3 else 0
    rolls = st in ('trap', 'drill', 'phonk', 'jersey') or r.random() < .1; fillp = r.uniform(.1, .7); tomfills = st in LIVE or r.random() < .25
    for b in range(bars):
        q = (b + off) // blk; last = (b + off) % blk == blk - 1; ab = b % 2
        if (b + off) % blk == 0 and crashy and r.random() < .7 and not empty[q]: hit(b, 0, 'crash', r.uniform(.6, 1))
        if empty[q]: continue
        fill = last and r.random() < fillp; cut = int(r.choice([8, 12, 12, 14])) if fill else 16
        if Lk[q]:
            for s in K[ab]:
                if s < cut and r.random() > .03: hit(b, s, 'kick', r.uniform(.75, 1) if s % 4 == 0 else r.uniform(.5, .95))
        if stabs and r.random() < stabs: s = int(r.choice([4, 6, 8, 10, 12, 14])); hit(b, s, 'crash', r.uniform(.6, 1)); hit(b, s, 'kick', r.uniform(.8, 1))   # a crash in the middle of the bar
        if Ls[q]:
            for s in SN[ab]:
                if s < cut:
                    v = r.uniform(.8, 1) if s in sn else r.uniform(.3, .7)
                    if back in ('snare', 'both'): hit(b, s, 'snare', v)
                    if back in ('clap', 'both'): hit(b, s, 'clap', v * r.uniform(.7, 1))
                    if back == 'perc': hit(b, s, 'perc', v)
            if ghosts:
                for s in (3, 5, 7, 9, 11, 13, 15):
                    if r.random() < .18 and s < cut: hit(b, s, 'snare', r.uniform(.12, .32))
        if Lh[q]:
            s = 0.
            while s < cut:
                i = int(s); step = every
                if rolls and i % 2 == 0 and r.random() < .1:   # hat roll over one or two eighths
                    n = int(r.choice([3, 4, 6, 8, 12])); L = int(r.choice([2, 2, 4])); a, z = r.uniform(.3, .9, 2)
                    if L * s16 / n > .024:
                        for k in range(n): hit(b, s + L * k / n, 'hat', a + (z - a) * k / n)
                        s += L; continue
                if i in oh and Lp[q]: hit(b, s, 'ohat', r.uniform(.5, .9))
                elif i % step == 0 and not holes[i]: hit(b, s, 'ohat' if loose else hatc, max(.55, hv[i]) if hatc == 'crash' else hv[i] * (1 - acc * (i % 4 != 0)))
                s += 1
        if Lp[q]:
            for s in per:
                if s < cut: hit(b, s, pc, r.uniform(.35, .85))
        if fill:
            n = 16 - cut; k = r.random()
            if tomfills and k < .7:
                sub = r.choice([1, 1, .5]) if bpm < 130 else 1; seq = np.arange(cut, 16, sub); names = ['snare', 'tom', 'tom', 'floor']
                for j, s in enumerate(seq):
                    if r.random() < .88: hit(b, s, names[min(3, int(j / len(seq) * 4))], r.uniform(.55, 1))
            elif k < .85:
                sub = r.choice([1, .5, 2 / 3]); seq = np.arange(cut, 16, sub)
                for j, s in enumerate(seq): hit(b, s, 'snare' if back != 'clap' else 'clap', .3 + .7 * (j + 1) / len(seq))
            else:
                for s in range(cut, 16, 2): hit(b, s, r.choice(['kick', 'snare', 'tom', 'perc']), r.uniform(.5, 1))
    # a snare build now and then
    if r.random() < .08 and bars > 3:
        b = int(r.integers(1, bars - 1)); H = [h for h in H if not at(b, 0) - .01 < h[0] < at(b + 1, 0) - .01]
        for s in np.concatenate([np.arange(0, 8, 2), np.arange(8, 12, 1), np.arange(12, 16, .5)]): hit(b, s, 'snare', .3 + .6 * s / 16)
    # bass: long 808s with the kick, or a line of its own
    root = int(r.integers(24, 40)); sc = np.array([0, 3, 5, 7, 8, 10] if r.random() < .75 else [0, 2, 4, 5, 7, 9]); deg = [0] + list(r.choice(sc, 3)); mode = r.choice(['808', 'line', 'pump', 'none'], p=[.45, .27, .13, .15] if st not in LIVE else [.02, .83, .05, .1]); line = sorted(set([0] + pick(r, range(16), [.35 if s % 2 == 0 else .12 for s in range(16)])))
    for b in range(bars):
        d = root + int(deg[b % 4 if r.random() < .95 else 0]); q = (b + off) // blk
        if mode == 'none' or r.random() < .03: continue
        ss = [s for s in K[b % 2] if r.random() < .8] if mode == '808' else line if mode == 'line' else [2, 6, 10, 14]
        for i, s in enumerate(ss): nx = ss[i + 1] if i + 1 < len(ss) else 16; B.append((at(b, s), min(nx - s, r.choice([1, 2, 3, 6, 16])) * s16 * .97, d + (0 if r.random() < .8 else int(r.choice([-2, 3, 5, 7, 12]))), r.uniform(.7, 1)))
    H.sort(key=lambda h: h[0]); return dict(style=st, bpm=bpm, hits=H, bass=[b for b in B if 0 <= b[0] < seconds - .05], bass_mode=mode, at=at, bars=bars, s16=s16, root=root, scale=sc, deg=deg)
