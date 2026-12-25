import { HEROES } from '../public/knetrabatz/js/heroes.js';
import { MAPS, W, H } from '../public/knetrabatz/js/maps.js';
import { expect } from 'vitest';
import { Game, CUSHIONS, R } from '../public/knetrabatz/js/sim.js';

const roster = (o = 0, bot = true) => Array.from({ length: 8 }, (_, i) => ({ id: HEROES[(o + i) % 30].id, bot, skill: 1 }));
export const mk = (mode, o = 0, map = 0, bot = true) => new Game({ map: MAPS[map], mode, roster: roster(o, bot), seed: 7 + o });
export const run = (g, s) => { for (let i = 0; i < s * 60 && !g.over; i++) { g.step(1 / 60); g.events.length = 0; } return g; };


// Eine Runde je Karte, nur mit KI: acht Figuren, gültige Positionen, ein Ende.
export function allMaps(mode, from, to) {
  for (let k = from; k < to; k++) {
    const g = mk(mode, k * 3, k); expect(g.heroes.length).toBe(8); if (mode === 'kissen') for (const [x, y] of CUSHIONS) expect(g.solidAt(x, y)).toBe(false);
    run(g, 230); expect(g.over, MAPS[k].id).toBeTruthy(); expect(g.heroes.reduce((s, h) => s + h.dmg, 0)).toBeGreaterThan(300);
    for (const h of g.heroes) { expect(h.x >= R - .01 && h.x <= W - R + .01 && h.y >= R - .01 && h.y <= H - R + .01).toBe(true); }
  }
}
