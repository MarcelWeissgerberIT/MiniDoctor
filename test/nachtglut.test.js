import { describe, it, expect } from 'vitest';
import { generate, flood, isFloor, isBossDepth, worldToCell, cellToWorld, collide, lineOfSight, PROP_R, MAX_SPAWNS, isFinalDepth, FINAL_DEPTH } from '../nachtglut/src/dungeon.js';
import { rollItem, starterAxe, heroStats, itemStat, mitigate, rollBoons, salvageValue, upgradeCost, xpForLevel, BOONS, MAX_PLUS } from '../nachtglut/src/items.js';
import { MONSTERS, hpScale, dmgScale, bossEase, bossAdvice } from '../nachtglut/src/monsters.js';
import { makeRng } from '../nachtglut/src/rng.js';

const levels = [];
for (let d = 1; d <= 24; d++) for (let s = 0; s < 12; s++) levels.push(generate(d, d * 1000 + s));

describe('Nachtglut: Sohlen', () => {
  it('ist mit gleichem Startwert reproduzierbar', () => {
    expect(generate(4, 77)).toEqual(generate(4, 77));
    expect(generate(4, 77)).not.toEqual(generate(4, 78));
  });
  it('verbindet jede Bodenfläche mit dem Start, auch den Ausgang', () => {
    for (const l of levels) {
      const f = flood(l, l.start.x, l.start.y);
      expect(f[l.exit.y * l.w + l.exit.x]).toBeGreaterThan(0);
      l.cells.forEach((c, i) => { if (c === 1) expect(f[i]).toBeGreaterThanOrEqual(0); });
    }
  });
  it('hat genau auf jeder dritten Sohle einen Boss, den Endboss eingeschlossen', () => {
    for (const l of levels) {
      expect(l.spawns.filter((s) => MONSTERS[s.type].big).length).toBe(l.depth % 3 === 0 ? 1 : 0);
      expect(l.boss).toBe(isBossDepth(l.depth));
    }
  });
  it('stellt Gegner und Gegenstände auf den Boden und lässt den Startpunkt frei', () => {
    for (const l of levels) {
      for (const o of [...l.spawns, ...l.props]) expect(isFloor(l, worldToCell(o.x), worldToCell(o.y))).toBe(true);
      const sx = cellToWorld(l.start.x), sy = cellToWorld(l.start.y);
      for (const s of l.spawns) if (s.type !== 'boss') expect(Math.hypot(s.x - sx, s.y - sy)).toBeGreaterThan(6);
      for (const p of l.props) expect(Math.hypot(p.x - sx, p.y - sy)).toBeGreaterThan(PROP_R[p.type] + 0.42);
      for (const s of l.spawns) expect(MONSTERS[s.type]).toBeDefined();
    }
  });
  it('baut große Sohlen mit Wächter am Schacht, Glocke, Runenstein, Truhe und Glutschale', () => {
    const mines = levels.filter((l) => !l.boss);
    for (const l of mines) {
      expect(l.rooms.length).toBeGreaterThanOrEqual(8);
      expect(l.spawns.length).toBeLessThanOrEqual(MAX_SPAWNS);
      const guards = l.spawns.filter((s) => s.guard);
      expect(guards.length).toBe(1);
      expect(Math.hypot(guards[0].x - cellToWorld(l.exit.x), guards[0].y - cellToWorld(l.exit.y))).toBeLessThan(5);
      for (const v of l.vents) expect(isFloor(l, worldToCell(v.x), worldToCell(v.y))).toBe(true);
      for (const t of ['brazier', 'chest']) expect(l.props.some((p) => p.type === t)).toBe(true);
    }
    for (const t of ['bell', 'shrine']) expect(mines.filter((l) => l.props.some((p) => p.type === t)).length / mines.length).toBeGreaterThan(0.8);
  });
  it('legt vor jedem Boss eine Vorratskiste bereit', () => {
    for (const l of levels) expect(l.props.filter((p) => p.prep).length).toBe(l.boss ? 1 : 0);
  });
  it('stellt auf Sohle 12 den Nachtgießer in eine eigene Halle, danach geht es weiter', () => {
    expect(FINAL_DEPTH).toBe(12);
    for (let seed = 1; seed < 9; seed++) {
      const l = generate(FINAL_DEPTH, seed);
      expect(l.boss && l.final).toBe(true);
      expect(l.spawns.map((e) => e.type)).toEqual(['final']);
      expect(l.props.some((p) => p.prep)).toBe(true);
      for (const o of [...l.forges, ...l.props, ...l.spawns]) expect(isFloor(l, worldToCell(o.x), worldToCell(o.y))).toBe(true);
      expect(isFloor(l, l.exit.x, l.exit.y)).toBe(true);
    }
    expect(generate(13, 1).boss).toBe(false); expect(generate(15, 1).spawns[0].type).toBe('boss');
    expect(isFinalDepth(24)).toBe(true); expect(MONSTERS.final.big && MONSTERS.boss.big).toBe(true);
  });
  it('schwächt den Boss mit jedem Versuch, aber nie unter 40 %', () => {
    expect(bossEase(undefined)).toBe(1); expect(bossEase(0)).toBe(1);
    for (let i = 1; i < 6; i++) expect(bossEase(i)).toBeLessThan(bossEase(i - 1));
    expect(bossEase(50)).toBe(0.4);
    expect(bossAdvice(6)).toBeGreaterThan(bossAdvice(3));
  });
  it('drückt Figuren aus Wänden und Gegenständen heraus', () => {
    const l = levels[5], p = { x: cellToWorld(l.start.x), y: cellToWorld(l.start.y) };
    for (let i = 0; i < 400; i++) { p.x += 0.15; collide(l, p, 0.42); }
    expect(isFloor(l, worldToCell(p.x), worldToCell(p.y))).toBe(true);
  });
  it('sieht nicht durch Wände', () => {
    const l = levels[0], x = cellToWorld(l.start.x), y = cellToWorld(l.start.y);
    expect(lineOfSight(l, x, y, x + 0.5, y)).toBe(true);
    expect(lineOfSight(l, x, y, -20, y)).toBe(false);
  });
});

