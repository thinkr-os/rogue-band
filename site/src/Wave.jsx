import { useEffect, useRef } from 'react';
import { LANES } from './neck.js';

/**
 * A whole song on one strip: first the ear runs across it, then the notes it wrote drop in, and the part to play lights up.
 * @param {{ peaks: number[], scan?: number, notes?: [number, number][], passage?: [number, number], duration?: number }} props
 *   scan = 0…1, how far the ear has got; notes = [time, lanes as bits]
 */
export function Wave({ peaks, scan = 1, notes, passage, duration = 1 }) {
  const canvas = useRef(null), now = useRef({ scan: 0 });
  useEffect(() => {
    const el = canvas.current, c = el.getContext('2d'), calm = matchMedia('(prefers-reduced-motion: reduce)').matches, began = performance.now();
    let raf = 0;
    const draw = (stamp) => {
      const dpr = Math.min(2, devicePixelRatio || 1), w = el.clientWidth, h = el.clientHeight, s = now.current;
      if (el.width !== Math.round(w * dpr)) { el.width = Math.round(w * dpr); el.height = Math.round(h * dpr); }
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.clearRect(0, 0, w, h);
      s.scan += (scan - s.scan) * (calm ? 1 : 0.12);
      const grown = !notes ? 0 : calm ? 1 : Math.min(1, Math.max(0, stamp - began) / 1100), top = h * 0.5, step = w / peaks.length, lit = (x) => !passage || (x >= passage[0] / duration && x <= passage[1] / duration);
      if (passage) { c.fillStyle = `rgba(255,48,25,${0.3 * grown})`; c.fillRect((passage[0] / duration) * w, 0, ((passage[1] - passage[0]) / duration) * w, h); }
      peaks.forEach((p, i) => {
        const x = i / peaks.length, tall = Math.max(1.5, p * h * 0.48);
        c.fillStyle = x > s.scan ? 'rgba(239,230,210,.25)' : notes && !lit(x) ? 'rgba(239,230,210,.45)' : '#efe6d2';
        c.fillRect(i * step, h - tall, Math.max(1, step - 1), tall);
      });
      if (!notes && s.scan < 0.995) { c.fillStyle = '#ff3019'; c.fillRect(s.scan * w - 1.5, 0, 3, h); }
      if (notes) for (const [t, mask] of notes) {
        const x = t / duration;
        if (x > grown) break;
        for (let k = 0; k < 5; k++) if (mask & (1 << k)) { c.globalAlpha = lit(x) ? 1 : 0.6; c.fillStyle = LANES[k].body; c.fillRect(x * w - 1, (top * (4 - k)) / 5, 2.4, top / 5 - 1.5); }
        c.globalAlpha = 1;
      }
      if (Math.abs(scan - s.scan) > 0.002 || (notes && grown < 1)) raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [peaks, scan, notes, passage, duration]);
  return <canvas ref={canvas} className="wave" role="img" aria-label={notes ? 'Your whole song with the notes written for it' : 'Your song, being listened to'} />;
}
