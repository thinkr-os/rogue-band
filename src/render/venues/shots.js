/**
 * Shot library. position(u) runs over the life of the shot (u 0..1), world metres; subject is an anchor name or a point; frame = where the
 * subject sits on screen (-1..1, the note highway owns |x| < .3, y < .25); fov is vertical. d = venue dimensions:
 * { w, depth, deck, ceil, crowd (free depth in front), foh:[x,y,z], wing }.
 */
const L = (a, b) => (u) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
const B = (a, c, b) => (u) => { const v = 1 - u; return [0, 1, 2].map(i => v * v * a[i] + 2 * u * v * c[i] + u * u * b[i]); };
const O = (cx, cy, cz, r, a0, a1, y0 = cy, y1 = y0) => (u) => { const a = a0 + (a1 - a0) * u; return [cx + Math.sin(a) * r, y0 + (y1 - y0) * u, cz + Math.cos(a) * r]; };
export function standardShots(d, A) {
  const D = d.deck, [lx, , lz] = A.lead.position.toArray(), [dx, dy, dz] = A.drums.position.toArray(), [bx, , bz] = A.bass.position.toArray(), [sx, , sz] = A.singer.position.toArray(), foh = d.foh || [0, 3.2, 15], hi = Math.min(d.ceil - 1.2, 8.5), w = d.w / 2;
  return [
    // ---- establishing
    { id: 'master', kind: 'wide', gear: 'crane', position: L([foh[0] - 1.2, foh[1], foh[2]], [foh[0] + .6, foh[1] - .5, foh[2] - 3.5]), subject: [0, D + 2.4, -3], frame: [0, .3], fov: 29, aperture: 8, weight: 1.1, sections: ['intro', 'verse', 'chorus', 'drop', 'outro'], opener: true },
    { id: 'wide_left', kind: 'wide', gear: 'dolly', position: L([-w * 1.05, D + 1.6, 9.5], [-w * .7, D + 1.4, 7.6]), subject: [.4, D + 1.9, -3], frame: [.1, .34], fov: 35, aperture: 8, weight: 1, sections: ['verse', 'chorus', 'drop', 'build'] },
    { id: 'wide_right', kind: 'wide', gear: 'dolly', position: L([w * 1.02, D + 2.6, 8.8], [w * .72, D + 1.6, 7.8]), subject: [-.4, D + 1.9, -3], frame: [-.1, .34], fov: 35, aperture: 8, weight: 1, sections: ['verse', 'chorus', 'drop', 'solo'] },
    // ---- crane
    { id: 'crane_down', kind: 'crane', gear: 'crane', position: B([2.5, hi, 11], [1.8, hi * .75, 8], [.9, D + 1.5, 5.6]), subject: 'lead', at: [0, -.1, 0], frame: [.05, .3], fov: 42, aperture: 4, weight: 1, sections: ['intro', 'chorus', 'breakdown', 'build'] },
    { id: 'crane_up', kind: 'crane', gear: 'crane', position: B([-3.4, D + 1.6, 4.4], [-3.2, D + 3.2, 6.5], [-2, hi, 10.5]), subject: [0, D + 1.6, -2.5], frame: [.02, .2], fov: 46, aperture: 5.6, weight: 1, sections: ['drop', 'chorus', 'outro'] },
    { id: 'over_crowd', kind: 'crane', gear: 'crane', position: B([-w * .8, 4.2, 13], [-1, 3.2, 11], [w * .6, 3.6, 9]), subject: [0, D + 1.8, -2.6], frame: [0, .34], fov: 31, aperture: 5.6, weight: 1.1, sections: ['chorus', 'drop', 'solo'] },
    // ---- dolly in the pit
    { id: 'pit_track', kind: 'dolly', gear: 'dolly', position: L([-4.2, D + .5, 1.5], [3.4, D + .6, 1.7]), subject: 'lead', frame: [-.2, .26], fov: 40, aperture: 2.8, weight: 1, sections: ['verse', 'chorus', 'solo'] },
    { id: 'pit_push', kind: 'dolly', gear: 'dolly', position: L([2.7, D + .42, 1.75], [1.7, D + .55, .9]), subject: 'lead', frame: [-.36, .2], fov: 34, aperture: 2.4, weight: 1.1, sections: ['verse', 'build', 'solo'] },
    // ---- lead
    { id: 'lead_low', kind: 'low', gear: 'hand', position: L([lx + 1.35, D + .32, lz + 2.35], [lx + .95, D + .28, lz + 2.1]), subject: 'lead', at: [0, .1, 0], frame: [-.34, .22], fov: 37, aperture: 2.2, weight: 1.4, sections: ['solo', 'chorus', 'drop', 'verse'] },
    { id: 'lead_low_l', kind: 'low', gear: 'hand', position: L([lx - 1.5, D + .25, lz + 2.2], [lx - 1.15, D + .4, lz + 2.3]), subject: 'lead', at: [0, .1, 0], frame: [.34, .22], fov: 36, aperture: 2.2, weight: 1.2, sections: ['solo', 'drop', 'chorus'] },
    { id: 'lead_orbit', kind: 'orbit', gear: 'steadi', position: O(lx, 0, lz, 2.75, .95, -.35, D + 1.45, D + 1.15), subject: 'lead', frame: [.3, .14], fov: 36, aperture: 2, weight: 1.3, sections: ['solo', 'breakdown', 'verse'] },
    { id: 'lead_orbit_r', kind: 'orbit', gear: 'steadi', position: O(lx, 0, lz, 2.9, -1.15, -.1, D + 1.2, D + 1.6), subject: 'lead', frame: [-.32, .14], fov: 37, aperture: 2, weight: 1.1, sections: ['solo', 'verse', 'chorus'] },
    { id: 'lead_hands', kind: 'close', gear: 'hand', position: L([lx - .95, D + 1.2, lz + 1.75], [lx - .7, D + 1.12, lz + 1.6]), subject: 'lead', at: [0, -.17, .12], frame: [.36, .24], fov: 25, aperture: 1.8, rack: 4.5, weight: .8, sections: ['solo', 'verse'] },
    { id: 'lead_tele', kind: 'close', gear: 'tripod', position: L([foh[0] + 3.4, foh[1] - .4, foh[2] - 2], [foh[0] + 3.1, foh[1] - .4, foh[2] - 2.2]), subject: 'lead', at: [0, -.15, 0], frame: [-.33, .24], fov: 11, fov2: 9.5, aperture: 2.8, weight: 1, sections: ['verse', 'breakdown', 'build', 'solo'] },
    // ---- band
    { id: 'drums_side', kind: 'behind', gear: 'hand', position: L([dx + 1.65, dy + 1.5, dz - 1.4], [dx + 1.35, dy + 1.38, dz - 1.3]), subject: 'drums', frame: [.3, .34], fov: 46, aperture: 2.8, weight: 1, sections: ['verse', 'drop', 'build', 'chorus'] },
    { id: 'drums_front', kind: 'close', gear: 'hand', position: L([dx - .78, dy + 1.42, dz + 2.05], [dx - .5, dy + 1.3, dz + 1.8]), subject: 'drums', frame: [.16, .36], fov: 43, aperture: 2.2, weight: 1, sections: ['chorus', 'drop', 'build', 'verse'] },
    { id: 'drums_kit', kind: 'low', gear: 'dolly', position: L([dx - 1.7, dy + 1.0, dz + 3.4], [dx - 1.1, dy + .95, dz + 2.9]), subject: 'drums', frame: [.28, .34], fov: 34, aperture: 2.4, weight: .6, sections: ['chorus', 'drop', 'build'] },
    { id: 'drums_over', kind: 'behind', gear: 'crane', position: L([dx - 1.35, dy + 2.15, dz - 1.55], [dx - .6, dy + 2.45, dz - 1.75]), subject: [0, D + .8, 3], frame: [0, .3], fov: 55, aperture: 3.4, rack: 2, weight: .8, sections: ['chorus', 'drop', 'outro'] },
    { id: 'bass_low', kind: 'low', gear: 'hand', position: L([bx + 1.25, D + .4, bz + 2.5], [bx + .85, D + .45, bz + 2.2]), subject: 'bass', frame: [.32, .2], fov: 37, aperture: 2.4, weight: .75, sections: ['verse', 'chorus', 'drop'] },
    { id: 'singer_close', kind: 'close', gear: 'hand', position: L([sx - 1.15, D + 1.5, sz + 2.2], [sx - .85, D + 1.5, sz + 2.0]), subject: 'singer', at: [0, .08, 0], frame: [-.32, .16], fov: 30, aperture: 2, weight: .85, sections: ['verse', 'chorus', 'breakdown'] },
    { id: 'two_shot', kind: 'dolly', gear: 'steadi', position: L([w * .86, D + 1.55, -1.2], [w * .72, D + 1.5, -.6]), subject: 'lead', at: [-.4, -.1, -.3], frame: [.26, .28], fov: 34, aperture: 2.4, weight: .9, sections: ['verse', 'solo', 'chorus'] },
    // ---- behind and among
    { id: 'behind_lead', kind: 'behind', gear: 'steadi', position: L([lx + 1.0, D + 1.72, lz - 2.7], [lx + .5, D + 1.9, lz - 2.2]), subject: 'lead', at: [0, .02, 0], frame: [-.26, .28], fov: 50, aperture: 3.4, weight: 1, sections: ['chorus', 'drop', 'solo', 'outro'] },
    { id: 'crowd_pov', kind: 'crowd', gear: 'hand', position: L([-2.1, 2.62, 6.8], [-1.6, 2.68, 6.0]), subject: [0, D + 1.7, -2.4], frame: [.02, .3], fov: 40, aperture: 3.4, weight: 1.1, sections: ['drop', 'chorus', 'build'] },
    { id: 'crowd_deep', kind: 'crowd', gear: 'hand', position: L([2.6, 2.7, 10.2], [2.2, 2.74, 9.4]), subject: [0, D + 1.9, -3], frame: [-.05, .32], fov: 31, aperture: 4, weight: .9, sections: ['drop', 'intro', 'breakdown'] },
    { id: 'overhead', kind: 'top', gear: 'crane', position: L([1.6, hi, -.4], [-.8, hi, .3]), subject: 'lead', at: [0, -.9, 0], frame: [0, .2], fov: 40, aperture: 4, roll: 0, weight: .45, sections: ['breakdown', 'solo', 'build'] },
    ...(d.extra || []),
    { id: 'outro_crane', kind: 'outro', gear: 'crane', position: d.outro ? B(...d.outro) : B([.5, D + 1.2, 3.2], [0, D + 4, 9], [0, hi + .5, foh[2] + 3]), subject: 'lead', at: [0, -.1, 0], frame: [0, .1], fov: 38, fov2: 46, aperture: 4, weight: 0 },
    ...(d.menu || [{ id: 'menu_a', kind: 'menu', gear: 'crane', hold: 24, position: L([-3.6, D + .9, 5.2], [-1.4, D + 1.4, 4.2]), subject: 'lead', frame: [.34, .06], fov: 36, aperture: 2.8 }, { id: 'menu_b', kind: 'menu', gear: 'crane', hold: 24, position: B([5, 4.5, 11], [3, 3.6, 10], [.5, 3.2, 9.5]), subject: [0, D + 2, -3], frame: [.3, 0], fov: 38, aperture: 4 }, { id: 'menu_c', kind: 'menu', gear: 'steadi', hold: 22, position: L([lx + 2.2, D + 1.7, lz - 2.1], [lx + 1.3, D + 1.9, lz - 2.7]), subject: 'lead', frame: [.3, .06], fov: 46, aperture: 2.8 }])
  ];
}
export { L as line, B as bez, O as orbit };
