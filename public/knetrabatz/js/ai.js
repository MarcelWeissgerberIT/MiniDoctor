import { W, H, T, BASE, solid } from './maps.js';

// Schwierigkeit: Streuung beim Zielen (rad), Denkpause (s), Ausweichneigung, Feuerfreude
export const SKILLS = [
  { name: 'Weiche Knete', err: .3, think: .42, dodge: .1, fire: .5 },
  { name: 'Feste Knete', err: .15, think: .25, dodge: .35, fire: .8 },
  { name: 'Gebrannter Ton', err: .06, think: .14, dodge: .75, fire: 1 },
];
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

function objective(h, g) {
  const m = g.mode.id, role = h.i % 4, foe = 1 - h.team;
  switch (m) {
    case 'kissen': { const c = g.cushion, a = h.i * 2.4; return { x: c.x + Math.cos(a), y: c.y + Math.sin(a), pull: .8 }; }
    case 'ente': { const d = g.duck, a = h.i * 1.7; return { x: d.x + Math.cos(a) * 1.3, y: d.y + Math.sin(a) * 1.3, pull: .8 }; }
    case 'faehnchen': {
      if (h.flag) return { x: BASE[h.team][0], y: BASE[h.team][1], pull: 1 };
      const own = g.flags[h.team], en = g.flags[foe];
      if (own.by && (role >= 2 || dist(h, own.by) < 8)) return { x: own.by.x, y: own.by.y, pull: .7 };
      if (!own.home && !own.by && dist(h, own) < 12) return { x: own.x, y: own.y, pull: .9 };
      if (role === 3 && own.home && g.time % 60 < 30) return { x: BASE[h.team][0] + (h.team ? -4 : 4), y: 12 + Math.sin(g.time * .4) * 4, pull: .3 };
      if (en.by) return { x: en.by.x, y: en.by.y, pull: .5 };
      return { x: en.x, y: en.y, pull: role < 2 ? .96 : .8 };
    }
    case 'gluehwurm': {
      const risk = h.hp / h.max < .5 ? 2 : 4;
      if (h.carry >= risk || (h.carry && g.left < 15)) return { x: BASE[h.team][0], y: BASE[h.team][1], pull: .95 };
      let b = null, bd = 1e9; for (const q of g.bugs) { const d = dist(h, q) + ((q.id * 7 + h.i * 13) % 5); if (d < bd) { bd = d; b = q; } }
      return b ? { x: b.x, y: b.y, pull: .7 } : { x: 20, y: 12, pull: .3 };
    }
    case 'klumpen': { const a = h.i * .785 + g.time * .03, r = Math.max(.5, g.zone.r * .55); return { x: 20 + Math.cos(a) * r * 1.45, y: 12 + Math.sin(a) * r, pull: g.zoneD(h.x, h.y) > g.zone.r - 1.2 ? 1 : .15 }; }
  }
  // Rauferei: gemeinsam vorrücken
  const lane = [5, 10, 14, 19][role]; return { x: 20 + Math.sin(g.time * .15 + h.i) * 5 + (h.team ? -2 : 2), y: lane, pull: .2 };
}

