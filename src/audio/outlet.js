const STUCK = 400, AGAIN = 1500;
/**
 * The sound keeps coming when Windows moves it: a microphone with a headphone socket was plugged in, headphones were pulled out, a driver restarted.
 * Chrome mostly follows by itself. When it does not, the context still says "running" but its time stands still, or it has been suspended; then it is woken,
 * and if that is not enough, sent to no device at all and back, which opens the output anew. The song waits meanwhile, because its time is the context's time.
 */
export class Outlet {
  /** say({ok}): false once when the sound has stopped, true when it is back. media: navigator.mediaDevices */
  constructor(ctx, say = () => { }, media = globalThis.navigator?.mediaDevices) { this.ctx = ctx; this.say = say; this.media = media; this.t = -1; this.moved = NaN; this.tries = 0; this.next = 0; this.ran = false; this.busy = false; ctx.addEventListener?.('error', () => { this.next = 0; this.moved = Math.min(this.moved, performance.now() - STUCK - 1); }); }
  /** Call often. now = performance.now() */
  tick(now) {
    const { ctx } = this; if (ctx.state === 'closed') return; const t = ctx.currentTime, gap = now - (this.seen ?? now); this.seen = now;
    if (t !== this.t) { this.t = t; this.moved = now; if (ctx.state === 'running') this.ran = true; if (this.tries) { this.tries = 0; this.next = 0; this.say({ ok: true }); } return; }
    // a page that was asleep itself has not seen anything stand still
    if (!this.ran || !(this.moved === this.moved)) return; if (gap > STUCK / 2) this.moved += gap; if (now - this.moved < STUCK || now < this.next || this.busy) return;
    this.next = now + AGAIN; if (!this.tries++) this.say({ ok: false }); this.#wake(this.tries).catch(() => { }).finally(() => { this.busy = false; }); this.busy = true;
  }
  async #wake(n) {
    const { ctx } = this, soon = (p) => Promise.race([p, new Promise(r => setTimeout(r, AGAIN))]); if (n === 1 || ctx.state !== 'running') { await soon(ctx.resume()); if (n === 1) return; } if (!ctx.setSinkId) return;
    const id = typeof ctx.sinkId === 'string' ? ctx.sinkId : ''; let there = !id; if (id) try { there = (await this.media.enumerateDevices()).some(d => d.kind === 'audiooutput' && d.deviceId === id); } catch { }
    await soon(ctx.setSinkId({ type: 'none' })); await soon(ctx.setSinkId(there ? id : '')); await soon(ctx.resume());
  }
}
