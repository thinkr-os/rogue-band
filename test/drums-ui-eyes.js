// Hands the drum test page the real eyes (src/drums/eyes) instead of the made-up ones. Only ever with a fake camera: tools below pass --use-fake-device-for-media-stream.
import { createEyes } from '../src/drums/eyes/index.js';
globalThis.realEyes = (settings) => createEyes({ settings });