export function think(h, g, dt) {
  const S = SKILLS[h.skill], A = h.ai, I = h.in, rnd = g.rnd;
  A.t = (A.t ?? rnd() * S.think) - dt; A.st = (A.st ?? 0) + dt;
  if (A.st > .8) { A.stuck = Math.hypot(h.x - (A.lx ?? -9), h.y - (A.ly ?? -9)) < .25 && A.want ? .5 : 0; A.lx = h.x; A.ly = h.y; A.st = 0; A.sdir = (rnd() - .5) * 6.28; }
  if (A.t <= 0) { A.t = S.think * (.7 + rnd() * .6); decide(h, g, S, A, rnd); }
  // Ausführen: Zielen ist weich, Laufen folgt dem Wegfeld
  const tg = A.target && A.target.alive && (A.target.turret || g.sees(h, A.target)) ? A.target : null;
  I.fire = false; let mx = 0, my = 0;
  if (tg) {
    const d = dist(h, tg), a0 = h.def.atk.acts[0], fl = a0.t === 'shot' ? d / a0.speed : a0.t === 'lob' ? a0.time : 0, lead = Math.min(fl, .9) * (h.skill ? 1 : .4);
    const tx = tg.x + (tg.vx || 0) * lead, ty = tg.y + (tg.vy || 0) * lead, an = Math.atan2(ty - h.y, tx - h.x) + (A.err || 0);
    I.ax = Math.cos(an); I.ay = Math.sin(an); I.d = Math.hypot(tx - h.x, ty - h.y);
    const lobby = a0.t === 'lob' || a0.t === 'ring', reachOk = d < h.reach * (a0.t === 'shot' ? .95 : 1) + .3;
    if (reachOk && (lobby || g.los(h.x, h.y, tg.x, tg.y)) && A.fire) I.fire = true;
  } else if (A.crate) { I.ax = A.crate[0] - h.x; I.ay = A.crate[1] - h.y; I.d = 1; I.fire = Math.hypot(I.ax, I.ay) < h.reach; }
  if (A.mode === 'fight' && tg) {
    const dx = tg.x - h.x, dy = tg.y - h.y, d = Math.hypot(dx, dy) || 1, k = d > A.keep + .4 ? 1 : d < A.keep - .5 ? -1 : 0;
    if (k > 0 && !g.los(h.x, h.y, tg.x, tg.y)) [mx, my] = toward(h, g, tg.x, tg.y, A);
    else { mx = dx / d * k - dy / d * A.strafe * .8; my = dy / d * k + dx / d * A.strafe * .8; }
  } else if (A.gx !== undefined) {
    if (Math.hypot(A.gx - h.x, A.gy - h.y) > .5) [mx, my] = toward(h, g, A.gx, A.gy, A);
    if (!tg && !A.crate && (mx || my)) { I.ax = mx; I.ay = my; }
  }
  if (A.dodge > 0) { A.dodge -= dt; mx = A.dx; my = A.dy; }
  if (A.stuck > 0) { A.stuck -= dt; mx = Math.cos(A.sdir); my = Math.sin(A.sdir); }
  // Hitze meiden
  if (g.zone && g.zoneD(h.x, h.y) > g.zone.r - .4) [mx, my] = toward(h, g, 20, 12, A);
  A.want = Math.hypot(mx, my) > .2; I.mx = mx; I.my = my;
}

function toward(h, g, x, y, A) {
  const [nx, ny] = g.next(h.x, h.y, x, y); let dx = nx - h.x, dy = ny - h.y;
  if ((nx | 0) === (h.x | 0) && (ny | 0) === (h.y | 0)) { dx = x - h.x; dy = y - h.y; }
  A.crate = g.at(nx, ny) === T.CRATE ? [nx, ny] : null;
  const l = Math.hypot(dx, dy) || 1; return [dx / l, dy / l];
}

