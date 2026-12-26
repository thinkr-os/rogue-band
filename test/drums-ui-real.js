// node tools/build.mjs --entry=test/drums-ui-real.js --out=test/out/drums-ui-real.html --dev      the drum screens on the real camera code, body tracker, sound engine and drum kit, see test/drums-ui-real.mjs
import './drums-ui-eyes.js';
import './drums-ui.js';
import { createAudio } from '../src/audio/index.js';
import { createKit } from '../src/drums/sound/index.js';
import { createDrums } from '../src/drums/index.js';
/** The practice pad and the soundcheck's click on the real sound engine. An analyser listens in front of the speakers. */
window.realSound = async () => { const a = createAudio(); await a.init(); const kit = createKit(a); await kit.ready; app.audio = a; mock.kit = kit; const ear = a.ctx.createAnalyser(); ear.fftSize = 8192; a.nodes.limiter.connect(ear); const x = new Float32Array(8192); window.loudness = (node) => { (node || ear).getFloatTimeDomainData(x); return Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length); }; return kit; };
/** No made-up part left except the song: the game's own createDrums (camera, tracker, strike model) with the real kit on the real sound engine. */
window.realDrums = async () => { const a = createAudio(); await a.init(); mock.stop(); const d = createDrums({ input: app.input, audio: a, settings }); await d.kit.ready; app.drums = d; return d; };