describe('Nachtglut: Beute und Werte', () => {
  it('würfelt nur positive ganze Werte und wird mit der Tiefe besser', () => {
    const rng = makeRng(1);
    const avg = (d) => { let n = 0, s = 0; for (let i = 0; i < 600; i++) { const it = rollItem(rng, d); for (const v of Object.values(it.stats)) { expect(Number.isInteger(v) && v > 0).toBe(true); } if (it.stats.dmg) { s += it.stats.dmg; n++; } } return s / n; };
    expect(avg(12)).toBeGreaterThan(avg(1) * 2);
  });
  it('gibt jedem Fund eine eigene Kennung', () => {
    const rng = makeRng(2);
    expect(new Set(Array.from({ length: 500 }, () => rollItem(rng, 3).id)).size).toBe(500);
  });
  it('macht Schmieden stärker und immer teurer, Einschmelzen bringt weniger', () => {
    const it = rollItem(makeRng(3), 6, 0, 2);
    const k = Object.keys(it.stats)[0], before = itemStat(it, k), c0 = upgradeCost(it);
    expect(salvageValue(it)).toBeLessThan(c0);
    it.plus = MAX_PLUS;
    expect(itemStat(it, k)).toBeGreaterThan(before);
    expect(upgradeCost(it)).toBeGreaterThan(c0);
  });
  it('rechnet Heldenwerte ohne NaN und deckelt Rüstung bei 70 %', () => {
    const boons = Object.fromEntries(BOONS.map((b) => [b.id, 1]));
    for (const v of Object.values(heroStats(5, { waffe: starterAxe(), ring: null }, boons))) expect(Number.isFinite(v)).toBe(true);
    expect(mitigate(100, 1e9, 1)).toBeCloseTo(30);
    expect(mitigate(100, 0, 1)).toBe(100);
  });
  it('bietet drei verschiedene Gaben an und nie eine ausgereizte', () => {
    const rng = makeRng(4), full = Object.fromEntries(BOONS.slice(1).map((b) => [b.id, b.max]));
    for (let i = 0; i < 100; i++) expect(new Set(rollBoons(rng, {}).map((b) => b.id)).size).toBe(3);
    expect(rollBoons(rng, full).map((b) => b.id)).toEqual([BOONS[0].id]);
  });
  it('lässt Erfahrung und Gegner stetig wachsen', () => {
    for (let i = 1; i < 60; i++) { expect(xpForLevel(i + 1)).toBeGreaterThan(xpForLevel(i)); expect(hpScale(i + 1)).toBeGreaterThan(hpScale(i)); expect(dmgScale(i + 1)).toBeGreaterThan(dmgScale(i)); }
  });
});
