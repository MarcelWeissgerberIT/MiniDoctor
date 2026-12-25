import { describe, it, expect } from 'vitest';
import { Sim, SHAPES, floorConfig, MAX_LIVES, DT } from '../src/stack/sim.js';
import { STR } from '../src/stack/strings.js';

/** Plays by dropping whenever the item hangs within `aim` of the middle. */
function play(seed, aim, seconds) {
  const s = new Sim(seed);
  const log = [];
  for (let t = 0; t < seconds && s.state !== 'over'; t += DT) {
    if (s.carrier.item && Math.abs(s.carrier.x - aim) < 0.12) s.drop();
    s.step();
    log.push(...s.events.splice(0));
  }
  return { s, log };
}

describe('Turmvisite', () => {
  it('every item has usable convex parts', () => {
    for (const [k, v] of Object.entries(SHAPES)) {
      expect(v.parts.length, k).toBeGreaterThan(0);
      for (const p of v.parts) expect(p.length, k).toBeLessThanOrEqual(12);
    }
  });
  it('floors get harder but stay playable', () => {
    for (let n = 1; n < 40; n++) {
      const a = floorConfig(n), b = floorConfig(n + 1);
      expect(b.width).toBeLessThanOrEqual(a.width);
      expect(b.speed).toBeGreaterThanOrEqual(a.speed);
      expect(a.width).toBeGreaterThan(3);
      expect(a.reach + a.gust).toBeLessThan(4.2);
      for (const k of a.pool) expect(SHAPES[k], k).toBeTruthy();
    }
  });
  it('a careful player clears the first floor', () => {
    const cleared = [1, 2, 3, 4, 5, 6].filter((seed) => play(seed, 0, 60).log.some((e) => e.type === 'floor'));
    expect(cleared.length).toBeGreaterThanOrEqual(5);
  });
  it('dropping next to the bed costs lives and ends the run', () => {
    const { s, log } = play(1, 0, 0);
    expect(s.lives).toBe(MAX_LIVES);
    s.cfg.reach = 6; // helicopter flies past the bed
    for (let i = 0; i < 60 * 60 && s.state !== 'over'; i++) {
      if (s.carrier.item && Math.abs(s.carrier.x) > 5.5) s.drop();
      s.step();
      log.push(...s.events.splice(0));
    }
    expect(s.state).toBe('over');
    expect(log.filter((e) => e.type === 'fall' && e.costs).length).toBe(MAX_LIVES);
    expect(s.drop()).toBe(false);
  });
  it('perfect drops build a multiplier', () => {
    const { log } = play(3, 0, 25);
    const best = log.filter((e) => e.grade === 'perfect');
    expect(best[0].points).toBe(25);
    expect(Math.max(...best.map((e) => e.points))).toBeGreaterThan(25);
  });
  it('same seed and inputs give the same run', () => {
    expect(play(9, 0, 20).s.score).toBe(play(9, 0, 20).s.score);
  });
  it('German and English texts match', () => {
    expect(Object.keys(STR.en).sort()).toEqual(Object.keys(STR.de).sort());
  });
});
