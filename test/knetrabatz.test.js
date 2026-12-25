import { describe, it, expect } from 'vitest';
import { existsSync } from 'node:fs';
import { HEROES } from '../public/knetrabatz/js/heroes.js';
import { MAPS, TABLES, W, H, BASE, FFA_SPAWNS, buildMap, solid, teamSpawn } from '../public/knetrabatz/js/maps.js';
import { MODES } from '../public/knetrabatz/js/modes.js';
import { mk, run } from './knetrabatz-helper.js';

describe('Knetrabatz: Daten', () => {
  it('30 Helden mit Bildern, 20 Karten, 6 Modi', () => {
    expect(new Set(HEROES.map(h => h.id)).size).toBe(30); expect(new Set(MAPS.map(m => m.id)).size).toBe(20); expect(MODES.length).toBe(6);
    for (const h of HEROES) for (const v of 'fb') expect(existsSync(`public/knetrabatz/assets/h/${h.id}_${v}.webp`), h.id).toBe(true);
    TABLES.forEach((_, i) => expect(MAPS.filter(m => m.table === i).length).toBe(4));
  });
  it('jede Karte ist punktsymmetrisch, und alle Ziele sind ohne Kistenbruch erreichbar', () => {
    for (const m of MAPS) {
      const g = buildMap(m); for (let i = 0; i < g.length; i++) expect(g[i]).toBe(g[g.length - 1 - i]);
      const seen = new Set(), q = [[2, 12]]; while (q.length) { const [x, y] = q.pop(), k = y * W + x; if (x < 0 || y < 0 || x >= W || y >= H || seen.has(k) || solid(g[k])) continue; seen.add(k); q.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]); }
      for (const [x, y] of [...BASE, ...FFA_SPAWNS, [20, 12], ...[0, 1, 2, 3].flatMap(i => [teamSpawn(0, i), teamSpawn(1, i)])]) expect(seen.has((y | 0) * W + (x | 0)), `${m.id} ${x},${y}`).toBe(true);
    }
  });
});
describe('Knetrabatz: Runden', () => {
  it('Letzter Klumpen vergibt die Plätze 1 bis 8', () => { expect(run(mk('klumpen'), 200).heroes.map(h => h.place).sort()).toEqual([1, 2, 3, 4, 5, 6, 7, 8]); });
  it('jeder Angriff und jeder Knaller macht etwas', () => {
    for (let i = 0; i < 30; i++) for (const sp of [false, true]) {
      const g = mk('rauferei', i, 0, false); run(g, 3.1); const [a, , , , b] = g.heroes; for (const h of g.heroes) h.inv = 0; g.grid.fill(0); g.gridV++;
      Object.assign(a, { x: 10, y: 12, sp: 1, hp: a.max / 2 }); Object.assign(b, { x: 11.7, y: 12 }); Object.assign(a.in, { ax: 1, ay: 0, d: 1.7, fire: !sp, sp });
      g.step(1 / 60); a.in.fire = false; const near = { heal: a.hp, turret: 0 }; let fx = a.stealth + a.shield + a.haste + g.turrets.length; run(g, 2.2);
      expect(a.dmg > 0 || a.hp > near.heal || fx > 0, `${a.def.id} ${sp ? 'Knaller' : 'Angriff'}`).toBe(true);
    }
  });
  it('Klumpen heilen und laden den Knaller', () => { const g = mk('rauferei', 0, 0, false); run(g, 3.1); const h = g.heroes[0]; h.hp = 50; g.clumps.push({ id: 1e6, x0: h.x, y0: h.y, x: h.x, y: h.y, t: 1, life: 9, col: '#fff' }); g.step(1 / 60); expect(h.hp).toBeGreaterThan(55); expect(h.sp).toBeGreaterThan(.04); });
  it('im Gestrüpp unsichtbar, aus der Nähe nicht', () => { const g = mk('rauferei', 0, 0, false); run(g, 3.1); const [a, , , , b] = g.heroes; g.grid.fill(0); g.grid[12 * W + 20] = 3; Object.assign(b, { x: 20.5, y: 12.5, lastAtk: 9 }); Object.assign(a, { x: 14, y: 12 }); for (const h of g.heroes.slice(1, 4)) h.x = 2; expect(g.sees(a, b)).toBe(false); a.x = 19; expect(g.sees(a, b)).toBe(true); });
});
