const nf = new Intl.NumberFormat('en-US');
export const num = (n) => nf.format(Math.round(n || 0));
export const cash = (n) => (n < 0 ? '-$' : '$') + nf.format(Math.abs(Math.round(n || 0)));
export const pct = (x, d = 0) => (100 * (x || 0)).toFixed(d) + '%';
export const time = (s) => { if (!Number.isFinite(s)) return '--:--'; s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; };
export const mult = (x) => { const v = Math.round((x || 1) * 100) / 100; return '×' + (Number.isInteger(v) ? v : v.toFixed(2).replace(/0$/, '')); };
export const signedMs = (ms) => (ms > 0 ? '+' : ms < 0 ? '−' : '') + Math.abs(Math.round(ms)) + ' ms';
export const plural = (n, one, many = one + 's') => `${num(n)} ${n === 1 ? one : many}`;
export const cap = (s) => s ? s[0].toUpperCase() + s.slice(1) : '';
export const ago = (ms) => { if (!ms) return 'never'; const d = (Date.now() - ms) / 86400000; return d < 1 / 24 ? 'just now' : d < 1 ? `${Math.floor(d * 24)} h ago` : d < 2 ? 'yesterday' : d < 30 ? `${Math.floor(d)} days ago` : new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }); };
export const hours = (s) => { const m = Math.round((s || 0) / 60); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };
/** Sort/group key: ignores case, accents and a leading "The". */
export const sortKey = (s) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/^the\s+/, '').trim();
export const initial = (s) => { const c = sortKey(s)[0] || '#'; return c >= 'a' && c <= 'z' ? c.toUpperCase() : '#'; };
