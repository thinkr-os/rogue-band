// Clips play while they are on screen and stop when they are not, or when somebody says so. Without this script the page shows pictures instead.
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, thrifty = navigator.connection?.saveData, films = [];
const see = new IntersectionObserver((list) => { for (const { target: v, isIntersecting: on } of list) if (!on) v.pause(); else if (!v.dataset.stopped) v.play().catch(() => { }); }, { threshold: .3 });
/** @param say what the button reads while it runs, and while it does not */
function film(v, stop, say, changed) {
  const show = () => { stop.textContent = say[+v.paused]; changed(v.paused); }; if (calm || thrifty) v.dataset.stopped = 1; stop.hidden = false; v.addEventListener('play', show); v.addEventListener('pause', show); show(); see.observe(v);
  stop.addEventListener('click', () => { if (v.paused) { delete v.dataset.stopped; v.play().catch(() => { }); } else { v.dataset.stopped = 1; v.pause(); } });
}
for (const box of document.querySelectorAll('.clip')) {
  const v = box.querySelector('video'), hush = box.querySelector('.hush'); film(v, box.querySelector('.stop'), ['Pause', 'Play'], () => { });
  const quiet = (on) => { v.muted = on; hush.textContent = on ? 'Turn sound on' : 'Turn sound off'; hush.classList.toggle('loud', !on); }; v.volume = .7; films.push(quiet); hush.hidden = false;
  hush.addEventListener('click', () => { const on = v.muted; for (const f of films) f(true); if (on) { quiet(false); delete v.dataset.stopped; v.play().catch(() => { }); } });
}
// The band behind the title: only where there is room for it, and only when nobody asked for less movement or less data.
const hero = document.querySelector('.hero'), live = hero.querySelector('.live video');
if (!calm && !thrifty && matchMedia('(min-width: 861px)').matches) { live.src = live.dataset.src; live.addEventListener('playing', () => hero.classList.add('on'), { once: true }); film(live, hero.querySelector('.calm'), ['Pause the band', 'Play the band'], () => { }); }
const copy = document.getElementById('copy');
if (navigator.clipboard) { copy.hidden = false; copy.addEventListener('click', async () => { try { await navigator.clipboard.writeText(document.getElementById('clone').textContent.trim() + '\n'); copy.textContent = 'Copied'; } catch { copy.textContent = 'Select it by hand'; } setTimeout(() => { copy.textContent = 'Copy'; }, 1800); }); }
