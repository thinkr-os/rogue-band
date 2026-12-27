/** Venue names for pickers. The app may expose the real list as app.venues (array or VENUES object). */
const KNOWN = { foundry: 'The Foundry', cathedral: 'The Cathedral', coast: 'The Coast', cabin: 'The Cabin', lookout: 'George\'s Lookout' };
export function venueList(ctx) { const v = ctx.app.venues || ctx.app.VENUES; const l = Array.isArray(v) ? v : v ? Object.entries(v).map(([id, x]) => ({ id, ...(typeof x === 'object' ? x : {}) })) : Object.keys(KNOWN).map(id => ({ id })); return l.map(x => ({ id: x.id, name: x.name || KNOWN[x.id] || x.id[0].toUpperCase() + x.id.slice(1) })); }
