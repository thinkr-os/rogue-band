/**
 * Folder pickers, tab sharing and raw USB access only open on a real click or key press; a guitar button does not count for Chrome.
 * Runs `action` right away when there is a gesture, otherwise asks for one and runs it inside that key press or click.
 */
export function withGesture(ctx, why, action) {
  if (navigator.userActivation?.isActive) return Promise.resolve(action());
  return new Promise(res => {
    const off = () => { removeEventListener('keydown', key, true); removeEventListener('pointerdown', click, true); }, run = (e) => { e.preventDefault(); e.stopImmediatePropagation(); off(); ctx.root.dispatchEvent(new Event('gv-gesture')); res(action()); };
    const key = (e) => { if (['Escape', 'Backspace'].includes(e.key) || ['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return; run(e); }, click = (e) => run(e);
    addEventListener('keydown', key, true); addEventListener('pointerdown', click, true);
    const p = ctx.ask({ title: 'One real key press, please', stock: 'brass', text: [why, 'Chrome only allows this after a click or a key on the keyboard. The guitar does not count. Tap Enter or click anywhere.'], options: [{ label: 'Never mind', value: false }] });
    let done = false; ctx.root.addEventListener('gv-gesture', () => { done = true; ctx.closeDialog(); }, { once: true }); p.then(() => { if (!done) { off(); res(null); } });
  });
}
