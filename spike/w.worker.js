onmessage = e => { let s = 0; for (const x of e.data) s += x; postMessage(s); };
