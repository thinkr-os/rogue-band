import { settings } from './core/settings.js';
/** Game events → sound. One place, so the mix can be tuned as a whole. */
const last = { miss: 0 };
export function routeSfx(audio, type, e, { player, count, ai, state }) {
  const pan = count > 1 ? (player ? .45 : -.45) : 0, g = ai ? .35 : 1, now = performance.now();
  const sfx = (name, gain = 1) => audio.sfx(name, { gain: gain * g, pan });
  switch (type) {
    case 'hit': if (!ai && count === 1) audio.setGuitarMuted(false); if (e.acc === 'perfect' && e.note?.phrase >= 0) sfx('perfect', .4); break;
    case 'miss': if (!ai && count === 1 && settings.v.missMute) audio.setGuitarMuted(true); break;
    case 'overstrum': if (!ai && settings.v.missSounds && now - last.miss > 60) { last.miss = now; sfx('miss', .8); } if (!ai && count === 1 && settings.v.missMute) audio.setGuitarMuted(true); break;
    case 'streak': if (!ai && e.n && e.n % 50 === 0) { sfx('streak', .7); audio.crowd({ cheer: .5 }); } break;
    case 'mult': if (e.mult > (e.from ?? 0)) sfx('multiplier', .5); break;
    case 'phrase': if (e.ok) sfx('phrase', .8); break;
    case 'starReady': sfx('starReady', .8); break;
    case 'starOn': sfx('starOn'); if (!ai) { audio.starFx(true); audio.crowd({ cheer: 1, clap: true }); } break;
    case 'starOff': sfx('starOff', .6); if (!ai) { audio.starFx(false); audio.crowd({ clap: false }); } break;
    case 'loot': sfx('loot', .9); break;
    case 'powerOn': sfx('power:' + (e.power?.id || e.power)); break;
    case 'powerOff': sfx('powerOff', .5); break;
    case 'sabotage': sfx('sabotage:' + (e.power?.id || e.power || e.id)); break;
    case 'guardNote': if (!ai) sfx('powerOff', .7); break;
    case 'guardUp': sfx('power:ironStreak', .55); break;
    case 'guardReady': sfx('powerOff', .5); break;
    case 'sabotageBlocked': sfx('shakeoff'); if (e.parry) { sfx('perfect', .9); if (e.by === 'guard') sfx('power:ironStreak', .7); } break;
    case 'rollTick': sfx('roll', .35); break;
    case 'fever': sfx('drop', .9); break;
    case 'rock': if (e.zone === 'red') audio.crowd({ boo: .6 }); break;
    case 'fc': sfx('youRock'); break;
  }
}
