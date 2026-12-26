// test/ui.js hands the drums to createUI as a plugin when the address says so. Runs before it.
const u = new URL(location.href); if (!u.searchParams.has('drums')) { u.searchParams.set('drums', 1); history.replaceState(null, '', u); }
