import { byId, reach } from './heroes.js';
import { W, H, T, buildMap, solid, FFA_SPAWNS, BASE, teamSpawn } from './maps.js';
import { modeById } from './modes.js';
import { think } from './ai.js';

export const R = .42;                       // Körperradius
const COST = 1 / 3, SP_NEED = 120, CLUMP_HP = 5, CLUMP_LIFE = 10;
export const CUSHIONS = [[20, 12], [20, 4.5], [20, 19.5]];
const D2 = Math.PI / 180;

export function rng(seed) { let s = seed >>> 0 || 1; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export class Game {
  // roster: 8 Einträge { id, bot, skill }; bei Teammodi sind 0-3 Team 0 und 4-7 Team 1
  constructor({ map, mode, roster, seed = Date.now() }) {
    this.mapDef = map; this.mode = modeById[mode]; this.rnd = rng(seed);
    this.grid = buildMap(map); this.gridV = 0; this.crateHp = {}; this.fields = new Map();
    this.time = 0; this.left = this.mode.time; this.over = null; this.count = 3;
    this.score = [0, 0]; this.events = []; this.queue = [];
    this.shots = []; this.lobs = []; this.pools = []; this.turrets = []; this.clumps = []; this.nid = 1;
    if (mode === 'kissen') for (const [cx, cy] of CUSHIONS) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++)
      if (Math.hypot(x + .5 - cx, y + .5 - cy) < 1.9 && this.grid[y * W + x] !== T.HIDE) this.grid[y * W + x] = 0;
    this.heroes = roster.map((r, i) => this.mkHero(r, i));
    this.setupMode();
  }
  mkHero(r, i) {
    const def = byId[r.id], team = this.mode.team ? (i < 4 ? 0 : 1) : i;
    const [x, y] = this.mode.team ? teamSpawn(team, i % 4) : FFA_SPAWNS[i];
    return { i, def, team, bot: r.bot, skill: r.skill ?? 1, x, y, vx: 0, vy: 0, z: 0, fx: team === 1 || (!this.mode.team && x > 20) ? -1 : 1, fy: 0,
      hp: def.hp * (this.mode.team ? 1 : 1.7) | 0, max: def.hp * (this.mode.team ? 1 : 1.7) | 0, en: 1, sp: 0, cd: 0, rollCd: 0, roll: 0, rx: 0, ry: 0, dash: null, air: null, alive: true, resp: 0, inv: 1,
      slow: 0, stun: 0, root: 0, burn: 0, burnBy: null, shield: 0, shieldT: 0, thorns: 0, stealth: 0, haste: 0, hasteMul: 1, reveal: 0,
      lastHurt: 9, lastAtk: 9, owe: 0, carry: 0, flag: false, kills: 0, deaths: 0, dmg: 0, heal: 0, place: 0, size: 1,
      reach: reach(def.atk.acts), in: { mx: 0, my: 0, ax: 1, ay: 0, d: 5, fire: false, sp: false, roll: false }, ai: {} };
  }
  setupMode() {
    const m = this.mode.id;
    if (m === 'klumpen') this.zone = { r: 18, dps: 7 };
    if (m === 'kissen') this.cushion = { i: 0, x: CUSHIONS[0][0], y: CUSHIONS[0][1], t: 35, own: -1, r: 2 };
    if (m === 'faehnchen') this.flags = [0, 1].map(t => ({ team: t, x: BASE[t][0], y: BASE[t][1], by: null, home: true, t: 0 }));
    if (m === 'gluehwurm') { this.bugs = []; this.bugT = 0; }
    if (m === 'ente') {
      const half = this.path(20.5, 12, BASE[1][0], BASE[1][1]);               // Mitte -> rechtes Lager
      const other = half.map(([x, y]) => [W - x, H - y]).reverse();
      const pts = [...other, ...half]; const L = [0];
      for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
      this.duck = { pts, L, len: L.at(-1), s: L.at(-1) / 2, x: 20, y: 12, dir: 1, mv: 0 };
    }
  }
  ev(k, o) { this.events.push({ k, ...o }); }
  at(x, y) { return x < 0 || y < 0 || x >= W || y >= H ? T.WALL : this.grid[(y | 0) * W + (x | 0)]; }
  solidAt(x, y) { return solid(this.at(x, y)); }
  los(x0, y0, x1, y1) {
    const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / .2);
    for (let i = 1; i < n; i++) if (this.solidAt(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n)) return false;
    return true;
  }
  // Sieht Team/Held `v` den Helden `h`?
  sees(v, h) {
    if (h.team === v.team) return true;
    if (h.reveal > 0) return true;
    const hidden = h.stealth > 0 || (this.at(h.x, h.y) === T.HIDE && !h.air && h.lastAtk > .7);
    if (!hidden) return true;
    const near = h.stealth > 0 ? 1.6 : 2.3;
    return this.heroes.some(o => o.alive && o.team === v.team && Math.hypot(o.x - h.x, o.y - h.y) < near);
  }
  *foes(team) {
    for (const h of this.heroes) if (h.alive && h.team !== team && !h.air) yield h;
    for (const t of this.turrets) if (t.team !== team) yield t;
  }
  // ---------- Wege ----------
  // Dijkstra-Feld zu einem Zielfeld; alle KI-Figuren mit gleichem Ziel teilen es.
  field(gx, gy) {
    gx = Math.max(0, Math.min(W - 1, gx | 0)); gy = Math.max(0, Math.min(H - 1, gy | 0));
    const key = gy * W + gx, hit = this.fields.get(key);
    if (hit && hit.v === this.gridV) return hit.f;
    const f = new Float32Array(W * H).fill(1e9), buckets = [[key]]; f[key] = 0;
    const cost = [1, 0, 5, 1, 1.9, 2.6];
    for (let b = 0; b < buckets.length; b++) for (const c of buckets[b] || []) {
      if (Math.floor(f[c] * 2) !== b) continue;
      const x = c % W, y = (c / W) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue; const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const n = ny * W + nx, v = this.grid[n]; if (v === T.WALL) continue;
        if (dx && dy && (solid(this.grid[y * W + nx]) || solid(this.grid[ny * W + x]))) continue;
        const d = f[c] + cost[v] * (dx && dy ? 1.41 : 1);
        if (d < f[n] - 1e-4) { f[n] = d; const k = Math.floor(d * 2); (buckets[k] ||= []).push(n); }
      }
    }
    if (this.fields.size > 90) this.fields.clear();
    this.fields.set(key, { v: this.gridV, f }); return f;
  }
  next(x, y, gx, gy) { // nächster Wegpunkt
    const f = this.field(gx, gy), cx = x | 0, cy = y | 0; let best = f[cy * W + cx], bx = cx, by = cy;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = cx + dx, ny = cy + dy; if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      if (dx && dy && (solid(this.grid[cy * W + nx]) || solid(this.grid[ny * W + cx]))) continue;
      const v = f[ny * W + nx]; if (v < best) { best = v; bx = nx; by = ny; }
    }
    return [bx + .5, by + .5, best];
  }
  path(x, y, gx, gy) {
    const out = [[x, y]]; let px = x, py = y;
    for (let i = 0; i < 200; i++) { const [nx, ny, v] = this.next(px, py, gx, gy); if (nx === px && ny === py) break; out.push([nx, ny]); px = nx; py = ny; if (v <= 0) break; }
    out.push([gx, gy]); return out;
  }
  freeNear(x, y) {
    if (!this.solidAt(x, y)) return [x, y];
    for (let r = 1; r < 9; r++) for (let a = 0; a < 16; a++) { const nx = (x | 0) + .5 + Math.round(Math.cos(a / 8 * Math.PI) * r), ny = (y | 0) + .5 + Math.round(Math.sin(a / 8 * Math.PI) * r); if (!this.solidAt(nx, ny)) return [nx, ny]; }
    return [20, 12];
  }
  // weitester freier Landepunkt in Richtung
  landing(h, dx, dy, dist) {
    for (let d = dist; d > .5; d -= .25) { const x = h.x + dx * d, y = h.y + dy * d; if (x > .5 && y > .5 && x < W - .5 && y < H - .5 && !this.solidAt(x, y)) return [x, y]; }
    return [h.x, h.y];
  }
  // ---------- Hauptschritt ----------
  step(dt) {
    if (this.over) { this.time += dt; this.stepFx(dt); return; }
    if (this.count > 0) { const c = Math.ceil(this.count); this.count -= dt; if (Math.ceil(this.count) !== c) this.ev('count', { n: Math.ceil(this.count) }); return; }
    this.time += dt; this.left = Math.max(0, this.left - dt);
    for (let i = this.queue.length - 1; i >= 0; i--) if ((this.queue[i].t -= dt) <= 0) { const q = this.queue.splice(i, 1)[0]; q.fn(); }
    for (const h of this.heroes) { if (h.bot && h.alive) think(h, this, dt); this.stepHero(h, dt); }
    this.separate(); this.stepFx(dt); this.stepMode(dt);
    if (this.left <= 0 && !this.over) this.finishByTime();
  }
  stepHero(h, dt) {
    if (!h.alive) {
      if (this.mode.team && (h.resp -= dt) <= 0) this.respawn(h);
      return;
    }
    for (const k of ['cd', 'rollCd', 'inv', 'slow', 'stun', 'root', 'thorns', 'stealth', 'haste', 'reveal', 'shieldT']) if (h[k] > 0) h[k] = Math.max(0, h[k] - dt);
    if (!h.shieldT) h.shield = 0;
    h.lastHurt += dt; h.lastAtk += dt; h.en = Math.min(1, h.en + h.def.regen * dt); h.sp = Math.min(1, h.sp + .008 * dt);
    if (h.burn > 0) { const d = Math.min(h.burn, 5 * dt); h.burn -= d; this.hurt(h, d, h.burnBy, { quiet: true }); if (!h.alive) return; }
    if (h.lastHurt > 4 && h.lastAtk > 2 && h.hp < h.max) h.hp = Math.min(h.max, h.hp + 7 * dt);
    const I = h.in;
    if (h.air) {
      const a = h.air; a.t += dt; const k = Math.min(1, a.t / a.T); h.x = a.x0 + (a.x1 - a.x0) * k; h.y = a.y0 + (a.y1 - a.y0) * k; h.z = a.h * 4 * k * (1 - k);
      if (k >= 1) { h.air = null; h.z = 0; h.vx = h.vy = 0; this.ev('land', { h }); }
      I.fire = I.sp = I.roll = false; return;
    }
    const al = Math.hypot(I.ax, I.ay); if (al > .1) { h.fx = I.ax / al; h.fy = I.ay / al; }
    if (h.stun > 0) { I.fire = I.sp = I.roll = false; h.vx *= .8; h.vy *= .8; this.move(h, h.vx * dt, h.vy * dt); return; }
    if (I.roll && h.rollCd <= 0 && h.root <= 0 && !h.dash) {
      let dx = I.mx, dy = I.my, l = Math.hypot(dx, dy); if (l < .1) { dx = h.fx; dy = h.fy; l = 1; }
      h.roll = .3; h.rollCd = 3.6; h.rx = dx / l; h.ry = dy / l; this.ev('roll', { h });
    }
    if (I.sp && h.sp >= 1 && !h.dash) {
      h.sp = 0; h.lastAtk = 0; const mul = h.stealth > 0 ? 2 : 1; this.ev('special', { h });
      for (const a of h.def.sp.acts) this.act(h, a, mul);
    } else if (I.fire && h.cd <= 0 && h.en >= COST && !h.dash && h.roll <= 0) {
      h.en -= COST; h.cd = .34; h.lastAtk = 0; const mul = h.stealth > 0 ? 2 : 1; h.stealth = 0; this.ev('attack', { h });
      for (const a of h.def.atk.acts) this.act(h, a, mul);
    }
    I.roll = I.sp = false;
    if (h.dash) {
      const d = h.dash, s = d.v * dt; d.left -= s; const ox = h.x, oy = h.y; this.move(h, d.x * s, d.y * s, true);
      if (d.trail && (d.tr = (d.tr || 0) - dt) <= 0) { d.tr = .1; this.pools.push({ x: h.x, y: h.y, r: d.trail.radius, t: d.trail.dur, T: d.trail.dur, dps: d.trail.dps, team: h.team, src: h, col: d.trail.col }); }
      if (d.dmg) for (const f of this.foes(h.team)) if (!d.hit.has(f) && Math.hypot(f.x - h.x, f.y - h.y) < R * 2 + .3) { d.hit.add(f); this.hurt(f, d.dmg, h, { knock: d.knock, kx: f.x - h.x, ky: f.y - h.y }); }
      if (d.left <= 0 || Math.hypot(h.x - ox, h.y - oy) < s * .25) h.dash = null;
      return;
    }
    let sp = h.def.spd * (h.slow > 0 ? .6 : 1) * (h.haste > 0 ? h.hasteMul : 1) * (h.flag ? .95 : 1);
    if (this.at(h.x, h.y) === T.PUDDLE) sp *= .62;
    let tx = I.mx, ty = I.my; const l = Math.hypot(tx, ty); if (l > 1) { tx /= l; ty /= l; }
    if (h.roll > 0) { h.roll -= dt; tx = h.rx; ty = h.ry; sp = 10.5; h.vx = tx * sp; h.vy = ty * sp; }
    else { if (h.root > 0) sp = 0; const k = Math.min(1, dt * 14); h.vx += (tx * sp - h.vx) * k; h.vy += (ty * sp - h.vy) * k; }
    this.move(h, h.vx * dt, h.vy * dt);
    if (this.at(h.x, h.y) === T.TRAMP) {
      const v = Math.hypot(h.vx, h.vy); let dx = h.fx, dy = h.fy; if (v > .3) { dx = h.vx / v; dy = h.vy / v; }
      const [x1, y1] = this.landing(h, dx, dy, 6.5); h.air = { x0: h.x, y0: h.y, x1, y1, t: 0, T: .75, h: 2.4 }; h.roll = 0; this.ev('tramp', { h });
    }
  }
  move(h, dx, dy, smash) {
    const n = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / .2) || 1; dx /= n; dy /= n;
    for (let i = 0; i < n; i++) { h.x += dx; this.push(h, smash); h.y += dy; this.push(h, smash); }
  }
  push(h, smash) {
    h.x = Math.max(R, Math.min(W - R, h.x)); h.y = Math.max(R, Math.min(H - R, h.y));
    for (let ty = (h.y - R) | 0; ty <= ((h.y + R) | 0); ty++) for (let tx = (h.x - R) | 0; tx <= ((h.x + R) | 0); tx++) {
      if (tx >= W || ty >= H) continue; const v = this.grid[ty * W + tx]; if (!solid(v)) continue;
      if (smash && v === T.CRATE) { this.hitCrate(tx, ty, 99); continue; }
      const nx = Math.max(tx, Math.min(tx + 1, h.x)), ny = Math.max(ty, Math.min(ty + 1, h.y)); let ox = h.x - nx, oy = h.y - ny, d = Math.hypot(ox, oy);
      if (d >= R) continue;
      if (d < 1e-5) { ox = h.x - (tx + .5); oy = h.y - (ty + .5); if (Math.abs(ox) > Math.abs(oy)) h.x = tx + .5 + Math.sign(ox || 1) * (.5 + R); else h.y = ty + .5 + Math.sign(oy || 1) * (.5 + R); continue; }
      h.x = nx + ox / d * R; h.y = ny + oy / d * R;
    }
  }
  separate() {
    const a = this.heroes; for (let i = 0; i < 8; i++) for (let j = i + 1; j < 8; j++) {
      const p = a[i], q = a[j]; if (!p.alive || !q.alive || p.air || q.air) continue;
      const dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy); if (d > R * 1.8 || d < 1e-4) continue;
      const o = (R * 1.8 - d) / 2 * .5; p.x -= dx / d * o; p.y -= dy / d * o; q.x += dx / d * o; q.y += dy / d * o; this.push(p); this.push(q);
    }
  }
  // ---------- Aktionen ----------
  act(h, a, mul = 1) {
    const n = a.burst || 1;
    for (let i = 0; i < n; i++) { const w = (a.delay || 0) + i * (a.gap || 0); if (w) this.queue.push({ t: w, fn: () => h.alive && this.fire(h, a, mul) }); else this.fire(h, a, mul); }
  }
  fire(h, a, mul) {
    const ang = Math.atan2(h.fy, h.fx), rnd = this.rnd, dm = (a.dmg || 0) * mul;
    switch (a.t) {
      case 'shot': {
        const full = a.spread >= 360;
        for (let i = 0; i < a.n; i++) {
          const o = a.n > 1 ? (full ? i / a.n * 360 : (i / (a.n - 1) - .5) * a.spread) : 0, an = ang + (o + (a.jitter ? (rnd() - .5) * 2 * a.jitter : 0)) * D2;
          this.shots.push({ id: this.nid++, x: h.x + Math.cos(an) * .35, y: h.y + Math.sin(an) * .35, vx: Math.cos(an) * a.speed, vy: Math.sin(an) * a.speed, a, dmg: dm, team: h.team, src: h, dist: 0, hit: new Set(), b: a.bounce || 0, back: false });
        }
        this.ev('shoot', { h, a }); break;
      }
      case 'lob': {
        const d = Math.min(a.range, Math.max(.8, h.in.d));
        for (let i = 0; i < a.n; i++) {
          const r = a.scatter ? Math.sqrt(rnd()) * a.scatter * (i || a.n === 1 ? 1 : 0) : 0, t = rnd() * 6.28;
          const x1 = Math.max(.5, Math.min(W - .5, h.x + h.fx * d + Math.cos(t) * r)), y1 = Math.max(.5, Math.min(H - .5, h.y + h.fy * d + Math.sin(t) * r));
          this.lobs.push({ id: this.nid++, x0: h.x, y0: h.y, x: h.x, y: h.y, x1, y1, t: 0, T: a.time + i * .07, a, dmg: dm, team: h.team, src: h });
        }
        this.ev('lob', { h, a }); break;
      }
      case 'cone': {
        this.ev('cone', { h, a, x: h.x, y: h.y, ang });
        const cosA = Math.cos(Math.min(180, a.arc / 2 + 8) * D2);
        for (const f of this.foes(h.team)) {
          const dx = f.x - h.x, dy = f.y - h.y, d = Math.hypot(dx, dy); if (d > a.range + R || !this.los(h.x, h.y, f.x, f.y)) continue;
          if (d > .7 && (dx * h.fx + dy * h.fy) / d < cosA) continue;
          this.hurt(f, dm, h, { ...a, kx: dx, ky: dy });
        }
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (this.grid[y * W + x] === T.CRATE) {
          const dx = x + .5 - h.x, dy = y + .5 - h.y, d = Math.hypot(dx, dy); if (d < a.range + .3 && (dx * h.fx + dy * h.fy) / d > cosA) this.hitCrate(x, y, dm);
        }
        break;
      }
      case 'ring': {
        this.ev('ring', { h, a, x: h.x, y: h.y });
        for (const f of this.foes(h.team)) { const dx = f.x - h.x, dy = f.y - h.y; if (Math.hypot(dx, dy) < a.radius + R) this.hurt(f, dm, h, { ...a, kx: dx, ky: dy }); }
        this.blastCrates(h.x, h.y, a.radius, dm); break;
      }
      case 'dash': h.dash = { x: h.fx, y: h.fy, left: a.dist, v: a.fast ? 20 : 14, dmg: dm, knock: a.knock, hit: new Set(), trail: a.trail }; h.roll = 0; this.ev('dash', { h }); break;
      case 'blink': { const [x1, y1] = this.landing(h, h.fx, h.fy, a.dist); h.air = { x0: h.x, y0: h.y, x1, y1, t: 0, T: .34, h: 1.2 }; this.ev('dash', { h }); break; }
      case 'pool': this.pools.push({ x: h.x, y: h.y, r: a.radius, t: a.dur, T: a.dur, dps: a.dps, heal: a.heal, slow: a.slow, team: h.team, src: h, col: a.col }); this.ev('ring', { h, a: { radius: a.radius, col: a.col }, x: h.x, y: h.y }); break;
      case 'heal': this.ev('healwave', { h, r: a.radius }); for (const o of this.mates(h, a.radius)) this.mend(o, a.amt, h); break;
      case 'shield': for (const o of a.radius ? this.mates(h, a.radius) : [h]) { o.shield = a.amt; o.shieldT = a.dur; } this.ev('healwave', { h, r: a.radius || 1.5, col: '#cfe6ee' }); break;
      case 'thorns': h.thorns = a.dur; break;
      case 'stealth': h.stealth = a.dur; this.ev('poof', { x: h.x, y: h.y, col: h.def.col }); break;
      case 'speed': for (const o of a.radius ? this.mates(h, a.radius) : [h]) { o.haste = a.dur; o.hasteMul = a.mul; } break;
      case 'reveal': for (const o of this.heroes) if (o.team !== h.team) o.reveal = a.dur; break;
      case 'turret': {
        const [x, y] = this.landing(h, h.fx, h.fy, 1.2);
        this.turrets = this.turrets.filter(t => t.src !== h); this.turrets.push({ id: this.nid++, turret: true, x, y, hp: a.hp, max: a.hp, t: a.dur, cd: .4, a, team: h.team, src: h, alive: true, def: h.def }); this.ev('poof', { x, y, col: a.col }); break;
      }
      case 'pull': {
        this.ev('ring', { h, a: { ...a, inward: true }, x: h.x, y: h.y });
        for (const f of this.foes(h.team)) { const dx = h.x - f.x, dy = h.y - f.y, d = Math.hypot(dx, dy); if (d < a.radius + R) this.hurt(f, dm, h, { stun: a.stun, knock: Math.min(a.force, d - .8), kx: dx, ky: dy }); }
        break;
      }
    }
  }
  mates(h, r) { return this.heroes.filter(o => o.alive && o.team === h.team && Math.hypot(o.x - h.x, o.y - h.y) <= r); }
  mend(o, amt, by) {
    const d = Math.min(amt, o.max - o.hp); if (d <= 0) return; o.hp += d;
    if (by) { by.heal += d; by.sp = Math.min(1, by.sp + d * .5 / SP_NEED); }
    if (d > 2) this.ev('heal', { h: o, n: d });
  }
  hurt(t, amt, src, o = {}) {
    if (!t.alive || this.over) return;
    if (t.turret) { t.hp -= amt; this.ev('hit', { x: t.x, y: t.y, h: t, n: amt, col: t.a.col, src }); if (t.hp <= 0) { t.alive = false; this.ev('poof', { x: t.x, y: t.y, col: t.a.col, big: true }); } return; }
    if (t.inv > 0 || t.air) return;
    if (t.roll > 0) amt *= .4;
    if (t.thorns > 0 && src && !src.turret && src.alive && !o.thorn && !o.quiet) { amt *= .6; this.hurt(src, amt * .5, t, { thorn: true }); }
    if (t.shield > 0) { const s = Math.min(t.shield, amt); t.shield -= s; amt -= s; }
    const real = Math.min(amt, t.hp); t.hp -= amt; t.lastHurt = 0; t.by = src;
    if (src && src !== t && !src.turret) { src.dmg += real; src.sp = Math.min(1, src.sp + real / SP_NEED); }
    if (!o.quiet) {
      if (o.slow) t.slow = Math.max(t.slow, o.slow); if (o.stun) t.stun = Math.max(t.stun, o.stun); if (o.root) t.root = Math.max(t.root, o.root);
      if (o.poison) { t.burn = Math.max(t.burn, o.poison); t.burnBy = src; }
      if (o.knock > 0) { const l = Math.hypot(o.kx, o.ky) || 1; this.move(t, o.kx / l * o.knock, o.ky / l * o.knock); if (t.dash) t.dash = null; }
      this.ev('hit', { x: t.x, y: t.y, h: t, n: amt, col: t.def.col, src });
    }
    // Knete bröckelt ab: Treffer schlagen Klumpen los, die jeder einsammeln darf
    t.owe += real; while (t.owe >= 14) { t.owe -= 14; this.spill(t.x, t.y, t.def.col); }
    if (t.hp <= 0) this.kill(t, src);
  }
  spill(x, y, col, big) {
    const a = this.rnd() * 6.28, r = .9 + this.rnd() * 1.1, [nx, ny] = this.freeNear(Math.max(.5, Math.min(W - .5, x + Math.cos(a) * r)), Math.max(.5, Math.min(H - .5, y + Math.sin(a) * r)));
    if (this.clumps.length > 70) this.clumps.shift();
    this.clumps.push({ id: this.nid++, x0: x, y0: y, x: nx, y: ny, t: 0, life: big ? 60 : CLUMP_LIFE, col, big: !!big });
  }
  kill(t, src) {
    t.alive = false; t.hp = 0; t.deaths++; t.resp = this.flags || this.duck ? 5.5 : 4; t.dash = null; t.burn = t.shield = t.stealth = 0; t.sp *= .6;
    const k = src && src.def && !src.turret && src !== t ? src : null;
    if (k) { k.kills++; k.sp = Math.min(1, k.sp + .15); }
    for (let i = 0; i < 4; i++) this.spill(t.x, t.y, t.def.col);
    this.ev('ko', { h: t, by: k });
    if (t.flag) this.dropFlag(t);
    if (this.bugs) { for (let i = 0; i < t.carry; i++) { const [x, y] = this.freeNear(Math.max(.5, Math.min(W - .5, t.x + (this.rnd() - .5) * 2.4)), Math.max(.5, Math.min(H - .5, t.y + (this.rnd() - .5) * 2.4))); this.bugs.push({ id: this.nid++, x, y }); } t.carry = 0; }
    if (this.mode.id === 'rauferei') { const team = k ? k.team : 1 - t.team; if (++this.score[team] >= this.mode.goal) this.finish(team); }
    if (this.mode.id === 'klumpen') { const n = this.heroes.filter(h => h.alive).length; t.place = n + 1; if (n <= 1) { const w = this.heroes.find(h => h.alive); if (w) w.place = 1; this.finish(w ? w.team : t.team); } }
  }
  respawn(h) {
    const [x, y] = teamSpawn(h.team, h.i % 4);
    Object.assign(h, { x, y, vx: 0, vy: 0, hp: h.max, en: 1, alive: true, inv: 1.6, slow: 0, stun: 0, root: 0, thorns: 0, haste: 0, roll: 0, air: null, z: 0, lastHurt: 9 }); h.ai = {}; this.ev('spawn', { h });
  }
  hitCrate(x, y, d) {
    const k = y * W + x; if (this.grid[k] !== T.CRATE) return; const hp = (this.crateHp[k] ?? 40) - d; this.crateHp[k] = hp;
    if (hp > 0) { this.ev('crate', { x, y }); return; }
    this.grid[k] = T.FREE; this.gridV++; this.ev('smash', { x, y }); if (this.rnd() < .5) this.spill(x + .5, y + .5, '#e8d2a0', !this.mode.team && this.rnd() < .5);
  }
  blastCrates(x, y, r, d) { for (let ty = Math.max(0, (y - r) | 0); ty <= Math.min(H - 1, y + r); ty++) for (let tx = Math.max(0, (x - r) | 0); tx <= Math.min(W - 1, x + r); tx++) if (Math.hypot(tx + .5 - x, ty + .5 - y) < r + .3) this.hitCrate(tx, ty, d); }
  // ---------- Geschosse, Pfützen, Klumpen ----------
  stepFx(dt) {
    for (const s of this.shots) {
      const a = s.a, v = Math.hypot(s.vx, s.vy);
      if (a.homing) {
        let b = null, bd = 5; for (const f of this.foes(s.team)) { if (f.def && !f.turret && !this.sees(s.src, f)) continue; const d = Math.hypot(f.x - s.x, f.y - s.y); if (d < bd) { bd = d; b = f; } }
        if (b) { const c = Math.atan2(s.vy, s.vx), w = Math.atan2(b.y - s.y, b.x - s.x); let e = ((w - c + 9.4248) % 6.2832) - 3.1416; e = Math.max(-a.homing * dt, Math.min(a.homing * dt, e)); s.vx = Math.cos(c + e) * v; s.vy = Math.sin(c + e) * v; }
      }
      if (s.back) { const dx = s.src.x - s.x, dy = s.src.y - s.y, d = Math.hypot(dx, dy); if (d < .5 || !s.src.alive) { s.dead = true; continue; } s.vx = dx / d * a.speed * 1.15; s.vy = dy / d * a.speed * 1.15; }
      const ox = s.x, oy = s.y; s.x += s.vx * dt; s.y += s.vy * dt; s.dist += v * dt;
      if (!s.back && this.solidAt(s.x, s.y)) {
        if (this.at(s.x, s.y) === T.CRATE && s.x > 0 && s.y > 0) this.hitCrate(s.x | 0, s.y | 0, s.dmg);
        if (s.b > 0) { s.b--; const hx = this.solidAt(s.x, oy), hy = this.solidAt(ox, s.y); if (hx || !hy) s.vx *= -1; if (hy || !hx) s.vy *= -1; s.x = ox; s.y = oy; s.hit.clear(); this.ev('bounce', { x: ox, y: oy }); }
        else if (a.boomerang) { s.back = true; s.hit.clear(); s.x = ox; s.y = oy; }
        else { s.dead = true; this.ev('splat', { x: ox, y: oy, col: a.col }); continue; }
      }
      if (s.dist > a.range) { if (a.boomerang && !s.back) { s.back = true; s.hit.clear(); } else if (!s.back || s.dist > a.range * 4) { s.dead = true; this.ev('splat', { x: s.x, y: s.y, col: a.col, soft: true }); continue; } }
      for (const f of this.foes(s.team)) {
        if (s.hit.has(f) || Math.hypot(f.x - s.x, f.y - s.y) > R + a.size + (f.turret ? .1 : 0)) continue;
        s.hit.add(f); let kx = s.vx, ky = s.vy, kn = a.knock;
        if (a.pullTo) { kx = s.src.x - f.x; ky = s.src.y - f.y; kn = Math.max(0, Math.hypot(kx, ky) - a.pullTo); }
        this.hurt(f, s.dmg + (a.far ? a.far * Math.min(1, s.dist / a.range) : 0), s.src, { ...a, knock: kn, kx, ky });
        if (!a.pierce) { s.dead = true; this.ev('splat', { x: s.x, y: s.y, col: a.col }); break; }
      }
      if (a.heal && !s.dead) for (const o of this.heroes) if (o.alive && o !== s.src && o.team === s.team && !s.hit.has(o) && Math.hypot(o.x - s.x, o.y - s.y) < R + a.size + .1) { s.hit.add(o); this.mend(o, a.heal, s.src); }
    }
    this.shots = this.shots.filter(s => !s.dead);
    for (const l of this.lobs) {
      l.t += dt; const k = Math.min(1, l.t / l.T), a = l.a; l.x = l.x0 + (l.x1 - l.x0) * k; l.y = l.y0 + (l.y1 - l.y0) * k; if (k < 1) continue; l.dead = true;
      this.ev('boom', { x: l.x1, y: l.y1, r: a.radius, col: a.col });
      for (const f of this.foes(l.team)) { const dx = f.x - l.x1, dy = f.y - l.y1, d = Math.hypot(dx, dy); if (d < a.radius + R * .7) this.hurt(f, l.dmg, l.src, { ...a, knock: a.pull ? Math.min(a.pull, d) : a.knock, kx: a.pull ? -dx : dx, ky: a.pull ? -dy : dy }); }
      this.blastCrates(l.x1, l.y1, a.radius, l.dmg);
      if (a.pool) this.pools.push({ x: l.x1, y: l.y1, r: a.radius, t: a.pool.dur, T: a.pool.dur, dps: a.pool.dps, slow: a.pool.slow, team: l.team, src: l.src, col: a.col });
    }
    this.lobs = this.lobs.filter(l => !l.dead);
    for (const p of this.pools) {
      p.t -= dt; p.tick = (p.tick || 0) - dt; if (p.tick > 0) continue; p.tick = .25;
      if (p.dps || p.slow) for (const f of this.foes(p.team)) if (Math.hypot(f.x - p.x, f.y - p.y) < p.r + .2) this.hurt(f, (p.dps || 0) * .25, p.src, { slow: p.slow });
      if (p.heal) for (const o of this.heroes) if (o.alive && o.team === p.team && Math.hypot(o.x - p.x, o.y - p.y) < p.r + .2) this.mend(o, p.heal * .25, p.src);
    }
    this.pools = this.pools.filter(p => p.t > 0);
    for (const t of this.turrets) {
      t.t -= dt; t.cd -= dt; if (t.t <= 0) t.alive = false; if (!t.alive || t.cd > 0) continue; t.cd = t.a.rate;
      if (t.a.heal) { for (const o of this.heroes) if (o.alive && o.team === t.team && Math.hypot(o.x - t.x, o.y - t.y) < t.a.range) this.mend(o, t.a.heal, t.src); this.ev('healwave', { h: t, r: t.a.range }); continue; }
      let b = null, bd = t.a.range; for (const f of this.foes(t.team)) { const d = Math.hypot(f.x - t.x, f.y - t.y); if (d < bd && (f.turret || this.sees(t, f)) && this.los(t.x, t.y, f.x, f.y)) { bd = d; b = f; } }
      if (b) { const an = Math.atan2(b.y - t.y, b.x - t.x); t.ang = an; this.shots.push({ id: this.nid++, x: t.x, y: t.y, vx: Math.cos(an) * 11, vy: Math.sin(an) * 11, a: { range: t.a.range + 1, size: .16, kind: 'bolt', col: t.a.col, speed: 11 }, dmg: t.a.dmg, team: t.team, src: t.src, dist: 0, hit: new Set(), b: 0 }); this.ev('shoot', { h: t, a: { kind: 'bolt' } }); }
    }
    this.turrets = this.turrets.filter(t => t.alive);
    for (const c of this.clumps) {
      c.t += dt; if (c.t < .4 || this.over) continue;
      for (const h of this.heroes) if (h.alive && !h.air && Math.hypot(h.x - c.x, h.y - c.y) < .85) {
        c.life = 0; h.sp = Math.min(1, h.sp + .05); this.ev('pick', { h, col: c.col, x: c.x, y: c.y });
        if (c.big) { h.max += 14; h.hp += 14; h.size = Math.min(1.35, h.size + .05); this.ev('grow', { h }); } else this.mend(h, CLUMP_HP + 3, null); break;
      }
    }
    this.clumps = this.clumps.filter(c => c.t < c.life);
  }
  // ---------- Modi ----------
  dropFlag(h) { const f = this.flags.find(f => f.by === h); h.flag = false; if (f) { f.by = null; f.x = h.x; f.y = h.y; f.t = 12; this.ev('flagdrop', { team: f.team }); } }
  zoneD(x, y) { return Math.hypot((x - 20) / 1.45, y - 12); }
  stepMode(dt) {
    const hs = this.heroes, m = this.mode.id, near = (x, y, r, t) => hs.filter(h => h.alive && h.team === t && Math.hypot(h.x - x, h.y - y) < r);
    if (this.over) return;
    if (m === 'klumpen') {
      const z = this.zone, k = Math.max(0, Math.min(1, (this.time - 20) / 120)); z.r = 18 - 16.2 * k; z.dps = 6 + 12 * k;
      for (const h of hs) if (h.alive && this.zoneD(h.x, h.y) > z.r) { this.hurt(h, z.dps * dt, h.by && h.by.alive && h.lastHurt < 3 ? h.by : null, { quiet: true }); h.hot = .3; if (this.over) return; } else h.hot = 0;
      this.score = [hs.filter(h => h.alive).length, 0];
    }
    if (m === 'kissen') {
      const c = this.cushion; if ((c.t -= dt) <= 0) { c.i = (c.i + 1) % 3; [c.x, c.y] = CUSHIONS[c.i]; c.t = 35; this.ev('cushion', {}); }
      const a = near(c.x, c.y, c.r, 0).length, b = near(c.x, c.y, c.r, 1).length, o = c.own; c.own = a && !b ? 0 : b && !a ? 1 : a && b ? 2 : -1;
      if (c.own !== o && c.own >= 0 && c.own < 2) this.ev('own', { team: c.own });
      if (c.own === 0 || c.own === 1) { this.score[c.own] += dt; if (this.score[c.own] >= this.mode.goal) this.finish(c.own); }
    }
    if (m === 'faehnchen') for (const f of this.flags) {
      if (f.by) {
        f.x = f.by.x; f.y = f.by.y; const [bx, by] = BASE[f.by.team];
        if (Math.hypot(f.x - bx, f.y - by) < 1.7) { const h = f.by; h.flag = false; h.sp = Math.min(1, h.sp + .4); this.score[h.team]++; Object.assign(f, { by: null, home: true, x: BASE[f.team][0], y: BASE[f.team][1] }); this.ev('capture', { h, team: h.team }); if (this.score[h.team] >= this.mode.goal) return this.finish(h.team); }
        continue;
      }
      for (const h of hs) if (h.alive && !h.air && Math.hypot(h.x - f.x, h.y - f.y) < 1) {
        if (h.team !== f.team) { if (h.flag) continue; f.by = h; f.home = false; h.flag = true; this.ev('flagtake', { h, team: f.team }); break; }
        if (!f.home) { f.home = true; [f.x, f.y] = BASE[f.team]; this.ev('flagback', { team: f.team }); break; }
      }
      if (!f.home && !f.by && (f.t -= dt) <= 0) { f.home = true; [f.x, f.y] = BASE[f.team]; this.ev('flagback', { team: f.team }); }
    }
    if (m === 'gluehwurm') {
      if ((this.bugT -= dt) <= 0 && this.bugs.length < 12) { this.bugT = 1.5; const [x, y] = this.freeNear(14 + this.rnd() * 12, 3 + this.rnd() * 18); this.bugs.push({ id: this.nid++, x, y }); }
      this.bugs = this.bugs.filter(b => { for (const h of hs) if (h.alive && !h.air && h.carry < 5 && Math.hypot(h.x - b.x, h.y - b.y) < .8) { h.carry++; this.ev('bug', { h }); return false; } return true; });
      for (const h of hs) if (h.alive && h.carry && Math.hypot(h.x - BASE[h.team][0], h.y - BASE[h.team][1]) < 1.9) { this.score[h.team] += h.carry; h.sp = Math.min(1, h.sp + .06 * h.carry); this.ev('deliver', { h, n: h.carry, team: h.team }); h.carry = 0; if (this.score[h.team] >= this.mode.goal) return this.finish(h.team); }
    }
    if (m === 'ente') {
      const d = this.duck, a = near(d.x, d.y, 2.6, 0).length, b = near(d.x, d.y, 2.6, 1).length, n = a - b; d.mv = 0;
      if (n) { d.mv = Math.sign(n) * (.62 + .16 * Math.min(3, Math.abs(n))) * (a && b ? .5 : 1); d.s = Math.max(0, Math.min(d.len, d.s + d.mv * dt)); }
      let i = 1; while (i < d.L.length - 1 && d.L[i] < d.s) i++; const k = (d.s - d.L[i - 1]) / ((d.L[i] - d.L[i - 1]) || 1), p = d.pts[i - 1], q = d.pts[i]; const ox = d.x; d.x = p[0] + (q[0] - p[0]) * k; d.y = p[1] + (q[1] - p[1]) * k; if (Math.abs(d.x - ox) > 1e-4) d.dir = Math.sign(d.x - ox);
      const pr = (d.s / d.len - .5) * 200; this.score = [Math.max(this.score[0], pr), Math.max(this.score[1], -pr)];
      if (d.s >= d.len) this.finish(0); else if (d.s <= 0) this.finish(1);
    }
  }
  finishByTime() {
    if (this.mode.id === 'klumpen') { const al = this.heroes.filter(h => h.alive).sort((a, b) => b.hp / b.max - a.hp / a.max); al.forEach((h, i) => h.place = i + 1); return this.finish(al[0].team); }
    let [a, b] = this.score; if (this.mode.id === 'ente') { a = this.duck.s; b = this.duck.len - this.duck.s; }
    this.finish(Math.abs(a - b) < .5 ? -1 : a > b ? 0 : 1);
  }
  finish(team) { if (this.over) return; this.over = { team }; this.ev('over', { team }); }
}
