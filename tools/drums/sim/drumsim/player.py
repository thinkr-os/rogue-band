"""One air drummer: a body, a way of playing, a place where the imaginary drums hang. Everything is drawn once per clip; lengths in metres, times in seconds.
Player frame: origin on the floor under the pelvis, +y up, +z where the player looks, +x to the player's LEFT. Built right-handed; a left-hander is the mirror image, made at the very end."""
import numpy as np
from .stick import PAD


class Player:
    def __init__(self, rng, body=None, **force):
        s = self; R = rng; s.seed = int(R.integers(1 << 31))
        s.female = bool(R.random() < .42); s.H = float(np.clip(R.normal(*((1.645, .07) if s.female else (1.775, .075))), 1.47, 2.03))
        j = lambda sd=.035: float(np.exp(R.normal(0, sd)))
        H = s.H   # segment lengths after Drillis & Contini / Winter, as fractions of stature, each with its own few percent of variation
        s.sw = (.205 if s.female else .222) * H * j(.05)          # between the shoulder joints
        s.hip = .052 * H * j(.06); s.torso = .288 * H * j(); s.upper = .172 * H * j(); s.fore = .146 * H * j(); s.hand = .050 * H * j(.05)
        s.thigh = .243 * H * j(); s.shank = .244 * H * j(); s.ankle = .047 * H * j(.1); s.foot = .152 * H * j(.05); s.neck = .030 * H * j(.1); s.noseup = .060 * H * j(.07); s.nosefwd = .062 * H * j(.1)
        s.girth = float(np.clip(np.exp(R.normal(.02, .14)), .82, 1.45))
        if body:   # lengths measured on a rendered character
            for k, v in body.items(): setattr(s, k, v)
        s.lefty = bool(R.random() < .12)
        s.pose = 'sit' if R.random() < .66 else 'stand'
        s.held = str(R.choice(['none', 'sticks', 'pens'], p=[.42, .42, .16]))   # none = loose fists
        s.skill = float(R.beta(1.6, 1.6)); s.lazy = float(R.beta(1.3, 2.4)); s.groove = float(R.beta(1.4, 1.8))
        # sticking style, how the hand is turned. Dahl 2015: 7 of 10 play palms down, 2 as if holding a stick with a sharper snap, 1 only flicks the wrist at the end
        s.style = int(R.choice(3, p=[.5, .25, .25])); g = R.random(); s.grip = 'palm' if g < .66 else ('stick' if g < .92 else 'flick')
        s.roll = np.radians(R.uniform(5, 40) if s.grip == 'palm' else R.uniform(45, 88))
        # size of a loud stroke at the knuckles, before tempo limits it
        s.A0 = float(np.clip(np.exp(R.normal(np.log(.22), .42)), .055, .52) * (1 - .55 * s.lazy)); s.dyn = float(R.uniform(.25, 1.1))
        s.amax = 45 + 95 * s.skill * float(R.uniform(.7, 1.2))    # hardest hand acceleration, m/s^2: limits height at speed
        s.down = float(R.uniform(.29, .44)) * (1 + .25 * s.lazy)  # length of the downstroke = down * height^.4, longer when there is time
        # deceleration peaks this long before the lowest point (Dahl 2015: 31..85 ms for slow notes, 15..45 ms for notes twice as fast)
        b = {'palm': .066, 'stick': .040, 'flick': .046}[s.grip]; s.brake = float(np.clip(b * np.exp(R.normal(0, .33)) * (1 + .5 * s.lazy), .012, .12))
        s.wrist = float(np.clip(R.normal(.42, .16), .06, .8) if s.grip == 'palm' else R.uniform(.45, .85))   # share of a stroke made by the wrist joint, the arm does the rest
        s.wlate = {'palm': .005, 'stick': .006, 'flick': -.012}[s.grip] * float(R.uniform(.3, 1.7)); s.wlag = {'palm': .0175, 'stick': .0068, 'flick': .007}[s.grip] * float(R.uniform(.5, 1.5)); s.dig = -float(R.uniform(.02, .5)); s.toe_in = float(R.uniform(.0, .6))
        s.dwell = float(R.choice([0, 1])) * float(R.uniform(.02, .16)); s.bounce = float(R.uniform(0, .7)); s.hover = float(R.uniform(-.05, .55)); s.prep = float(R.uniform(.16, .36))
        s.arc = np.array([R.uniform(-.05, .30), R.uniform(-.1, .45)])   # raised hand goes outwards / back towards the shoulder
        s.hook = float(R.uniform(.02, .06)) if R.random() < .12 else 0.
        s.wing = float(R.uniform(.05, .8)); s.elbowback = float(R.uniform(-.1, .5))
        # timing: the brake (not the lowest point) is what players put on the beat (Dahl 2015, table 2)
        s.late = float(R.normal(-.018, .015)); s.jit = float(np.clip(.030 - .024 * s.skill + abs(R.normal(0, .004)), .004, .045)); s.drift_t = float(R.uniform(0, .012))
        s.gapmin = .15 - .075 * s.skill; s.scatter = float(np.exp(R.normal(np.log(.026), .5))) * (1.4 - .8 * s.skill); s.wander = float(np.exp(R.normal(np.log(.035), .6))); s.tire = float(R.beta(1, 3)) * .6
        s.fake = float(R.uniform(0, .12)); s.bob = float(R.uniform(0, .035)) if R.random() < .45 else 0.; s.short = float(R.uniform(0, .12))
        s._seat(R); s._kit(R); s._feet(R)
        s.nod = s.groove * float(R.uniform(0, .30)); s.sway = float(np.exp(R.normal(np.log(.010), .5))); s.body = s.groove * float(R.uniform(0, .03)); s.recoil = float(R.uniform(0, 1.)); s.tremor = float(np.exp(R.normal(np.log(.0012), .5)))
        # Who holds a stick, or thinks of one, means its tip: a flick of the wrist moves the tip by 20 cm and the knuckles by 3. Their kit is set up for the tips once the camera stands (tip.kit). Measured on the first real player: hands
        # that stop 10 to 15 cm short of the outer pads, strokes the older model mostly did not see.
        s.mind = 'tip' if R.random() < dict(none=.6, pens=.75, sticks=.92)[s.held] else 'fist'; u = R.random()
        if s.mind == 'tip' or u < .2: s.A0 = float(np.exp(R.uniform(np.log(.018), np.log(.13)))); s.wrist = float(R.uniform(.5, .92)); s.dyn = min(s.dyn, .7); s.short *= .5
        s.look = str(R.choice(['camera', 'down', 'screen'], p=[.5, .2, .3])); s.lookyaw = float(R.normal(0, .12) + (0 if s.look != 'screen' else R.uniform(-.7, .7)))
        for k, v in force.items(): setattr(s, k, v)
        if 'pose' in force: s._seat(R)
        if 'pose' in force or 'seat' in force: s._feet(R)

    def _seat(s, R):
        if s.pose == 'sit':
            s.seat = float(np.clip(R.normal(.47, .06), .36, .66)); s.lean = float(np.radians(np.clip(R.normal(7, 9), -18, 28))); s.hunch = float(np.radians(np.clip(R.normal(9, 7), -4, 28)))
        else: s.seat = None; s.lean = float(np.radians(R.normal(3, 4))); s.hunch = float(np.radians(np.clip(R.normal(7, 6), -4, 24)))
        s.turn = float(np.radians(R.normal(0, 6)))

    def _kit(s, R):
        """Hand (knuckle) targets per pad, relative to the point between the shoulders."""
        k = PAD.copy(); sx = R.uniform(.75, 1.3); sy = R.uniform(.45, 1.15); k[:, 0] *= sx; k[:, 1] = k[:, 1] * sy + R.normal((1 - sy) * .85, .14); k += R.normal(0, .12, k.shape)
        k[1, 0] = min(k[1, 0], k[0, 0] - .32); k[4, 0] = max(k[4, 0], k[0, 0] + .55); k[2, 0] = np.clip(k[2, 0], k[0, 0] - .1, k[4, 0] - .3); k[3, 1] = min(k[3, 1], k[4, 1] - .35); k[2, 1] = min(k[2, 1], k[0, 1] - .15)
        k[:, 1] = np.clip(k[:, 1], -.75, 1.45)
        z = np.array([.36, .36, .44, .38, .24]) * R.uniform(.75, 1.2) + R.normal(0, .035, 5)
        sw = s.sw * 1.0; s.kit = np.stack([-k[:, 0] * sw, -k[:, 1] * sw, np.clip(z * s.H / 1.72, .14, .56)], 1)
        s.inset = float(R.uniform(0, .13)) + (.05 if s.held == 'sticks' else 0)   # the tip of the stick lands on the pad, the hand stays closer to its own shoulder

    def _feet(s, R):
        s.kick = str(R.choice(['leg', 'toe', 'heel', 'stomp'], p=[.36, .22, .27, .15] if s.pose == 'sit' else [.2, .2, .33, .27])); s.tap = str(R.choice(['none', 'heel', 'toe', 'pedal'], p=[.38, .27, .15, .20]))
        s.lift = float(np.clip(np.exp(R.normal(np.log(.045), .45)), .012, .14)) * (1 - .4 * s.lazy); s.heelup = float(np.radians(R.uniform(8, 34))); s.kickgap = .30 - .15 * s.skill
        s.fturn = [float(np.radians(R.normal(13, 9))), float(np.radians(R.normal(-13, 9)))]
        if s.pose == 'sit':
            hy = s.seat + .085; s.knee = [float(np.radians(np.clip(R.normal(17, 11), -5, 46))) * q for q in (1, -1)]   # how far the thighs open
            s.reach = [float(np.clip(R.normal(.05, .10), -.18, .30)) for _ in 'LR']                                   # foot in front of / behind the knee
        else: s.stance = float(np.clip(R.normal(.15, .05), .06, .32)); s.fwd = [float(R.normal(0, .06)), float(R.normal(.06, .07))]

    def pad(s, h, lane):
        """Knuckle target of hand h (0 L, 1 R) on a pad, relative to the point between the shoulders."""
        if getattr(s, 'each', None) is not None: return s.each[h, lane].copy()
        p = s.kit[lane].copy(); own = s.sw * .5 * (1 if h == 0 else -1); d = own - p[0]; p[0] += np.sign(d) * min(abs(d), s.inset * (1.25 if (h, lane) == (1, 1) else 1.)); return p
