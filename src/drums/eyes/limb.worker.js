import { Limb } from './tracker.js';
/** Second pair of eyes: runs close looks for eyes.worker.js, which talks to it over a MessagePort. Pictures come in as network input, numbers go out. */
let limb = null, port = null;
onmessage = async ({ data }) => { if (data.port) { port = data.port; port.onmessage = serve; } };
async function serve({ data }) { if (data.net) { limb = await Limb.create(data.net); port.postMessage({ ready: true }); return; } const r = limb.run(data.input); port.postMessage({ id: data.id, r, input: data.input }, [r.buffer, data.input.buffer]); }
