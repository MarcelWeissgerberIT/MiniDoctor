// Der Nachtgießer, Endboss auf Sohle 12: drei Phasen, Schmelzgüsse, Feuerfächer, am Ende die Nacht.
import { isFloor, worldToCell } from './dungeon.js';

const TAU = Math.PI * 2;
const rnd = (a, b) => a + Math.random() * (b - a);
const angDiff = (a, b) => { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
const FIRE = 0xff7a20;
const phaseOf = (e) => { const k = e.hp / e.maxHp; return k > 0.66 ? 1 : k > 0.33 ? 2 : 3; };

function pick(phase, d) {
  const list = [['smash', d < 5 ? 5 : 0], ['pour', d > 3 ? 3 : 1.5], ['breath', d > 4 ? 3 : 1], ['toll', phase === 1 ? 1 : 2]];
  if (phase > 1) list.push(['charge', d > 6 ? 3 : 0.5]);
  if (phase > 2) list.push(['rain', 2.5]);
  let r = Math.random() * list.reduce((s, l) => s + l[1], 0);
  return list.find((l) => (r -= l[1]) <= 0)?.[0] || 'pour';
}

// Eine Linie aus Güssen, die nacheinander aufplatzen und als Schmelze liegen bleiben
function pour(g, e, a, delay) {
  for (let i = 0; i < 7; i++) {
    const r = 2.8 + i * 2.1, x = e.x + Math.cos(a) * r, y = e.y + Math.sin(a) * r;
    if (!isFloor(g.level, worldToCell(x), worldToCell(y))) break;
    const t = delay + i * 0.12;
    g.fx.warn(x, y, 1.3, t, 0xff5a18);
    g.zones.push({ t, x, y, once: () => {
      g.fx.burst(x, 0.4, y, 0xff8a28, 14, 7, 0.32, 0.6);
      g.audio.play('pour', { vol: 0.8, gap: 0.22, pan: (x - g.hero.x) / 9 });
      if (Math.hypot(g.hero.x - x, g.hero.y - y) < 1.5) g.hurtHero(e.dmg * 0.8, x, y, 5);
      g.addLava(x, y, 1.3, 2.6, e.dmg * 0.24);
    } });
  }
}

export function finalBrain(g, e, dt, dx, dy, d) {
  const h = g.hero, A = e.actor, phase = phaseOf(e);
  e.light.x = e.x + Math.cos(e.face) * 1.2; e.light.y = e.y + Math.sin(e.face) * 1.2;
  if (!g.bossSeen) {
    g.bossSeen = true; e.state = 'intro'; e.t = 0; e.phase = 1;
    A.play('taunt', { once: true, duration: 4, fade: 0.2 });
    g.audio.play('furnace'); g.audio.playMusic('music_final');
    g.audio.voice('vo_final').then((s) => s && g.hud.subtitle('„Ich goss die Glocke. Ich trank eure Feuer. Komm näher, letzte Glut.“', s + 0.6));
    g.hud.banner(e.name, g.depth === 12 ? 'Er trägt alle Feuer des Tals in sich' : 'Er ist nicht ganz verglüht'); g.shake = 1;
  }
  g.hud.boss(e);
  if (Math.random() < dt * 16) g.fx.ember(e.x, e.h * 0.62, e.y, 0.9);
  const face = (k) => { e.face += angDiff(Math.atan2(dy, dx), e.face) * Math.min(1, dt * k); };
  if (e.state === 'intro') { face(3); if (e.t > 3.6) { e.state = 'chase'; e.cdT = 0.3; } return [0, 0]; }
  if (h.dead) { A.play('idle'); return [0, 0]; }
  if (e.state === 'wind') {
    if (e.move === 'smash' && e.t / e.dur < 0.5) face(4);
    if (e.t >= e.dur) { e.state = 'recover'; e.t = 0; e.rec = 0.6; strike(g, e, phase); }
    return [0, 0];
  }
  if (e.state === 'charge') {
    g.fx.burst(e.x, 0.2, e.y, FIRE, 2, 3, 0.28, 0.5);
    if ((e.drip = (e.drip || 0) - dt) <= 0) { e.drip = 0.16; g.addLava(e.x, e.y, 1.2, 2.2, e.dmg * 0.24); }
    if (d < e.r + h.r + 0.7 && !e.hitDone) { e.hitDone = true; g.hurtHero(e.dmg, e.x, e.y, 12); }
    if (e.t > e.dur) { e.state = 'recover'; e.t = 0; e.rec = 0.95; g.shake = Math.max(g.shake, 0.5); g.audio.play('slam', { rate: 0.95, vol: 0.8 }); }
    return [Math.cos(e.face) * 12, Math.sin(e.face) * 12];
  }
  if (e.state === 'recover') { if (e.t > e.rec) { e.state = 'chase'; e.cdT = [0, 0.95, 0.75, 0.5][phase] * rnd(0.75, 1.2); } return [0, 0]; }

  if (phase > e.phase) { // Phasenwechsel: geraubte Flammen brechen frei und stärken die Heldin
    e.phase = phase; e.state = 'wind'; e.t = 0; g.shake = 0.9;
    g.dropFlask(e.x, e.y); g.heal(g.st.maxHp * 0.3); h.energy = g.st.maxEnergy;
    g.fx.ring(h.x, h.y, 3.4, 0.7, 0xff9a40); g.fx.burst(e.x, e.h * 0.55, e.y, 0xffa040, 60, 9, 0.34, 1.1);
    g.audio.play('furnace');
    if (phase === 2) {
      e.move = 'summon'; e.dur = 1.3; A.swing('cast', e.dur, [0.45, 0.66, 0.85], 0.12);
      g.hud.banner('Geraubte Feuer brechen frei', 'Sie heilen dich');
    } else {
      e.move = 'night'; e.dur = 2.2; A.play('taunt', { once: true, duration: 2.3, from: 0.05, to: 0.7, fade: 0.15 });
      g.nightTo = 1; h.buff = { id: 'zorn', t: 40 }; g.refresh();
      g.hud.banner('Die letzte Nacht', 'Deine Glut wehrt sich: +40 % Schaden');
      g.audio.voice('vo_final2').then((s) => s && g.hud.subtitle('„Dann soll es Nacht sein. Für immer!“', s + 0.6));
      A.u.uTint.value.set(FIRE).multiplyScalar(0.4);
    }
    return [0, 0];
  }
  if (e.cdT <= 0) {
    let move = pick(phase, d);
    if (move === e.move && move !== 'smash') move = pick(phase, d); // seltener zweimal dasselbe
    e.move = move; e.state = 'wind'; e.t = 0; e.face = Math.atan2(dy, dx);
    const q = [0, 1, 0.9, 0.8][phase];
    if (move === 'smash') {
      e.dur = 0.95 * q; A.swing('attack', e.dur, [0.2, 0.85, 1], 0.12);
      const k = Math.min(d, 3.1) / d; e.sx = e.x + dx * k; e.sy = e.y + dy * k;
      e.warnFx = g.fx.warn(e.sx, e.sy, 3.2, e.dur);
    } else if (move === 'pour') {
      e.dur = 1.0 * q; A.swing('slam', e.dur, [0.06, 0.56, 0.76], 0.12);
      for (const o of phase === 1 ? [0] : [-0.45, 0, 0.45]) pour(g, e, e.face + o, e.dur);
    } else if (move === 'breath') { e.dur = 0.95 * q; A.swing('cast', e.dur, [0.04, 0.25, 0.45], 0.12); g.audio.play('furnace', { vol: 0.6, rate: 1.3 }); }
    else if (move === 'toll') { e.dur = 1.15 * q; A.swing('slam', e.dur, [0.06, 0.56, 0.76], 0.12); }
    else if (move === 'charge') { e.dur = 0.8 * q; A.play('taunt', { once: true, duration: e.dur + 0.2, from: 0.1, to: 0.35, fade: 0.12 }); g.audio.play('furnace', { vol: 0.8, rate: 1.15 }); }
    else {
      e.dur = 1.1; A.swing('cast', e.dur, [0.04, 0.25, 0.45], 0.12);
      for (let i = 0; i < 8; i++) { const a = rnd(0, TAU), r = i % 4 ? rnd(1.8, 6) : 0.4; g.rain(h.x + Math.cos(a) * r, h.y + Math.sin(a) * r, 0.9 + i * 0.16, e.dmg * 0.7, FIRE); }
    }
    return [0, 0];
  }
  face(5);
  if (d > 3.2) { const s = e.speed * [0, 1, 1.2, 1.4][phase]; A.play('walk', { speed: 1.7 * [0, 1, 1.2, 1.4][phase], fade: 0.25 }); return [(dx / d) * s, (dy / d) * s]; }
  A.play('idle', { fade: 0.25 });
  return [0, 0];
}

function strike(g, e, phase) {
  const h = g.hero;
  if (e.move === 'smash') {
    e.warnFx = null;
    g.fx.ring(e.sx, e.sy, 3.9, 0.4, FIRE); g.fx.burst(e.sx, 0.2, e.sy, 0xffa050, 40, 8, 0.32, 0.6);
    g.audio.play('slam'); g.shake = Math.max(g.shake, 0.75); g.flashLight(e.sx, e.sy, 60);
    if (Math.hypot(h.x - e.sx, h.y - e.sy) < 3.35) g.hurtHero(e.dmg * 1.2, e.x, e.y, 9);
    g.addLava(e.sx, e.sy, 1.9, 3, e.dmg * 0.24);
  } else if (e.move === 'pour') { g.audio.play('slam', { rate: 0.85 }); g.shake = Math.max(g.shake, 0.5); }
  else if (e.move === 'breath') {
    const fan = (n, off) => { for (let i = 0; i < n; i++) g.shoot(false, e.x + Math.cos(e.face) * 1.6, e.y + Math.sin(e.face) * 1.6, e.face + off + (i - (n - 1) / 2) * 0.3, 7.6, e.dmg * 0.62, true); g.audio.play('lance', { rate: 0.7 }); };
    fan(phase === 1 ? 5 : 7, 0);
    if (phase > 1) g.zones.push({ t: 0.45, x: e.x, y: e.y, once: () => { if (!e.dead) fan(6, 0); } });
    g.shake = Math.max(g.shake, 0.4); g.flashLight(e.x, e.y, 60);
  } else if (e.move === 'toll') {
    g.audio.play('bell', { rate: 0.85 }); g.audio.play('slam', { rate: 0.8 }); g.shake = Math.max(g.shake, 0.7); g.flashLight(e.x, e.y, 70);
    for (let i = 0; i < (phase === 3 ? 2 : 1); i++) g.zones.push({ t: i * 0.65, x: e.x, y: e.y, once: () => g.zones.push({ wave: true, fiery: true, x: e.x, y: e.y, r: 1.5, dmg: e.dmg * 0.9, t: 9 }) });
  } else if (e.move === 'charge') { e.state = 'charge'; e.t = 0; e.dur = 0.72; e.hitDone = false; e.actor.play('walk', { speed: 5 }); }
  else if (e.move === 'summon') {
    ['husk', 'runner', 'husk', 'runner', 'spore'].forEach((type, i) => {
      const a = (i / 5) * TAU + 0.6, x = e.x + Math.cos(a) * 4.5, y = e.y + Math.sin(a) * 4.5;
      if (!isFloor(g.level, worldToCell(x), worldToCell(y))) return;
      g.spawn(type, x, y, false, true).state = 'chase'; g.fx.burst(x, 0.5, y, FIRE, 26, 5, 0.3, 0.7);
    });
  }
}

// Sieg: Die Feuer steigen aus dem Wrack zum Schacht und weisen den Weg hinaus.
export function finalDown(g, e) {
  const h = g.hero;
  h.fin = Math.max(h.fin || 0, g.depth);
  delete h.tries[g.depth];
  g.nightTo = 0; e.light.power = 0;
  g.audio.playMusic(null); g.audio.stopVoice(); g.hud.subtitle('', 0);
  g.audio.play('shatter', { vary: 0 }); g.audio.play('bell', { rate: 0.6 });
  g.shake = 1.5; g.stop = 0.5; g.flashLight(e.x, e.y, 120);
  g.hud.boss(null);
  g.zones = g.zones.filter((z) => z.fire);
  for (const s of g.shots) if (!s.mine) s.t = 0;
  for (const o of [...g.enemies]) if (o !== e && !o.dead) g.kill(o);
  g.openExit(true);
  g.release = { x: e.x, y: e.y, t: 0 };
  g.dropFlask(h.x + 1, h.y);
  g.save();
  const lv = g.level;
  setTimeout(() => {
    if (!g.running || g.level !== lv || h.dead) return;
    g.hud.banner(`${e.name} ist gefallen`, h.won ? 'Der Schacht führt noch tiefer' : 'Sammle deine Beute und folge den Feuern');
    g.audio.playMusic('music_title');
  }, 2800);
}
export function updateRelease(g, dt) {
  const r = g.release;
  if (!r) return;
  r.t += dt;
  const E = g.exit, dx = E.x - r.x, dy = E.y - r.y, n = Math.min(3, Math.floor(dt * 70 + Math.random()));
  for (let i = 0; i < n; i++) {
    const k = Math.random(), a = k * 9 + g.time * 1.6, w = Math.sin(k * Math.PI) * 1.7;
    if (k < Math.min(1, r.t / 3)) g.fx.spark(r.x + dx * k + Math.cos(a) * w, 0.6 + Math.sin(k * Math.PI) * 2.2, r.y + dy * k + Math.sin(a) * w, dx * 0.12, 0.5, dy * 0.12, rnd(0.2, 0.42), rnd(0.7, 1.3), 1.6, 0.62, 0.16, 0, 0);
    if (r.t > 2.5) { const b = rnd(0, TAU); g.fx.spark(E.x + Math.cos(b) * 0.9, 0.2, E.y + Math.sin(b) * 0.9, -Math.sin(b) * 2, rnd(4, 8), Math.cos(b) * 2, rnd(0.2, 0.4), rnd(0.8, 1.4), 1.7, 0.7, 0.2, 0, 0); }
  }
}
