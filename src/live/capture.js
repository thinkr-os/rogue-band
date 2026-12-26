import { LiveError } from './help.js';
/**
 * Opens a sound source. Returns only an audio stream: the picture track is read for what was picked, then stopped so nothing is ever encoded.
 * @returns {Promise<{stream:MediaStream, kind:'tab'|'window'|'system'|'device'|'stream', muted:boolean, label:string, stop:()=>void}>}
 *   muted = the original no longer plays through the speakers.
 */
const RAW = { echoCancellation: false, noiseSuppression: false, autoGainControl: false, voiceIsolation: false, channelCount: { ideal: 2 }, sampleRate: { ideal: 48000 } };
const wrap = (stream, info) => ({ ...info, stream, stop() { for (const t of stream.getTracks()) t.stop(); } });

/** mode 'tab' puts the tab list first, 'system' the screen list. Either way the player may pick anything, and `kind` says what it was. */
export async function captureDisplay(mode = 'tab') {
  const md = navigator.mediaDevices; if (!md?.getDisplayMedia) throw new LiveError('unsupported');
  // keep the game in front instead of jumping to the shared tab
  let controller; try { controller = new CaptureController(); controller.setFocusBehavior('no-focus-change'); } catch { controller = undefined; }
  const video = { width: { max: 320 }, height: { max: 180 }, frameRate: { max: 1 }, displaySurface: mode === 'system' ? 'monitor' : 'browser' }; let s;
  try {
    s = await md.getDisplayMedia({ ...(controller && { controller }), video, audio: { ...RAW, suppressLocalAudioPlayback: true, restrictOwnAudio: true }, systemAudio: 'include', windowAudio: 'window', selfBrowserSurface: 'exclude', surfaceSwitching: 'include', monitorTypeSurfaces: 'include', preferCurrentTab: false });
  } catch (e) { throw new LiveError(e.name === 'NotAllowedError' ? 'denied' : e.name === 'InvalidStateError' ? 'gesture' : e.name === 'NotSupportedError' || e.name === 'TypeError' ? 'unsupported' : 'failed', e); }
  const v = s.getVideoTracks()[0], surface = v?.getSettings().displaySurface, a = s.getAudioTracks()[0]; for (const t of s.getVideoTracks()) t.stop();
  if (!a) throw new LiveError('no-audio');
  try { a.contentHint = 'music'; } catch { }
  const set = a.getSettings(), kind = surface === 'browser' ? 'tab' : surface === 'window' ? 'window' : 'system';
  return wrap(new MediaStream([a]), { kind, label: kind === 'tab' ? 'Browser tab' : kind === 'window' ? 'App window' : 'System sound', muted: kind === 'tab' && set.suppressLocalAudioPlayback !== false });
}

/** Line-in, Stereo Mix, virtual cables. Names are only filled in after the player has allowed access once. */
export async function listInputs({ ask = false } = {}) {
  const md = navigator.mediaDevices; if (!md?.enumerateDevices) return []; let l = (await md.enumerateDevices()).filter(d => d.kind === 'audioinput');
  if (ask && l.length && l.every(d => !d.label)) { try { const s = await md.getUserMedia({ audio: true }); l = (await md.enumerateDevices()).filter(d => d.kind === 'audioinput'); s.getTracks().forEach(t => t.stop()); } catch (e) { throw new LiveError(e.name === 'NotAllowedError' ? 'device-denied' : 'no-device', e); } }
  const seen = new Set(); return l.filter(d => d.deviceId !== 'communications' && !(d.deviceId === 'default' && l.length > 1)).filter(d => !seen.has(d.deviceId) && seen.add(d.deviceId)).map(d => ({ deviceId: d.deviceId, label: d.label || 'Recording device', loopback: LOOPBACK.test(d.label) })).sort((a, b) => b.loopback - a.loopback);
}
const LOOPBACK = /stereo\s?mix|what u hear|wave out|loopback|cable output|voicemeeter|vb-audio|blackhole|monitor of|virtual|line\s?in/i;

export async function captureDevice(deviceId) {
  const md = navigator.mediaDevices; if (!md?.getUserMedia) throw new LiveError('unsupported'); let s;
  if (!deviceId) { const l = await listInputs({ ask: true }); if (!l.length) throw new LiveError('no-device'); deviceId = (l.find(d => d.loopback) || l[0]).deviceId; }
  try { s = await md.getUserMedia({ audio: { ...RAW, deviceId: { exact: deviceId } } }); }
  catch (e) { throw new LiveError(e.name === 'NotAllowedError' ? 'device-denied' : e.name === 'NotFoundError' || e.name === 'OverconstrainedError' ? 'no-device' : 'device-busy', e); }
  const t = s.getAudioTracks()[0]; return wrap(s, { kind: 'device', label: t?.label || 'Recording device', muted: false });
}

/** Any ready-made MediaStream: tests, or a future source. */
export function captureStream(stream) { if (!stream.getAudioTracks().length) throw new LiveError('no-audio'); return { stream: new MediaStream(stream.getAudioTracks()), kind: 'stream', label: 'Stream', muted: true, stop() { } }; }
