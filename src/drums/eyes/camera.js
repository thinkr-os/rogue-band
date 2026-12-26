import { Emitter } from '../../core/events.js';
import { rank, plain } from './watch.js';
/**
 * One camera, kept alive. Finds the remembered one by name, opens it at the best speed it offers without giving up size, notices when it goes away or falls asleep and brings it back by itself.
 * events: 'state' (id of watch.js STATES) · 'track' (MediaStreamTrack) · 'gone' (no track any more)
 */
const md = () => globalThis.navigator?.mediaDevices, RETRY = { busy: 3000, lost: 1500, failed: 5000, asleep: 5000, nocamera: 4000 };
export class Camera extends Emitter {
  constructor({ remember = () => {}, wanted = () => '' } = {}) { super(); this.remember = remember; this.wanted = wanted; this.active = false; this.turn = 0; this.cams = []; this.trying = ''; this.stream = this.track = null; this.id = 'off'; this.lostLabel = ''; this.retry = 0; this.tries = 0; this.change = () => { clearTimeout(this.soon); this.soon = setTimeout(() => this.devices(), 350); }; }
  /** → [{deviceId, label, remembered}], the one we would open first. Names stay empty until the player has allowed the camera once. */
  async list() { const all = (await md()?.enumerateDevices?.() || []).filter(d => d.kind === 'videoinput'), w = this.wanted(); return this.cams = rank(all, w).map(d => ({ deviceId: d.deviceId, label: d.label, remembered: !!w && plain(d.label) === plain(w) })); }
  /** Another camera the player could take instead of the one that gives no picture: {deviceId, label} or null. */
  other() { const mine = plain(this.track?.label || this.trying || this.lostLabel || this.label); return this.cams.find(c => c.label && plain(c.label) !== mine) || null; }
  async permission() { try { return (await navigator.permissions.query({ name: 'camera' })).state; } catch { return 'prompt'; } }
  say(id) { this.id = id; this.emit('state', id); }
  /** Opens a camera and keeps it open until close(). deviceId: the player's own choice, remembered by name. Resolves true once pictures can come. */
  async open({ deviceId = '' } = {}) {
    if (!md()?.getUserMedia) { this.say('failed'); return false; } if (!this.active) md().addEventListener?.('devicechange', this.change); this.active = true; this.choice = deviceId; this.lostLabel = ''; this.tries = 0; return this.acquire();
  }
  close() { this.active = false; this.turn++; clearTimeout(this.retry); clearTimeout(this.soon); md()?.removeEventListener?.('devicechange', this.change); this.drop(); this.say('off'); }
  drop() { const s = this.stream, t = this.track; this.stream = this.track = null; if (t) { t.onended = t.onmute = t.onunmute = null; } s?.getTracks().forEach(x => x.stop()); if (t) this.emit('gone'); }
  again(ms) { clearTimeout(this.retry); if (this.active) this.retry = setTimeout(() => this.acquire(true), ms); }
  fail(id) { this.say(id); if (RETRY[id]) this.again(RETRY[id] * Math.min(4, 1 + this.tries++ * .5)); return false; }
  async acquire(quiet = false) {
    const turn = ++this.turn, mine = () => this.active && turn === this.turn; clearTimeout(this.retry); this.drop();
    const allowed = await this.permission(); if (!mine()) return false; if (quiet && allowed !== 'granted') { if (allowed === 'denied') this.say('denied'); return false; } if (!quiet) this.say(allowed === 'granted' ? 'starting' : 'asking');
    try {
      const cams = await this.list(); if (!mine()) return false; if (!cams.length) return this.fail(this.lostLabel ? 'lost' : 'nocamera');
      const named = cams.some(c => c.label); let pick = this.choice && cams.find(c => c.deviceId === this.choice) || null; if (!pick && this.lostLabel && named) { pick = cams.find(c => c.label === this.lostLabel) || cams.find(c => plain(c.label) === plain(this.lostLabel)); if (!pick) return this.fail('lost'); } if (!pick && named) pick = cams[0];
      this.trying = pick?.label || ''; let s = await this.ask(pick?.deviceId); if (!mine()) { s.getTracks().forEach(t => t.stop()); return false; }
      if (!pick) { const now = await this.list(), best = now[0], has = s.getVideoTracks()[0]; if (!mine()) { s.getTracks().forEach(t => t.stop()); return false; } if (best && has.getSettings().deviceId !== best.deviceId && plain(best.label) !== plain(has.label)) { s.getTracks().forEach(t => t.stop()); s = await this.ask(best.deviceId); if (!mine()) { s.getTracks().forEach(t => t.stop()); return false; } } }   // names were hidden until now
      const t = s.getVideoTracks()[0]; await this.tune(t); if (!mine()) { s.getTracks().forEach(x => x.stop()); return false; } if (t.readyState === 'ended') { s.getTracks().forEach(x => x.stop()); return this.fail('lost'); }
      this.stream = s; this.track = t; this.lostLabel = ''; this.label = t.label; t.onended = () => { if (this.track !== t) return; this.lostLabel = t.label; this.drop(); this.fail('lost'); }; if (this.choice || !this.wanted()) this.remember(t.label);
      this.say('starting'); this.emit('track', t); return true;
    } catch (e) {
      if (!mine()) return false; const n = e?.name, m = String(e?.message || '');
      if (n === 'NotAllowedError' || n === 'SecurityError') { this.say(/system/i.test(m) ? 'blocked' : 'denied'); return false; } if (n === 'NotFoundError' || n === 'DevicesNotFoundError' || n === 'OverconstrainedError') return this.fail(this.lostLabel ? 'lost' : 'nocamera'); if (n === 'NotReadableError' || n === 'AbortError' || n === 'TrackStartError') return this.fail(this.lostLabel ? 'lost' : 'busy'); return this.fail('failed');
    }
  }
  ask(deviceId) { return md().getUserMedia({ audio: false, video: { ...(deviceId ? { deviceId: { exact: deviceId } } : {}), width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 60 } } }); }
  /** 60 pictures a second if the camera has them at a decent size; otherwise its best size at 30. */
  async tune(t) {
    const c = t.getCapabilities?.() || {}, s = t.getSettings?.() || {}; this.fast = false; if (!(c.frameRate?.max >= 49)) return; if (s.frameRate >= 49 && s.height >= 480) { this.fast = true; return; }
    try { await t.applyConstraints({ width: { ideal: 1280, min: 640 }, height: { ideal: 720, min: 480 }, frameRate: { ideal: 60, min: 49 } }); this.fast = true; } catch { try { await t.applyConstraints({ width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } }); } catch { } }
  }
  /** Too dark for 60 pictures a second: at 30 each picture gets twice the light. */
  async brighter() { if (!this.fast || !this.track) return false; this.fast = false; try { await this.track.applyConstraints({ width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30, max: 30 } }); return true; } catch { return false; } }
  /** No pictures although the track lives (phone asleep, app closed). Reopen, less and less often. */
  asleep() { if (this.id !== 'asleep') { this.lostLabel = this.track?.label || this.lostLabel; this.tries = 0; this.say('asleep'); this.again(RETRY.asleep); } }
  awake() { clearTimeout(this.retry); this.tries = 0; }
  /** Something was plugged in or out. */
  async devices() { try { await this.list(); } catch { } this.emit('devices'); if (!this.active || this.track || this.id === 'denied') return; if (['lost', 'nocamera', 'busy', 'failed', 'asleep'].includes(this.id)) this.acquire(true); }
}