function decide(h, g, S, A, rnd) {
  const foes = []; for (const f of g.foes(h.team)) { const d = dist(h, f); if (d < 13 && (f.turret || g.sees(h, f))) foes.push([d + f.hp * .025 + (f === A.target ? -1.2 : 0) + (f.flag || f.carry ? -3 : 0) + (f.turret ? 2 : 0), f, d]); }
  foes.sort((a, b) => a[0] - b[0]); const best = foes[0]; A.target = best ? best[1] : null; const td = best ? best[2] : 99;
  A.err = (rnd() + rnd() - 1) * S.err; A.fire = rnd() < S.fire && (h.en > .62 || td < h.reach * .7 || rnd() < .4); if (rnd() < .3 || !A.strafe) A.strafe = rnd() < .5 ? -1 : 1;
  const ranged = h.reach > 4; A.keep = ranged ? Math.min(h.reach * .72, 7) : h.reach * .55;
  const hpk = h.hp / h.max, ob = objective(h, g); A.mode = 'go'; [A.gx, A.gy] = g.freeNear(Math.max(.5, Math.min(W - .5, ob.x)), Math.max(.5, Math.min(H - .5, ob.y)));
  // Knete einsammeln
  if (hpk < .9 && ob.pull < 1) { let c = null, cd = hpk < .5 ? 6 : 3.5; for (const q of g.clumps) { const d = dist(h, q); if (d < cd && !(g.zone && g.zoneD(q.x, q.y) > g.zone.r)) { cd = d; c = q; } } if (c && td > 2.5) { A.gx = c.x; A.gy = c.y; react(h, g, S, A, rnd, td, hpk); return; } }
  if (best) {
    if (hpk < .3 && td < 7 && rnd() < .85 && ob.pull < 1) { // Rückzug
      let bx = h.x, by = h.y, bs = -1e9; for (let i = 0; i < 8; i++) { const a = i * .785, x = Math.max(1, Math.min(W - 1, h.x + Math.cos(a) * 5)), y = Math.max(1, Math.min(H - 1, h.y + Math.sin(a) * 5)); if (solid(g.at(x, y)) || (g.zone && g.zoneD(x, y) > g.zone.r - .5)) continue; let s = Math.min(...foes.map(f => Math.hypot(f[1].x - x, f[1].y - y))) * 2 + (g.at(x, y) === T.HIDE ? 2 : 0) - (g.mode.team ? Math.hypot(x - BASE[h.team][0], y - 12) * .15 : 0); if (s > bs) { bs = s; bx = x; by = y; } }
      A.gx = bx; A.gy = by;
    } else if (rnd() > ob.pull * .75 || td < A.keep * .8 || dist(h, { x: A.gx, y: A.gy }) < 2.2) {
      if (ob.pull < .95 && (td < h.reach + (g.zone && g.time < 45 ? 1.5 : 5))) { A.mode = 'fight'; if (ob.pull >= .7 && dist(h, { x: A.gx, y: A.gy }) < 2.4) A.keep = Math.min(A.keep, td); }
      else if (g.mode.id === 'rauferei' || (g.mode.id === 'klumpen' && g.time > 45)) { A.gx = best[1].x; A.gy = best[1].y; }
    }
  }
  react(h, g, S, A, rnd, td, hpk);
}

function react(h, g, S, A, rnd, td, hpk) {
  // Geschossen ausweichen
  if (rnd() < S.dodge) for (const s of g.shots) {
    if (s.team === h.team) continue; const dx = h.x - s.x, dy = h.y - s.y, v = Math.hypot(s.vx, s.vy), t = (dx * s.vx + dy * s.vy) / (v * v); if (t < 0 || t > .5) continue;
    const mx = s.x + s.vx * t - h.x, my = s.y + s.vy * t - h.y; if (Math.hypot(mx, my) > .75) continue;
    const side = -s.vy * mx + s.vx * my > 0 ? -1 : 1; A.dx = -s.vy / v * side; A.dy = s.vx / v * side; A.dodge = .3; if (h.rollCd <= 0 && rnd() < .35) h.in.roll = true; break;
  }
  if (rnd() < S.dodge) for (const l of g.lobs) if (l.team !== h.team && Math.hypot(l.x1 - h.x, l.y1 - h.y) < l.a.radius + .4) { const a = Math.atan2(h.y - l.y1, h.x - l.x1); A.dx = Math.cos(a); A.dy = Math.sin(a); A.dodge = .4; break; }
  if (h.rollCd <= 0 && ((hpk < .3 && td < 4) || (h.reach < 3 && td > 2.5 && td < 4.5)) && rnd() < .3 * S.fire) h.in.roll = true;
  if (h.sp >= 1 && rnd() < .35 + S.fire * .4) {
    const acts = h.def.sp.acts, k = acts[0].t; let go = false;
    if (acts.some(a => a.t === 'heal' || (a.t === 'pool' && a.heal) || a.t === 'turret' && a.heal)) go = g.mates(h, 4.5).reduce((s, o) => s + o.max - o.hp, 0) > 45;
    else if (k === 'shield') go = td < 5 && h.lastHurt < 2; else if (k === 'stealth') go = td < 9; else if (k === 'turret') go = td < 7; else if (k === 'reveal') go = td < 5;
    else { const r = Math.max(...acts.map(a => a.t === 'dash' || a.t === 'blink' ? a.dist : a.radius && a.t !== 'lob' ? a.radius : a.range || 0)); go = td < r * .85 && (k !== 'shot' && k !== 'cone' || (A.target && g.los(h.x, h.y, A.target.x, A.target.y))); if (k === 'blink' && hpk < .4 && td < 5) go = true; }
    h.in.sp = go;
  }
}
