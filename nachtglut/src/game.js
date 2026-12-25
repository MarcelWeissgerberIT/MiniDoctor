import * as THREE from 'three';
import { Actor } from './actor.js';
import { buildWorld, glowMap, themeOf } from './world.js';
import { Fx } from './fx.js';
import { Shaft, SHAFT } from './shaft.js';
import { props, tex, models } from './assets.js';
import { makeRng } from './rng.js';
import { generate, flood, lineOfSight, collide, worldToCell, cellToWorld, isFloor, isBossDepth, isFinalDepth, monsterTable } from './dungeon.js';
import { finalBrain, finalDown, updateRelease } from './final.js';
import { rollItem, starterAxe, heroStats, mitigate, xpForLevel, rollBoons, RARITY, salvageValue, upgradeCost, itemScore, MAX_PLUS } from './items.js';
import { MONSTERS, ELITE_NAMES, hpScale, dmgScale, bossEase, bossAdvice } from './monsters.js';

const TAU = Math.PI * 2;
const rnd = (a, b) => a + Math.random() * (b - a);
const angDiff = (a, b) => { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
const SKILLS = { lance: { cost: 14, cd: 0.7, level: 1 }, whirl: { cost: 26, cd: 2.2, level: 2 }, quake: { cost: 38, cd: 6, level: 4 }, roll: { cost: 0, cd: 1.0, level: 1 } };
const BAG = 20;
const WAVES = 3;
// Segen der Runensteine, für begrenzte Zeit
const BUFFS = {
  zorn: { name: 'Zorn', text: '+40 % Schaden', color: '#ff8a5a' },
  eile: { name: 'Eile', text: 'schneller laufen und zuschlagen', color: '#8ff0e0' },
  rinde: { name: 'Steinhaut', text: '45 % weniger Schaden', color: '#c9b8ff' },
};
const BUFF_TIME = 50;
// Angriffskette: Clip, Ausschnitt [Anfang, Treffer, Ende], Dauer, Trefferzeitpunkt (Anteil), Schaden, Bogen
const COMBO = [
  { clip: 'atk1', win: [0.16, 0.25, 0.37], dur: 0.42, hit: 0.42, mul: 1, arc: 2.3, dir: 1 },
  { clip: 'atk2', win: [0.24, 0.42, 0.6], dur: 0.42, hit: 0.42, mul: 1.05, arc: 2.3, dir: -1 },
  { clip: 'slam', win: [0.42, 0.585, 0.72], dur: 0.62, hit: 0.5, mul: 1.7, arc: 2.0, dir: 1, heavy: true },
];

// Der Symbolbogen hat dunkle Kacheln; für die Flasche am Boden wird nur ihre Form ausgeschnitten.
let flaskTex;
function flaskTexture() {
  if (flaskTex) return flaskTex;
  const img = tex.items.image, w = img.width / 4, c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.scale(0.5, 0.5); // Maße unten auf eine 512er-Kachel bezogen
  g.beginPath(); g.arc(236, 310, 137, 0, TAU);
  [[238, 200], [234, 150], [254, 118], [248, 86], [276, 66], [284, 38], [330, 40], [376, 64], [366, 102], [375, 126], [350, 158], [360, 200], [330, 240]].forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath(); g.clip();
  g.drawImage(img, 3 * w, 3 * w, w, w, 0, 0, 512, 512);
  flaskTex = new THREE.CanvasTexture(c); flaskTex.colorSpace = THREE.SRGBColorSpace;
  return flaskTex;
}

export class Game {
  constructor({ renderer, hud, input, audio }) {
    Object.assign(this, { renderer, hud, input, audio });
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x030809);
    this.scene.fog = new THREE.Fog(0x05100f, 20, 34);
    this.camera = new THREE.PerspectiveCamera(38, 1, 1, 60);
    this.camPos = new THREE.Vector3();
    this.zoom = 1; this.shake = 0; this.stop = 0; this.time = 0;
    this.enemies = []; this.shots = []; this.loot = []; this.zones = [];
    this.running = false; this.paused = false;
    this.v = new THREE.Vector3();

    this.sky = new THREE.HemisphereLight(0x7fb4bc, 0x33261c, 1.5);
    this.scene.add(this.sky);
    const sun = this.sun = new THREE.DirectionalLight(0x9fd0e0, 1.15);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 1, far: 40 });
    sun.shadow.bias = -0.002; sun.shadow.normalBias = 0.04;
    this.scene.add(sun, sun.target);
    this.heroLight = new THREE.PointLight(0xffa866, 34, 15, 1.6);
    this.scene.add(this.heroLight);
    this.lights = Array.from({ length: 4 }, () => { const l = new THREE.PointLight(0xffffff, 0, 8, 1.6); this.scene.add(l); return l; });
    this.fxLight = new THREE.PointLight(0xff7a20, 0, 10, 1.5);
    this.scene.add(this.fxLight);

    this.fx = new Fx(this.scene);
    this.shaft = new Shaft(this.scene);
    const a = this.actor = new Actor('hero', 1.75);
    a.u.uTint.value.set(0.22, 0.15, 0.09); // hebt die Heldin immer vom Boden ab
    this.scene.add(a.root);
    this.attachAxe();
    this.heroGlow = new THREE.Mesh(new THREE.PlaneGeometry(9, 9), new THREE.MeshBasicMaterial({ map: glowMap(), color: 0x40200c, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.heroGlow.rotation.x = -Math.PI / 2; this.heroGlow.renderOrder = 1;
    this.scene.add(this.heroGlow);
    this.lanceGeo = new THREE.ConeGeometry(0.16, 1.5, 6).rotateZ(-Math.PI / 2);
    this.lanceMat = new THREE.MeshBasicMaterial({ color: 0xffb060 });
    this.sporeGeo = new THREE.IcosahedronGeometry(0.24, 1);
    this.sporeMat = new THREE.MeshBasicMaterial({ color: 0xff7af5 });
    this.emberMat = new THREE.MeshBasicMaterial({ color: 0xff8a2c });
    this.beamGeo = new THREE.CylinderGeometry(0.07, 0.16, 3, 8, 1, true).translate(0, 1.5, 0);
    this.resetHero();
  }

  attachAxe() {
    const hand = this.actor.bones.RightHand;
    this.actor.root.updateMatrixWorld(true);
    const ws = hand.getWorldScale(new THREE.Vector3()).x;
    const axe = this.axe = new THREE.Mesh(props.axe.geometry, props.axe.material);
    axe.castShadow = true;
    const s = 1.35 / props.axe.size.y / ws;
    axe.scale.setScalar(s);
    this.axeHold = new THREE.Group();
    this.axeHold.add(axe);
    axe.position.y = 0.2 * props.axe.size.y * s;
    hand.add(this.axeHold);
    this.axeHold.position.set(0, 0.09 / ws, 0.03 / ws);
    this.axeHold.rotation.set(Math.PI / 2, 0, 0);
  }

  resetHero() {
    this.hero = { x: 0, y: 0, r: 0.42, face: Math.PI / 2, level: 1, xp: 0, xpNext: xpForLevel(1), copper: 0, equip: { waffe: starterAxe() }, bag: [], boons: {}, pendingBoons: 0, best: 1, tries: {}, prep: 0, fin: 0, won: false, kills: 0, hp: 1, energy: 1, potions: 3, fresh: 0 };
    this.refresh(true);
    this.depth = 1;
  }
  refresh(full) {
    const h = this.hero;
    const st = this.st = heroStats(h.level, h.equip, h.boons);
    st.taken = 1;
    if (h.buff?.id === 'zorn') { st.dmgMin *= 1.4; st.dmgMax *= 1.4; }
    if (h.buff?.id === 'eile') { st.haste *= 1.3; st.speed *= 1.2; }
    if (h.buff?.id === 'rinde') st.taken = 0.55;
    if (full) { h.hp = this.st.maxHp; h.energy = this.st.maxEnergy; h.potions = this.st.potions; }
    h.hp = Math.min(h.hp, this.st.maxHp);
  }

  // ---------- Spielstand ----------
  save() {
    const { level, xp, copper, equip, bag, boons, pendingBoons, best, tries, prep, fin, won } = this.hero;
    try { localStorage.setItem('nachtglut.save', JSON.stringify({ v: 1, level, xp, copper, equip, bag, boons, pendingBoons, best, tries, prep, fin, won, depth: this.depth })); } catch { /* privater Modus: dann eben ohne */ }
  }
  static peek() { try { const s = JSON.parse(localStorage.getItem('nachtglut.save')); return s?.v === 1 ? s : null; } catch { return null; } }
  restore(s) {
    this.resetHero();
    const { v, depth, ...rest } = s;
    Object.assign(this.hero, rest);
    this.hero.xpNext = xpForLevel(this.hero.level);
    this.depth = depth;
    this.refresh(true);
  }

  // ---------- Sohle ----------
  enter(depth) {
    this.depth = depth;
    const h = this.hero;
    h.best = Math.max(h.best, depth);
    for (const e of this.enemies) e.actor.dispose();
    for (const s of this.shots) s.mesh.removeFromParent();
    for (const l of this.loot) l.group.removeFromParent();
    this.enemies.length = this.shots.length = this.loot.length = this.zones.length = 0;
    this.fx.clear();
    this.world?.dispose();
    this.rng = makeRng((Math.random() * 2 ** 32) >>> 0);
    const lv = this.level = generate(depth, (Math.random() * 2 ** 32) >>> 0);
    // Die Vorratskiste vor dem Boss gibt es je Boss nur einmal
    if (lv.boss && h.prep >= depth) lv.props = lv.props.filter((p) => !p.prep);
    // Ein besiegter Endboss steht nicht wieder auf: Der Weg bleibt offen
    const beaten = isFinalDepth(depth) && h.fin >= depth;
    if (beaten) lv.spawns = [];
    this.world = buildWorld(lv);
    this.sky.color.set(themeOf(depth, lv.boss).sky);
    this.scene.add(this.world.group);
    this.exit = this.world.exit;
    if (h.buff) { h.buff = null; this.refresh(); }
    this.fight = null;
    h.x = cellToWorld(lv.start.x); h.y = cellToWorld(lv.start.y);
    if (lv.boss) h.y += 2;
    h.face = -Math.PI / 2; h.state = 'idle'; h.t = 0; h.dead = false; h.inv = 1; h.combo = 0; h.cd = { lance: 0, whirl: 0, quake: 0, roll: 0, potion: 0 };
    h.step = 0; h.buffer = null; h.vx = h.vy = 0;
    this.actor.u.uDissolve.value = 0;
    this.actor.play('idle', { fade: 0 });
    for (const s of lv.spawns) this.spawn(s.type, s.x, s.y, s.elite, false, s.guard);
    this.guard = this.enemies.find((e) => e.guard) || null;
    this.openExit(beaten || (!lv.boss && !this.guard));
    this.night = this.nightTo = 0;
    this.release = beaten && !h.won ? { x: this.exit.x, y: this.exit.y + 6, t: 0 } : null;
    this.boss = this.enemies.find((e) => e.big) || null;
    this.bossSeen = false;
    this.flow = new Int16Array(lv.w * lv.h); this.flowT = 0;
    this.hud.mapReset(lv); this.hud.depth(depth); this.hud.boss(null);
    this.camPos.set(h.x, 0, h.y);
    this.cine = null; this.cineEnd = null; this.shaft.group.visible = false;
    this.running = true; this.paused = false; this.over = false;
    this.input.reset();
    this.audio.playMusic(lv.boss && !beaten ? null : 'music_mine');
    this.place = themeOf(depth, lv.boss).name;
    this.save();
  }
  openExit(open) {
    this.exit.open = open;
    this.exit.beam.k.value = open ? 1 : 0;
    this.exit.emitter.power = open ? 16 : 0;
  }

  spawn(type, x, y, elite, awake = false, guard = false) {
    const m = MONSTERS[type], d = this.depth;
    const scale = m.big ? 1 : guard ? 1.5 : elite ? 1.32 : rnd(0.94, 1.07);
    const actor = new Actor(models[type] ? type : 'boss', m.h * scale);
    const hp = m.hp * hpScale(d) * (guard ? 4.6 : elite ? 3.2 : 1) * (m.big ? (0.79 + d * 0.07) * bossEase(this.hero.tries[d]) : 1);
    const e = { ...m, type, elite, guard, actor, x, y, r: m.r * scale, face: rnd(0, TAU), hp, maxHp: hp, dmg: m.dmg * dmgScale(d) * (elite ? 1.3 : 1) * (m.big ? 0.4 + 0.6 * bossEase(this.hero.tries[d]) : 1), range: m.range * scale, state: 'idle', t: rnd(0, 1), cdT: rnd(0.2, 1), awake, kx: 0, ky: 0, burn: 0, burnT: 0, stun: 0, phase: 0 };
    if (elite) { const n = ELITE_NAMES[Math.floor(Math.random() * ELITE_NAMES.length)]; e.title = guard ? `${n}, Wächter des Schachts` : `${n}, ${m.name}`; actor.u.uTint.value.set(0xff5a1a).multiplyScalar(0.55); }
    if (type === 'final') { // die Brust ist eine Lichtquelle
      e.face = Math.PI / 2;
      this.world.emitters.push(e.light = { x, y, h: 2.6, color: 0xff7a28, power: 34, dist: 13, flicker: true });
      if (d > 12) { e.name = 'Schatten des Nachtgießers'; actor.u.uTint.value.set(0x20c0b0).multiplyScalar(0.5); }
    }
    actor.root.position.set(x, 0, y);
    actor.root.rotation.y = Math.PI / 2 - e.face;
    this.scene.add(actor.root);
    actor.play('idle', { fade: 0 });
    actor.mixer.update(Math.random() * 3);
    this.enemies.push(e);
    return e;
  }

  // ---------- Hauptschleife ----------
  update(dt) {
    if (!this.running) return;
    this.time += dt;
    if (this.stop > 0) { this.stop -= dt; dt *= 0.08; }
    const acts = this.input.poll();
    if (this.cine) return this.updateCine(dt);
    for (const a of acts) this.action(a);
    if (this.paused) return;
    this.updateHero(dt);
    this.updateEnemies(dt);
    this.updateShots(dt);
    this.updateLoot(dt);
    this.updateZones(dt);
    this.updateVents(dt);
    this.updateFight(dt);
    updateRelease(this, dt);
    this.updateLights(dt);
    this.fx.update(dt);
    this.updateCamera(dt);
    this.updateHud(dt);
  }

  action(a) {
    const h = this.hero;
    if (a === 'pause' || a === 'bag' || a === 'mute') return this.onMeta(a);
    if (this.paused || h.dead) return;
    if (a === 'potion') return this.drink();
    if (a === 'use') return this.interact();
    // Eingabepuffer: kurz vor Ende einer Aktion Gedrücktes wird noch ausgeführt
    h.buffer = { a, t: 0.28 };
  }

  aimDir() {
    if (!this.input.aim) return null;
    const c = this.renderer.domElement;
    this.v.set((this.input.aim.x / c.clientWidth) * 2 - 1, 1 - (this.input.aim.y / c.clientHeight) * 2, 0.5).unproject(this.camera).sub(this.camera.position);
    const k = -this.camera.position.y / this.v.y;
    const x = this.camera.position.x + this.v.x * k, y = this.camera.position.z + this.v.z * k;
    return Math.atan2(y - this.hero.y, x - this.hero.x);
  }
  // Zielhilfe: nächster Gegner, bevorzugt in Blick- bzw. Laufrichtung
  target(range, dir) {
    const h = this.hero;
    let best = null, bs = Infinity;
    for (const e of this.enemies) {
      if (e.dead || !e.vis) continue;
      const d = Math.hypot(e.x - h.x, e.y - h.y) - e.r;
      if (d > range || !lineOfSight(this.level, h.x, h.y, e.x, e.y)) continue;
      const s = d + Math.abs(angDiff(Math.atan2(e.y - h.y, e.x - h.x), dir)) * (range > 6 ? 2.2 : 1.1);
      if (s < bs) { bs = s; best = e; }
    }
    return best;
  }
  turnToTarget(range) {
    const h = this.hero, m = this.input.move;
    const mouse = this.aimDir();
    const dir = mouse ?? (Math.hypot(m.x, m.y) > 0.3 ? Math.atan2(m.y, m.x) : h.face);
    const t = this.target(range, dir);
    if (t && (mouse === null || Math.abs(angDiff(Math.atan2(t.y - h.y, t.x - h.x), mouse)) < 0.6)) h.face = Math.atan2(t.y - h.y, t.x - h.x);
    else h.face = dir;
    return t;
  }

  tryAct(a) {
    const h = this.hero, st = this.st;
    if (a === 'attack') return this.attack();
    const s = SKILLS[a];
    if (h.level < s.level || h.cd[a] > 0) return false;
    if (h.energy < s.cost) { if (!this.dryT || this.time - this.dryT > 1.5) { this.dryT = this.time; this.hud.toast('Zu wenig Glut', '#8ff0e0'); } return true; }
    h.energy -= s.cost;
    h.cd[a] = s.cd / (a === 'roll' ? 1 : Math.sqrt(st.haste));
    h.combo = 0;
    if (a === 'roll') {
      const m = this.input.move;
      if (Math.hypot(m.x, m.y) > 0.2) h.face = Math.atan2(m.y, m.x);
      h.state = 'roll'; h.t = 0; h.dur = 0.46; h.inv = Math.max(h.inv, 0.42); h.trail = 0;
      this.actor.play('roll', { once: true, duration: 0.5, from: 0.1, to: 0.52, fade: 0.05 });
      this.audio.play('roll');
    } else if (a === 'lance') {
      this.turnToTarget(12);
      h.state = 'lance'; h.t = 0; h.dur = 0.36 / st.haste; h.hitAt = 0.4; h.done = false;
      this.actor.swing('cast', h.dur * h.hitAt, [0.37, 0.435, 0.56], 0.05);
    } else if (a === 'whirl') {
      h.state = 'whirl'; h.t = 0; h.dur = 0.85 + (h.boons.sog || 0) * 0.25; h.tick = 0;
      this.actor.play('spin', { once: true, duration: h.dur, from: 0.34, to: 0.45, fade: 0.08 });
      this.audio.play('whirl');
    } else if (a === 'quake') {
      const t = this.turnToTarget(7);
      h.state = 'quake'; h.t = 0; h.dur = 0.78; h.hitAt = 0.62; h.done = false; h.inv = Math.max(h.inv, 0.55);
      const d = t ? Math.min(5.5, Math.max(0, Math.hypot(t.x - h.x, t.y - h.y) - 1)) : 3.5;
      h.leap = d / (h.dur * h.hitAt);
      this.actor.swing('slam', h.dur * h.hitAt, [0.36, 0.585, 0.74], 0.1);
      this.audio.play('swing', { rate: 0.7 });
    }
    return true;
  }
  attack() {
    const h = this.hero;
    if (h.comboT <= 0) h.combo = 0;
    const c = COMBO[h.combo % 3];
    const t = this.turnToTarget(4.4);
    h.state = 'attack'; h.t = 0; h.c = c; h.dur = c.dur / this.st.haste; h.done = false;
    const gap = t ? Math.hypot(t.x - h.x, t.y - h.y) - t.r - 1.15 : 0.5;
    h.lunge = Math.max(0, Math.min(gap, 2.8)) / (h.dur * c.hit);
    h.combo++; h.comboT = h.dur + 0.55;
    this.actor.swing(c.clip, h.dur * c.hit, c.win);
    this.audio.play('swing', { rate: c.heavy ? 0.8 : 1.05 });
    return true;
  }

  updateHero(dt) {
    const h = this.hero, st = this.st, m = this.input.move, A = this.actor;
    A.update(dt);
    if (h.dead) return;
    h.inv -= dt; h.comboT -= dt; h.t += dt;
    if (h.buff && (h.buff.t -= dt) <= 0) { this.hud.toast(`${BUFFS[h.buff.id].name} verfliegt`, '#b9b2a6'); h.buff = null; this.refresh(); }
    for (const k in h.cd) h.cd[k] = Math.max(0, h.cd[k] - dt);
    h.energy = Math.min(st.maxEnergy, h.energy + st.energyRegen * dt);
    const mv = Math.hypot(m.x, m.y);
    let vx = 0, vy = 0;
    const f = h.t / h.dur;
    const ax = Math.cos(h.face), ay = Math.sin(h.face);

    if (h.state === 'attack') {
      if (f < h.c.hit) { vx = ax * h.lunge; vy = ay * h.lunge; }
      else if (!h.done) {
        h.done = true;
        const R = h.c.heavy ? 2.75 : 2.45;
        this.fx.slash(h.x, h.y, h.face, R, h.c.arc + 0.7, h.c.dir, 0.24, h.c.heavy ? 0xff6a1c : 0xff9038);
        this.strike(h.x, h.y, R, h.c.mul, { face: h.face, arc: h.c.arc / 2 + 0.25, knock: h.c.heavy ? 7 : 3, heavy: h.c.heavy, gain: 5 });
      }
      if (f >= 1) h.state = 'idle';
    } else if (h.state === 'roll') {
      const s = 12.5 * (1 - f * 0.62); vx = ax * s; vy = ay * s;
      if (h.boons.spur && (h.trail -= dt) <= 0) { h.trail = 0.1; this.addFire(h.x, h.y, 0.85, 2, 0.35 * h.boons.spur); }
      if (Math.random() < 0.6) this.fx.ember(h.x, 0.3, h.y, 0.3);
      if (f >= 1) h.state = 'idle';
    } else if (h.state === 'lance') {
      if (f >= h.hitAt && !h.done) {
        h.done = true;
        const n = 1 + (h.boons.faecher || 0) * 2;
        for (let i = 0; i < n; i++) this.shoot(true, h.x + ax * 0.7, h.y + ay * 0.7, h.face + (i - (n - 1) / 2) * 0.2, 17, 1.25);
        this.audio.play('lance'); this.flashLight(h.x, h.y, 20);
      }
      if (f >= 1) h.state = 'idle';
    } else if (h.state === 'whirl') {
      vx = m.x * st.speed * 0.8; vy = m.y * st.speed * 0.8;
      h.face += dt * 17;
      if ((h.tick -= dt) <= 0) {
        h.tick = 0.21;
        const R = 2.9 + (h.boons.sog || 0) * 0.5;
        this.fx.slash(h.x, h.y, h.face, R, 5.6, -1, 0.3, 0xff7a24);
        this.strike(h.x, h.y, R, 0.62, { knock: h.boons.sog ? -4 : 2 });
        for (let i = 0; i < 8; i++) { const a = rnd(0, TAU); this.fx.spark(h.x + Math.cos(a) * R * 0.8, rnd(0.4, 1.5), h.y + Math.sin(a) * R * 0.8, -Math.sin(a) * 5, 1, Math.cos(a) * 5, 0.22, 0.4, 1.5, 0.55, 0.12); }
      }
      if (f >= 1) h.state = 'idle';
    } else if (h.state === 'quake') {
      if (f < h.hitAt) { vx = ax * h.leap; vy = ay * h.leap; A.root.position.y = Math.sin((f / h.hitAt) * Math.PI) * 1.7; }
      else if (!h.done) {
        h.done = true; A.root.position.y = 0;
        this.quake(h.x, h.y, 1);
        if (h.boons.beben) this.zones.push({ t: 0.55, x: h.x, y: h.y, once: () => this.quake(h.x, h.y, 0.6) });
      }
      if (f >= 1) h.state = 'idle';
    }
    if (h.state === 'idle') {
      A.root.position.y = 0;
      if (mv > 0.12) {
        const s = st.speed * Math.min(1, mv * 1.15);
        vx = (m.x / mv) * s; vy = (m.y / mv) * s;
        h.face += angDiff(Math.atan2(m.y, m.x), h.face) * Math.min(1, dt * 16);
        A.play('run', { speed: (s / 5.4) * 1.15 });
        if ((h.step += dt * s) > 2.1) { h.step = 0; this.audio.play('step', { vary: 0.2 }); }
      } else A.play('idle', { fade: 0.2 });
    }
    // Eingaben: Puffer zuerst, gehaltener Angriff schlägt weiter
    if (h.buffer && (h.buffer.t -= dt) <= 0) h.buffer = null;
    const free = h.state === 'idle' || (h.state === 'attack' && h.done && f > 0.72);
    if (free || h.buffer?.a === 'roll' && h.state !== 'roll' && h.state !== 'quake') {
      if (h.buffer) { if (this.tryAct(h.buffer.a)) h.buffer = null; }
      else if (this.input.held.has('attack')) this.attack();
    }
    h.x += vx * dt; h.y += vy * dt;
    collide(this.level, h, h.r);
    A.root.position.x = h.x; A.root.position.z = h.y;
    A.root.rotation.y = Math.PI / 2 - h.face;
    if (Math.random() < dt * 9) this.fx.ember(h.x + ax * 0.5, rnd(0.5, 1.4), h.y + ay * 0.5, 0.35);
    if (Math.random() < dt * 12) this.fx.mote(h.x, h.y);

    // Umgebung: Kisten, Glutschalen, Ausgang
    let hint = null;
    for (const p of this.level.props) {
      if (p.gone || p.used) continue;
      const d = Math.hypot(p.x - h.x, p.y - h.y);
      if (p.type === 'chest' && d < 2.1) this.openChest(p);
      if (p.type === 'brazier' && d < 2.4) hint = { text: 'An der Glut rasten', p };
      if (p.type === 'shrine' && d < 2.3) hint = { text: 'Runenstein berühren', p };
      if (p.type === 'bell' && d < 2.7) hint = { text: `Glocke läuten (${WAVES} Wellen)`, p };
    }
    const atExit = Math.hypot(this.exit.x - h.x, this.exit.y - h.y) < 2, advice = bossAdvice(this.depth + 1);
    if (atExit && this.guard) hint = { text: 'Versiegelt vom Wächter', sealed: true };
    if (atExit && this.exit.open) hint = { text: isBossDepth(this.depth + 1) && h.level < advice ? `Hinab zum ${isFinalDepth(this.depth + 1) ? 'Endboss' : 'Boss'} (ratsam ab Stufe ${advice})` : isFinalDepth(this.depth + 1) ? 'Hinab zum Endboss' : `Hinab zu Sohle ${this.depth + 1}`, exit: true };
    if (atExit && this.exit.open && isFinalDepth(this.depth) && !h.won) hint = { text: 'Den Feuern folgen', ending: true };
    if (this.level.boss && !h.dead) {
      const ux = cellToWorld(this.level.start.x), uy = cellToWorld(this.level.start.y), d = Math.hypot(ux - h.x, uy - h.y);
      if (d < 4 && Math.random() < dt * 12) this.fx.spark(ux + rnd(-0.7, 0.7), 0.2, uy + rnd(-0.7, 0.7), 0, rnd(2, 4), 0, 0.2, 1.1, 0.25, 0.8, 1.1, 0, 0);
      if (d < 1.7) hint = { text: `Zurück hinauf zu Sohle ${this.depth - 1}`, up: true };
    }
    this.hint = hint;
    // Gaben erst anbieten, wenn gerade niemand angreift
    if (h.pendingBoons > 0) {
      const calm = !this.enemies.some((e) => !e.dead && e.awake && Math.hypot(e.x - h.x, e.y - h.y) < 11);
      h.calm = calm && mv < 0.1 ? (h.calm || 0) + dt : 0;
      if (h.calm > 0.7) this.offerBoons();
    }
  }

  quake(x, y, k) {
    this.fx.ring(x, y, 5, 0.5, 0xff8a30); this.fx.ring(x, y, 3, 0.35, 0xffd090);
    this.fx.burst(x, 0.3, y, 0xff7a20, 46, 9, 0.34, 0.8);
    this.strike(x, y, 4.4, 2.6 * k, { knock: 8, heavy: true, stun: 0.9 });
    this.addFire(x, y, 2.4, 3, 0.3);
    this.audio.play('slam'); this.shake = Math.max(this.shake, 0.65); this.flashLight(x, y, 70); this.buzz(40);
    this.smashBarrels(x, y, 4);
  }

  // Schaden der Heldin an allem im Umkreis/Bogen
  strike(x, y, R, mul, { face, arc = Math.PI, knock = 0, heavy, stun = 0, gain = 0 } = {}) {
    let hits = 0;
    for (const e of this.enemies) {
      if (e.dead) continue;
      const dx = e.x - x, dy = e.y - y, d = Math.hypot(dx, dy);
      if (d - e.r > R) continue;
      if (face !== undefined && d > e.r + 0.4 && Math.abs(angDiff(Math.atan2(dy, dx), face)) > arc) continue;
      this.hurtEnemy(e, mul, { dx, dy, knock, stun, heavy });
      hits++;
    }
    if (face !== undefined) this.smashBarrels(x, y, R, face, arc);
    if (hits) {
      const h = this.hero;
      if (this.st.leech) this.heal(this.st.leech * Math.min(hits, 4), true);
      h.energy = Math.min(this.st.maxEnergy, h.energy + gain * Math.min(hits, 3));
      this.stop = Math.max(this.stop, heavy ? 0.075 : 0.035);
      this.shake = Math.max(this.shake, heavy ? 0.3 : 0.12);
      this.buzz(heavy ? 22 : 10);
    }
    return hits;
  }
  hurtEnemy(e, mul, { dx = 0, dy = 0, knock = 0, stun = 0, heavy = false, dot = false } = {}) {
    const st = this.st;
    const crit = !dot && Math.random() < st.crit;
    const dmg = Math.max(1, rnd(st.dmgMin, st.dmgMax) * mul * (crit ? 2 : 1));
    e.hp -= dmg;
    e.awake = true;
    this.hud.number(Math.round(dmg), e.x, e.h * 0.8, e.y, crit ? 'crit' : '');
    if (!dot) {
      e.actor.hitFlash(crit ? 0.5 : 0.28);
      const d = Math.hypot(dx, dy) || 1, k = knock / (e.big ? 14 : e.type === 'brute' ? 3.5 : e.elite ? 2 : 1);
      e.kx += (dx / d) * k; e.ky += (dy / d) * k;
      this.fx.burst(e.x - (dx / d) * e.r * 0.6, e.h * 0.55, e.y - (dy / d) * e.r * 0.6, e.color, crit ? 16 : 8, 5.5, 0.22, 0.4);
      this.fx.burst(e.x, e.h * 0.55, e.y, 0xff9a40, crit ? 10 : 4, 6, 0.18, 0.3);
      this.audio.play(e.hit, { rate: crit ? 0.85 : 1, vary: 0.15, pan: (e.x - this.hero.x) / 9 });
      if (this.hero.boons.brand) { e.burn = 3; }
      const interruptible = !e.big && (e.state !== 'wind' || heavy) && !(e.type === 'brute' && !heavy) && !(e.elite && !heavy);
      if (!e.big && stun) e.stun = Math.max(e.stun, stun);
      if (interruptible && e.hp > 0) { this.fx.cancelWarn(e.warnFx); e.warnFx = null; e.state = 'hit'; e.t = 0; e.dur = heavy ? 0.5 : 0.28; e.actor.play('hit', { once: true, duration: e.dur * 1.3, from: 0.05, to: 0.6, fade: 0.05 }); }
    }
    if (e.hp <= 0) this.kill(e);
  }

  kill(e) {
    if (e.dead) return;
    const h = this.hero;
    e.dead = true; e.t = 0; e.state = 'dead'; h.kills++;
    this.fx.cancelWarn(e.warnFx);
    e.actor.play('die', { once: true, duration: e.big ? 2.6 : 1.15, to: 0.85, fade: 0.08 });
    this.fx.burst(e.x, e.h * 0.5, e.y, e.color, e.big ? 120 : 24, 6.5, 0.28, 0.8);
    this.audio.play(e.die, { rate: e.die === 'screech' ? 0.8 : 1, pan: (e.x - h.x) / 9 });
    this.gainXp(Math.round(e.xp * (1 + (this.depth - 1) * 0.22) * (e.elite ? 3 : 1)));
    h.energy = Math.min(this.st.maxEnergy, h.energy + 4);
    // Beute
    const luck = (e.type === 'final' ? 8 : e.big ? 5 : e.guard ? 3 : e.elite ? 2 : 0);
    const n = e.type === 'final' ? 6 : e.big ? 4 : e.guard ? 2 : e.elite ? 1 + (Math.random() < 0.4) : Math.random() < 0.13 ? 1 : 0;
    for (let i = 0; i < n; i++) this.dropItem(e.x, e.y, rollItem(this.rng, this.depth, luck, i ? null : e.type === 'final' ? 3 : e.big ? (Math.random() < 0.4 ? 3 : 2) : e.guard ? (Math.random() < 0.5 ? 2 : 1) : null));
    if (e.big || e.elite || Math.random() < 0.5) this.dropCopper(e.x, e.y, Math.round(rnd(3, 7) * (1 + this.depth * 0.3) * (e.big ? 12 : e.elite ? 4 : 1)));
    if (Math.random() < (e.guard ? 1 : e.elite ? 0.5 : 0.07)) this.dropFlask(e.x, e.y);
    if (e.type === 'final') finalDown(this, e); else if (e.big) this.bossDown();
    if (e.guard) this.guardDown(e);
  }

  guardDown() {
    this.guard = null;
    this.openExit(true);
    this.audio.play('bell', { rate: 1.2, vol: 0.8 }); this.shake = Math.max(this.shake, 0.6);
    this.fx.ring(this.exit.x, this.exit.y, 6, 0.9, 0xff9a40); this.fx.burst(this.exit.x, 0.4, this.exit.y, 0xff9a40, 50, 7, 0.3, 1);
    this.hud.banner('Das Siegel bricht', 'Der Schacht nach unten ist offen');
  }

  // ---------- Überraschungen: Hinterhalt, Glockenwellen, Sporenschlote ----------
  // Lässt Gegner rund um einen Punkt aus dem Boden brechen.
  rise(x, y, n, r0, r1, table = monsterTable(this.depth)) {
    const out = [], h = this.hero;
    for (let i = 0; i < n; i++) for (let t = 0; t < 30; t++) {
      const a = rnd(0, TAU), r = rnd(r0, r1), px = x + Math.cos(a) * r, py = y + Math.sin(a) * r;
      if (!isFloor(this.level, worldToCell(px), worldToCell(py)) || !lineOfSight(this.level, x, y, px, py) || Math.hypot(px - h.x, py - h.y) < 1.8) continue;
      if (this.level.props.some((p) => !p.gone && Math.hypot(p.x - px, p.y - py) < p.r + 0.7)) continue;
      const e = this.spawn(this.rng.weighted(table), px, py, false, true);
      e.state = 'chase'; e.cdT = rnd(0.7, 1.6);
      this.fx.ring(px, py, 1.8, 0.4, 0x40f0d0); this.fx.burst(px, 0.4, py, 0x40f0d0, 18, 5, 0.28, 0.6);
      out.push(e);
      break;
    }
    return out;
  }
  ringBell(p) {
    p.used = true;
    this.fight = { p, n: 0, foes: [], t: 1.1 };
    this.audio.play('bell'); this.shake = Math.max(this.shake, 0.6); this.flashLight(p.x, p.y, 60, 0x40f0e0);
    this.fx.ring(p.x, p.y, 7, 0.9, 0x40f0e0);
    this.hud.banner('Sie haben es gehört', `Überstehe ${WAVES} Wellen`);
  }
  updateFight(dt) {
    const f = this.fight;
    if (!f || this.hero.dead) return;
    if (f.n && f.foes.some((e) => !e.dead)) return;
    if ((f.t -= dt) > 0) return;
    const { p } = f;
    if (f.n < WAVES) {
      f.n++; f.t = 1.2;
      f.foes = this.rise(p.x, p.y, Math.min(3 + f.n + Math.floor(this.depth / 3), 9), 2.4, 7);
      this.audio.play('bell', { rate: 1 + f.n * 0.08, vol: 0.7 }); this.shake = Math.max(this.shake, 0.4);
      return;
    }
    this.fight = null;
    p.light.power = 0; p.node.material.emissive.set(0);
    this.audio.play('chest'); this.fx.burst(p.x, 1, p.y, 0xffc060, 60, 7, 0.32, 1); this.fx.ring(p.x, p.y, 5, 0.9, 0xffb050);
    for (let i = 0; i < 3; i++) this.dropItem(p.x, p.y + 1.2, rollItem(this.rng, this.depth, 3, i ? null : Math.random() < 0.25 ? 3 : 2));
    this.dropCopper(p.x, p.y + 1.2, Math.round(rnd(25, 40) * (1 + this.depth * 0.3)));
    this.dropFlask(p.x, p.y + 1.2);
    this.hud.banner('Die Glocke zerspringt', 'Nimm dir, was sie gehütet hat');
    this.save();
  }
  blessing(p) {
    const h = this.hero, id = this.rng.pick(Object.keys(BUFFS)), b = BUFFS[id];
    p.used = true; p.node.visible = false; p.light.power = 0;
    h.buff = { id, t: BUFF_TIME }; this.refresh();
    this.audio.play('levelup', { rate: 1.15, vol: 0.7 });
    this.fx.ring(p.x, p.y, 4.5, 0.8, 0xb070ff); this.fx.burst(p.x, 2, p.y, 0xc890ff, 50, 6, 0.3, 1);
    this.hud.toast(`${b.name}: ${b.text}`, b.color);
  }
  updateVents(dt) {
    const h = this.hero;
    for (const v of this.level.vents) {
      if (Math.hypot(v.x - h.x, v.y - h.y) > 15) continue;
      if (Math.random() < dt * 5) this.fx.spark(v.x + rnd(-0.4, 0.4), 0.2, v.y + rnd(-0.4, 0.4), 0, rnd(0.6, 1.4), 0, 0.3, 1, 0.7, 0.25, 0.9);
      if ((v.t -= dt) > 0) continue;
      v.t = rnd(3.4, 5);
      this.fx.warn(v.x, v.y, v.r, 0.95, 0xc050ff);
      const lv = this.level;
      this.zones.push({ t: 0.95, x: v.x, y: v.y, once: () => {
        if (this.level !== lv) return;
        this.fx.burst(v.x, 0.3, v.y, 0xc060f0, 34, 7, 0.36, 0.8); this.fx.ring(v.x, v.y, v.r * 1.15, 0.35, 0xc060f0);
        this.audio.play('spit', { rate: 0.6, vol: 0.9, pan: (v.x - h.x) / 9 });
        if (Math.hypot(h.x - v.x, h.y - v.y) < v.r + 0.1) this.hurtHero(13 * dmgScale(this.depth), v.x, v.y, 3);
        for (const e of this.enemies) if (!e.dead && e.awake && !e.big && Math.hypot(e.x - v.x, e.y - v.y) < v.r + e.r * 0.5) this.hurtEnemy(e, 1.1, { dx: e.x - v.x, dy: e.y - v.y, knock: 4, stun: 0.5 });
      } });
    }
  }

  gainXp(n) {
    const h = this.hero;
    h.xp += n;
    while (h.xp >= h.xpNext) {
      h.xp -= h.xpNext; h.level++; h.xpNext = xpForLevel(h.level); h.pendingBoons++; h.levelAt = this.time;
      this.refresh(true);
      this.audio.play('levelup');
      this.fx.ring(h.x, h.y, 5, 0.9, 0x9a5a20); this.fx.burst(h.x, 1, h.y, 0xffb050, 50, 7, 0.3, 1);
      const unlocked = Object.entries({ whirl: 'Neu: Wirbel', quake: 'Neu: Erdbrand' }).find(([k]) => SKILLS[k].level === h.level);
      this.hud.banner(`Stufe ${h.level}`, unlocked ? unlocked[1] : 'Bleib kurz stehen und wähle eine Gabe');
      this.save();
    }
  }
  offerBoons() {
    const h = this.hero;
    if (this.paused || h.dead || h.pendingBoons < 1) return;
    const list = rollBoons(this.rng, h.boons);
    if (!list.length) { h.pendingBoons = 0; return; }
    this.setPaused(true);
    this.hud.boons(list, h.level, (b) => {
      h.boons[b.id] = (h.boons[b.id] || 0) + 1; h.pendingBoons--; h.calm = 0;
      const { maxHp, potions } = this.st;
      this.refresh();
      h.hp += this.st.maxHp - maxHp; h.potions += this.st.potions - potions;
      this.audio.play('click');
      this.hud.hide(); this.setPaused(false); this.save();
    });
  }

  // ---------- Gegner ----------
  updateEnemies(dt) {
    const h = this.hero, L = this.level;
    if ((this.flowT -= dt) <= 0) { this.flowT = 0.25; flood(L, worldToCell(h.x), worldToCell(h.y), 20, this.flow); this.hud.explore(worldToCell(h.x), worldToCell(h.y)); }
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i], A = e.actor;
      const dx = h.x - e.x, dy = h.y - e.y, d = Math.hypot(dx, dy);
      e.vis = d < 17; A.root.visible = e.vis;
      if (e.dead) {
        e.t += dt;
        if (e.vis) A.update(dt);
        const hold = e.big ? 2.6 : 1.1;
        if (e.t > hold) A.u.uDissolve.value = (e.t - hold) / 0.9;
        if (e.t > hold + 0.9) { A.dispose(); this.enemies.splice(i, 1); }
        continue;
      }
      if (e.burn > 0) {
        e.burn -= dt; e.burnT -= dt;
        if (Math.random() < 0.3) this.fx.ember(e.x, e.h * 0.4, e.y, e.r);
        if (e.burnT <= 0) { e.burnT = 0.5; this.hurtEnemy(e, 0.11 * (h.boons.brand || 1), { dot: true }); if (e.dead) continue; }
      }
      if (!e.vis && !e.awake) continue;
      if (!e.awake) {
        if (!h.dead && d < 9.5 && lineOfSight(L, e.x, e.y, h.x, h.y)) this.wake(e);
        A.update(dt);
        continue;
      }
      e.t += dt; e.cdT -= dt;
      let vx = 0, vy = 0;
      if (e.stun > 0) { e.stun -= dt; A.play('hit', { speed: 0.3 }); }
      else if (e.type === 'final') [vx, vy] = finalBrain(this, e, dt, dx, dy, d);
      else if (e.big) [vx, vy] = this.bossBrain(e, dt, dx, dy, d);
      else if (e.state === 'hit') { if (e.t >= e.dur) { e.state = 'chase'; e.cdT = Math.max(e.cdT, 0.25); } }
      else if (e.state === 'wind') {
        const f = e.t / e.dur;
        if (f < 0.6 && !e.slam) e.face += angDiff(Math.atan2(dy, dx), e.face) * Math.min(1, dt * 6);
        if (f >= 1) { this.enemyStrike(e); e.state = 'recover'; e.t = 0; e.cdT = e.cool * rnd(0.8, 1.25); }
      } else if (e.state === 'recover') { if (e.t > 0.42) e.state = 'chase'; }
      else if (h.dead) A.play('idle');
      else {
        const see = lineOfSight(L, e.x, e.y, h.x, h.y);
        const reach = e.range + h.r + (e.ranged ? 0 : e.r * 0.4);
        if (see && d < reach && e.cdT <= 0) this.enemyWind(e, dx, dy);
        else {
          let gx = 0, gy = 0;
          if (e.ranged && see && d < 4.5) { gx = -dx / d; gy = -dy / d; }
          else if (e.ranged && see && d < e.range * 0.8) { const s = e.x * 7 % 2 > 1 ? 1 : -1; gx = (-dy / d) * s * 0.6; gy = (dx / d) * s * 0.6; }
          else if (!e.ranged && d < e.r + h.r + 0.45) { /* nah genug */ }
          else if (see) { gx = dx / d; gy = dy / d; }
          else [gx, gy] = this.flowDir(e);
          const sp = e.speed * (e.elite ? 1.12 : 1);
          vx = gx * sp; vy = gy * sp;
          if (gx || gy) {
            const want = e.ranged && see ? Math.atan2(dy, dx) : Math.atan2(gy, gx);
            e.face += angDiff(want, e.face) * Math.min(1, dt * 9);
            A.play('walk', { speed: e.type === 'runner' ? 1.05 : e.type === 'brute' ? 1.9 : 2.1, fade: 0.2 });
          } else { e.face += angDiff(Math.atan2(dy, dx), e.face) * Math.min(1, dt * 7); A.play('idle', { fade: 0.2 }); }
        }
      }
      // Abstand untereinander
      for (const o of this.enemies) {
        if (o === e || o.dead) continue;
        const ox = e.x - o.x, oy = e.y - o.y, od = Math.hypot(ox, oy), m = e.r + o.r;
        if (od < m && od > 0.01) { const p = (m - od) * 5; vx += (ox / od) * p; vy += (oy / od) * p; }
      }
      const hd = e.r + h.r;
      if (d < hd && d > 0.01 && h.state !== 'roll') { vx -= (dx / d) * 5; vy -= (dy / d) * 5; }
      if (e.slip > 0) { e.slip -= dt; const ox = vx; vx = vx * 0.3 - vy * e.side; vy = vy * 0.3 + ox * e.side; }
      const px = e.x, py = e.y, v = Math.hypot(vx, vy);
      e.x += (vx + e.kx) * dt; e.y += (vy + e.ky) * dt;
      const dr = Math.exp(-7 * dt); e.kx *= dr; e.ky *= dr;
      collide(L, e, e.r * 0.8);
      // Hängt vor einer Säule fest: kurz seitlich ausweichen
      if (v > 1 && Math.hypot(e.x - px, e.y - py) < v * dt * 0.25 && !(e.slip > 0)) { e.slip = 0.45; e.side = Math.random() < 0.5 ? 1 : -1; }
      A.root.position.x = e.x; A.root.position.z = e.y;
      A.root.rotation.y = Math.PI / 2 - e.face;
      if (e.vis) A.update(dt);
    }
  }
  wake(e) {
    e.awake = true; e.state = 'chase';
    if (e.type === 'runner') this.audio.play('screech', { rate: rnd(1, 1.2), gap: 0.5 });
    if (e.title) this.hud.toast(e.title, '#ff8a3c');
    // Rudel: Nachbarn aufwecken
    for (const o of this.enemies) if (!o.awake && !o.dead && Math.hypot(o.x - e.x, o.y - e.y) < 5) { o.awake = true; o.state = 'chase'; o.cdT = rnd(0.3, 1.3); if (o.title) this.hud.toast(o.title, '#ff8a3c'); }
  }
  flowDir(e) {
    const L = this.level, cx = worldToCell(e.x), cy = worldToCell(e.y), F = this.flow;
    const at = (x, y) => (isFloor(L, x, y) && F[y * L.w + x] >= 0 ? F[y * L.w + x] : 999);
    let best = at(cx, cy), bx = 0, by = 0;
    if (best === 999) return [0, 0];
    for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) {
      if (x && y && (!isFloor(L, cx + x, cy) || !isFloor(L, cx, cy + y))) continue;
      const v = at(cx + x, cy + y) + (x && y ? 0.4 : 0);
      if (v < best) { best = v; bx = x; by = y; }
    }
    if (!bx && !by) return [0, 0];
    const tx = cellToWorld(cx + bx) - e.x, ty = cellToWorld(cy + by) - e.y, l = Math.hypot(tx, ty) || 1;
    return [tx / l, ty / l];
  }
  enemyWind(e, dx, dy) {
    e.state = 'wind'; e.t = 0; e.face = Math.atan2(dy, dx); e.dur = e.wind;
    e.actor.swing('attack', e.dur, { husk: [0.1, 0.36, 0.56], spore: [0.46, 0.61, 0.7], runner: [0.18, 0.36, 0.5], brute: [0.2, 0.84, 1] }[e.type], 0.1);
    if (e.slam) {
      e.sx = e.x + Math.cos(e.face) * 1.5; e.sy = e.y + Math.sin(e.face) * 1.5;
      e.warnFx = this.fx.warn(e.sx, e.sy, e.slam * (e.elite ? 1.25 : 1), e.dur);
    }
  }
  enemyStrike(e) {
    const h = this.hero, d = Math.hypot(h.x - e.x, h.y - e.y);
    const pan = (e.x - h.x) / 9;
    if (e.ranged) {
      const n = e.elite ? 3 : 1;
      for (let i = 0; i < n; i++) this.shoot(false, e.x + Math.cos(e.face) * 0.6, e.y + Math.sin(e.face) * 0.6, e.face + (i - (n - 1) / 2) * 0.32, 7.2 + this.depth * 0.12, e.dmg);
      this.audio.play('spit', { pan });
    } else if (e.slam) {
      const R = e.slam * (e.elite ? 1.25 : 1);
      e.warnFx = null;
      this.fx.ring(e.sx, e.sy, R * 1.2, 0.35, 0x59e8a8); this.fx.burst(e.sx, 0.2, e.sy, 0x7fbfa0, 22, 6, 0.26, 0.5);
      this.audio.play('slam', { vol: 0.6, rate: 1.2, pan }); this.shake = Math.max(this.shake, 0.35);
      if (Math.hypot(h.x - e.sx, h.y - e.sy) < R + h.r * 0.5) this.hurtHero(e.dmg, e.x, e.y, 7);
    } else {
      this.fx.slash(e.x, e.y, e.face, e.range + 0.4, 1.9, 1, 0.2, e.color);
      this.audio.play('swing', { vol: 0.5, rate: 1.35, pan });
      if (d < e.range + h.r + e.r * 0.5 + 0.35 && Math.abs(angDiff(Math.atan2(h.y - e.y, h.x - e.x), e.face)) < 1.1) this.hurtHero(e.dmg, e.x, e.y, 3);
    }
  }

  // ---------- Der Glöckner ----------
  bossBrain(e, dt, dx, dy, d) {
    const h = this.hero, A = e.actor, rage = e.hp / e.maxHp < 0.5;
    if (!this.bossSeen) {
      this.bossSeen = true; e.state = 'intro'; e.t = 0;
      A.play('taunt', { once: true, duration: 3.2, fade: 0.2 });
      this.audio.play('bell'); this.audio.playMusic('music_boss');
      this.audio.voice('vo_boss').then((s) => s && this.hud.subtitle('„Dein Licht ist klein, Köhlerin. Ich läute es aus.“', s + 0.6));
      this.hud.banner('Der Glöckner der Tiefe'); this.shake = 0.8;
    }
    this.hud.boss(e);
    const face = (k) => { e.face += angDiff(Math.atan2(dy, dx), e.face) * Math.min(1, dt * k); };
    if (e.state === 'intro') { face(3); if (e.t > 3) { e.state = 'chase'; e.cdT = 0.3; } return [0, 0]; }
    if (h.dead) { A.play('idle'); return [0, 0]; }
    if (e.state === 'wind') {
      const f = e.t / e.dur;
      if (e.move === 'smash' && f < 0.55) { face(4); }
      if (f >= 1) { this.bossStrike(e, rage); e.state = 'recover'; e.t = 0; e.rec = e.move === 'toll' ? 0.7 : 0.55; }
      return [0, 0];
    }
    if (e.state === 'charge') {
      if (Math.random() < 0.7) this.fx.burst(e.x, 0.2, e.y, 0x40d0c0, 2, 3, 0.25, 0.5);
      if (d < e.r + h.r + 0.7 && !e.hitDone) { e.hitDone = true; this.hurtHero(e.dmg * 1.1, e.x, e.y, 12); }
      if (e.t > e.dur) { e.state = 'recover'; e.t = 0; e.rec = 0.9; this.shake = Math.max(this.shake, 0.4); this.audio.play('slam', { rate: 1.1, vol: 0.7 }); }
      return [Math.cos(e.face) * 11, Math.sin(e.face) * 11];
    }
    if (e.state === 'recover') { if (e.t > e.rec) { e.state = 'chase'; e.cdT = (rage ? 0.45 : 0.95) * rnd(0.7, 1.2); } return [0, 0]; }
    if (rage && !e.raged) { e.raged = true; this.dropFlask(e.x, e.y); e.next = 'summon'; e.cdT = 0; A.u.uTint.value.set(0x20c0b0).multiplyScalar(0.5); this.audio.play('roar'); this.shake = 0.7; }
    if (e.cdT <= 0) {
      const move = e.next || (d > 8 ? (Math.random() < 0.6 ? 'charge' : 'toll') : d < 4.4 ? (Math.random() < 0.62 ? 'smash' : 'toll') : ['toll', 'charge', 'rain'][Math.floor(Math.random() * 3)]);
      e.next = null; e.move = move; e.state = 'wind'; e.t = 0; e.face = Math.atan2(dy, dx);
      const q = rage ? 0.82 : 1;
      if (move === 'smash') {
        e.dur = 0.95 * q; A.swing('attack', e.dur, [0.2, 0.85, 1], 0.12);
        e.sx = e.x + dx / d * Math.min(d, 2.9); e.sy = e.y + dy / d * Math.min(d, 2.9);
        e.warnFx = this.fx.warn(e.sx, e.sy, 3.1, e.dur);
      } else if (move === 'toll') { e.dur = 1.15 * q; A.swing('slam', e.dur, [0.06, 0.56, 0.76], 0.12); }
      else if (move === 'charge') { e.dur = 0.75 * q; A.play('taunt', { once: true, duration: e.dur + 0.2, from: 0.1, to: 0.35, fade: 0.12 }); this.audio.play('roar', { vol: 0.7, rate: 1.15 }); }
      else if (move === 'rain') {
        e.dur = 1.2 * q; A.swing('cast', e.dur, [0.04, 0.25, 0.45], 0.12);
        const n = rage ? 7 : 5;
        for (let i = 0; i < n; i++) { const a = rnd(0, TAU), r = i ? rnd(1.8, 5.5) : 0; this.rain(h.x + Math.cos(a) * r, h.y + Math.sin(a) * r, 0.9 + i * 0.14, e.dmg * 0.75); }
      } else { e.dur = 1.3; A.swing('cast', e.dur, [0.45, 0.66, 0.85], 0.12); this.audio.play('bell', { rate: 1.3 }); }
      return [0, 0];
    }
    face(5);
    if (d > 3) { A.play('walk', { speed: 1.9 * (rage ? 1.3 : 1), fade: 0.25 }); const s = e.speed * (rage ? 1.35 : 1); return [(dx / d) * s, (dy / d) * s]; }
    A.play('idle', { fade: 0.25 });
    return [0, 0];
  }
  rain(x, y, t, dmg, color = 0x30e0d0) {
    if (!isFloor(this.level, worldToCell(x), worldToCell(y))) return;
    this.fx.warn(x, y, 1.7, t, color);
    const c = this.v2 ??= new THREE.Color();
    this.zones.push({ t, x, y, once: () => {
      c.set(color);
      this.fx.ring(x, y, 2, 0.35, color); this.fx.burst(x, 0.4, y, color, 20, 7, 0.28, 0.5);
      for (let i = 0; i < 10; i++) this.fx.spark(x, 5 - i * 0.45, y, 0, -4, 0, 0.45, 0.3, c.r * 1.3, c.g * 1.3, c.b * 1.3);
      this.audio.play('slam', { vol: 0.45, rate: 1.5 }); this.shake = Math.max(this.shake, 0.2);
      if (Math.hypot(this.hero.x - x, this.hero.y - y) < 1.8) this.hurtHero(dmg, x, y, 4);
    } });
  }
  bossStrike(e, rage) {
    if (e.move === 'smash') {
      e.warnFx = null;
      this.fx.ring(e.sx, e.sy, 3.8, 0.4, 0x50f0e0); this.fx.burst(e.sx, 0.2, e.sy, 0x70e0d0, 40, 8, 0.3, 0.6);
      this.audio.play('slam'); this.shake = Math.max(this.shake, 0.7);
      if (Math.hypot(this.hero.x - e.sx, this.hero.y - e.sy) < 3.25) this.hurtHero(e.dmg * 1.25, e.x, e.y, 9);
    } else if (e.move === 'toll') {
      this.audio.play('bell', { rate: rage ? 1.1 : 1 }); this.shake = Math.max(this.shake, 0.6); this.flashLight(e.x, e.y, 60, 0x40f0e0);
      const n = rage ? 2 : 1;
      for (let i = 0; i < n; i++) this.zones.push({ t: i * 0.6, x: e.x, y: e.y, once: () => this.zones.push({ wave: true, x: e.x, y: e.y, r: 1.5, dmg: e.dmg, t: 9 }) });
    } else if (e.move === 'charge') { e.state = 'charge'; e.t = 0; e.dur = 0.62; e.hitDone = false; e.actor.play('walk', { speed: 5 }); }
    else if (e.move === 'summon') {
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * TAU + 0.6, x = e.x + Math.cos(a) * 4, y = e.y + Math.sin(a) * 4;
        if (!isFloor(this.level, worldToCell(x), worldToCell(y))) continue;
        this.spawn(i % 2 ? 'runner' : 'husk', x, y, false, true).state = 'chase';
        this.fx.burst(x, 0.5, y, 0x40f0d0, 26, 5, 0.3, 0.7);
      }
    }
  }
  bossDown() {
    delete this.hero.tries[this.depth];
    this.audio.playMusic(null); this.audio.play('bell', { rate: 0.75 }); this.audio.play('roar', { rate: 0.8 });
    this.shake = 1.2; this.stop = 0.35;
    this.hud.boss(null);
    this.zones = this.zones.filter((z) => z.fire);
    for (const e of [...this.enemies]) if (!e.big && !e.dead) this.kill(e);
    this.openExit(true);
    this.dropFlask(this.hero.x + 1, this.hero.y);
    setTimeout(() => {
      if (!this.running) return;
      this.audio.voice('vo_bossdead').then((s) => s && this.hud.subtitle('„Die Glocke schweigt. Doch der Schacht führt noch tiefer.“', s + 0.6));
      this.audio.playMusic('music_mine');
    }, 2600);
  }

  // ---------- Heldin nimmt Schaden ----------
  hurtHero(raw, fx, fy, knock = 0) {
    const h = this.hero;
    if (h.dead || h.inv > 0) return;
    const dmg = Math.max(1, mitigate(raw * rnd(0.88, 1.12), this.st.armor, this.depth) * this.st.taken);
    h.hp -= dmg; h.inv = 0.28;
    this.hud.number(Math.round(dmg), h.x, 1.9, h.y, 'me'); this.hud.hurt();
    this.actor.hitFlash(0.6, 0xff4020);
    this.audio.play('hurt', { vary: 0.12, gap: 0.35 });
    this.shake = Math.max(this.shake, 0.32); this.buzz(35);
    const d = Math.hypot(h.x - fx, h.y - fy) || 1;
    for (let i = 0; i < 4; i++) { h.x += ((h.x - fx) / d) * knock * 0.02; h.y += ((h.y - fy) / d) * knock * 0.02; collide(this.level, h, h.r); }
    if (h.hp <= 0) this.die();
  }
  die() {
    const h = this.hero;
    h.dead = true; h.hp = 0; h.state = 'dead';
    this.actor.root.position.y = 0;
    this.actor.play('die', { once: true, duration: 2, fade: 0.1 });
    this.audio.playMusic(null);
    this.audio.voice('vo_death').then((s) => s && this.hud.subtitle('„Die Glut erlischt. Aber Asche vergisst nicht.“', s));
    const lost = Math.round(h.copper * 0.25);
    h.copper -= lost;
    // Jeder Versuch lässt den Boss angeschlagen zurück
    const fought = this.level.boss && this.bossSeen && this.boss && !this.boss.dead;
    if (fought) h.tries[this.depth] = (h.tries[this.depth] || 0) + 1;
    const weak = fought ? Math.round((1 - bossEase(h.tries[this.depth])) * 100) : 0;
    h.buff = null;
    this.save();
    setTimeout(() => {
      if (!h.dead) return;
      this.setPaused(true);
      const again = (depth) => () => { this.audio.stopVoice(); this.hud.subtitle('', 0); this.hud.hide(); h.kills = 0; this.refresh(true); this.travel(depth, 'kindle'); };
      // Auf der Boss-Sohle gibt es kaum Erfahrung: Rückweg anbieten, damit niemand festsitzt
      this.hud.death({ depth: this.depth, kills: h.kills, lost, weak, who: this.boss?.name, go: again(this.depth), up: this.level.boss ? again(this.depth - 1) : null });
    }, 3000);
  }
  heal(n, quiet) {
    const h = this.hero, v = Math.min(n, this.st.maxHp - h.hp);
    if (v <= 0) return;
    h.hp += v;
    if (!quiet) this.hud.number('+' + Math.round(v), h.x, 2, h.y, 'heal');
  }
  drink() {
    const h = this.hero;
    if (h.potions <= 0 || h.cd.potion > 0 || h.hp >= this.st.maxHp) return;
    h.potions--; h.cd.potion = 1;
    this.heal(this.st.maxHp * this.st.potionHeal);
    this.audio.play('potion'); this.fx.burst(h.x, 1, h.y, 0xffa040, 24, 4, 0.26, 0.8); this.fx.ring(h.x, h.y, 1.8, 0.5, 0xffa040);
  }

  // ---------- Geschosse, Flächen ----------
  shoot(mine, x, y, a, speed, power, fiery = false) {
    const mesh = new THREE.Mesh(mine ? this.lanceGeo : this.sporeGeo, mine ? this.lanceMat : fiery ? this.emberMat : this.sporeMat);
    if (fiery) mesh.scale.setScalar(1.25);
    mesh.position.set(x, 1, y); mesh.rotation.y = -a;
    this.scene.add(mesh);
    this.shots.push({ mine, fiery, mesh, x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, t: mine ? 0.95 : 2.4, power, seen: new Set() });
  }
  updateShots(dt) {
    const h = this.hero;
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i];
      s.t -= dt; s.x += s.vx * dt; s.y += s.vy * dt;
      s.mesh.position.set(s.x, 1, s.y);
      let end = s.t <= 0 || !isFloor(this.level, worldToCell(s.x), worldToCell(s.y));
      if (s.mine) {
        for (let k = 0; k < 2; k++) this.fx.spark(s.x + rnd(-0.1, 0.1), 1 + rnd(-0.1, 0.1), s.y + rnd(-0.1, 0.1), -s.vx * 0.06, rnd(-0.3, 0.9), -s.vy * 0.06, rnd(0.2, 0.38), rnd(0.18, 0.4), 1.6, 0.55, 0.12);
        for (const e of this.enemies) if (!e.dead && !s.seen.has(e) && Math.hypot(e.x - s.x, e.y - s.y) < e.r + 0.4) {
          s.seen.add(e);
          this.hurtEnemy(e, s.power, { dx: s.vx, dy: s.vy, knock: 4 });
          e.burn = Math.max(e.burn, 1.6); this.stop = Math.max(this.stop, 0.03);
          if (this.st.leech) this.heal(this.st.leech * 0.5, true);
          if (s.seen.size >= 3) end = true;
        }
        if (this.smashBarrels(s.x, s.y, 0.4)) end = true;
      } else {
        s.mesh.rotation.x += dt * 5;
        if (Math.random() < 0.6) this.fx.spark(s.x, 1, s.y, 0, 0.3, 0, s.fiery ? 0.5 : 0.3, 0.45, s.fiery ? 1.5 : 0.85, s.fiery ? 0.45 : 0.2, s.fiery ? 0.08 : 0.8);
        if (!h.dead && Math.hypot(h.x - s.x, h.y - s.y) < h.r + 0.3) { if (h.inv <= 0 || h.state !== 'roll') { this.hurtHero(s.power, s.x, s.y, 2); end = true; } }
      }
      if (end) { this.fx.burst(s.x, 1, s.y, s.mine || s.fiery ? 0xff8a30 : 0xe060e0, 16, 5, 0.26, 0.4); s.mesh.removeFromParent(); this.shots.splice(i, 1); }
    }
  }
  addFire(x, y, r, dur, mul) { this.fx.fire(x, y, r, dur); this.zones.push({ fire: true, x, y, r, t: dur, tick: 0.1, mul }); }
  addLava(x, y, r, dur, dmg) { this.fx.lava(x, y, r, dur); this.zones.push({ lava: true, x, y, r, t: dur, tick: 0.35, dmg }); }
  updateZones(dt) {
    const h = this.hero;
    for (const z of [...this.zones]) {
      z.t -= dt;
      if (z.fire && (z.tick -= dt) <= 0) { z.tick = 0.5; for (const e of this.enemies) if (!e.dead && Math.hypot(e.x - z.x, e.y - z.y) < z.r + e.r) this.hurtEnemy(e, z.mul, { dot: true }); }
      if (z.lava && (z.tick -= dt) <= 0 && Math.hypot(h.x - z.x, h.y - z.y) < z.r + 0.1) { z.tick = 0.45; this.hurtHero(z.dmg, z.x, z.y); }
      if (z.wave) {
        const r0 = z.r; z.r += dt * 8.5;
        for (let i = 0; i < 10; i++) { const a = rnd(0, TAU); this.fx.spark(z.x + Math.cos(a) * z.r, 0.35, z.y + Math.sin(a) * z.r, Math.cos(a) * 3, rnd(0.5, 2.2), Math.sin(a) * 3, 0.42, 0.32, z.fiery ? 1.6 : 0.2, z.fiery ? 0.6 : 1.1, z.fiery ? 0.12 : 1); }
        if (!z.ringT || (z.ringT -= dt) <= 0) { z.ringT = 0.12; this.fx.ring(z.x, z.y, z.r + 1.2, 0.2, z.fiery ? 0xff8a30 : 0x38e8d8); }
        const d = Math.hypot(h.x - z.x, h.y - z.y);
        if (d > r0 - 0.35 && d < z.r + 0.35 && !z.hit) { if (h.inv <= 0) { z.hit = true; this.hurtHero(z.dmg, z.x, z.y, 6); } }
        if (z.r > 15) z.t = 0;
      }
      if (z.t <= 0) { const i = this.zones.indexOf(z); if (i >= 0) this.zones.splice(i, 1); z.once?.(); }
    }
  }

  // ---------- Beute & Umgebung ----------
  smashBarrels(x, y, R, face, arc = Math.PI) {
    let n = 0;
    for (const p of this.level.props) {
      if (p.type !== 'barrel' || p.gone) continue;
      const dx = p.x - x, dy = p.y - y;
      if (Math.hypot(dx, dy) - p.r > R || (face !== undefined && Math.abs(angDiff(Math.atan2(dy, dx), face)) > arc)) continue;
      this.world.removeProp(p); n++;
      this.fx.burst(p.x, 0.6, p.y, 0x9a6a3a, 18, 5, 0.24, 0.6); this.fx.burst(p.x, 0.7, p.y, 0x40c090, 10, 5, 0.2, 0.6);
      this.audio.play('hit_wood', { rate: 0.75, vol: 1.1 });
      if (Math.random() < 0.6) this.dropCopper(p.x, p.y, Math.round(rnd(2, 6) * (1 + this.depth * 0.25)));
      if (Math.random() < 0.1) this.dropFlask(p.x, p.y);
      else if (Math.random() < 0.06) this.dropItem(p.x, p.y, rollItem(this.rng, this.depth));
    }
    return n;
  }
  openChest(p) {
    p.used = true;
    if (p.prep) { // Vorrat vor dem Boss: ein starkes Stück und volle Tränke
      this.hero.prep = this.depth;
      this.dropItem(p.x, p.y - 1, rollItem(this.rng, this.depth + 1, 3, Math.random() < 0.25 ? 3 : 2));
      this.hero.potions = this.st.potions;
      this.hud.toast('Vorrat für den Kampf', '#ffb060', 15);
    }
    if (p.trap) {
      this.hud.banner('Hinterhalt!'); this.audio.play('screech'); this.shake = Math.max(this.shake, 0.5);
      this.rise(p.x, p.y, Math.min(4 + Math.floor(this.depth / 2), 8), 2.4, 5.5);
    }
    this.audio.play('chest'); this.fx.burst(p.x, 0.9, p.y, 0xffc060, 40, 6, 0.3, 0.9); this.fx.ring(p.x, p.y, 2.6, 0.6, 0xffb050); this.flashLight(p.x, p.y, 40);
    const n = 2 + (Math.random() < 0.4);
    for (let i = 0; i < n; i++) this.dropItem(p.x, p.y + 1, rollItem(this.rng, this.depth, 2, i === 0 ? (Math.random() < 0.12 ? 3 : Math.random() < 0.55 ? 2 : 1) : null));
    this.dropCopper(p.x, p.y + 1, Math.round(rnd(12, 22) * (1 + this.depth * 0.3)));
    this.save();
  }
  addLoot(x, y, o, icon, color) {
    const g = new THREE.Group();
    const t = o.flask ? flaskTexture() : tex.items.clone();
    if (!o.flask) { t.repeat.set(0.25, 0.25); t.offset.set((icon % 4) * 0.25, 0.75 - Math.floor(icon / 4) * 0.25); t.needsUpdate = true; }
    if (o.item) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, fog: false })); s.scale.setScalar(0.8); s.position.y = 0.75;
      const back = new THREE.Sprite(new THREE.SpriteMaterial({ color, fog: false })); back.scale.setScalar(0.9); back.position.set(0, 0.74, -0.02);
      s.renderOrder = 4; back.renderOrder = 3;
      const beam = new THREE.Mesh(this.beamGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.16 + o.item.rarity * 0.13, blending: THREE.AdditiveBlending, depthWrite: false }));
      beam.scale.set(1 + o.item.rarity * 0.5, 0.7 + o.item.rarity * 0.35, 1 + o.item.rarity * 0.5);
      g.add(back, s, beam);
    } else {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: o.flask ? t : glowMap(), color: o.flask ? 0xffffff : color, blending: o.flask ? THREE.NormalBlending : THREE.AdditiveBlending, depthWrite: false })); s.scale.setScalar(0.75); s.position.y = 0.4;
      if (o.flask) { const shine = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowMap(), color: 0xb05818, blending: THREE.AdditiveBlending, depthWrite: false })); shine.scale.setScalar(1.3); shine.position.y = 0.4; shine.renderOrder = 3; s.renderOrder = 4; g.add(shine); }
      g.add(s);
    }
    const a = rnd(0, TAU), r = rnd(0.6, 1.7);
    const p = { x: x + Math.cos(a) * r, y: y + Math.sin(a) * r };
    collide(this.level, p, 0.4);
    if (!isFloor(this.level, worldToCell(p.x), worldToCell(p.y))) { p.x = x; p.y = y; }
    g.position.set(x, 0, y);
    this.scene.add(g);
    this.loot.push({ ...o, group: g, x0: x, y0: y, x: p.x, y: p.y, t: 0 });
  }
  dropItem(x, y, item) { this.addLoot(x, y, { item }, item.icon, new THREE.Color(RARITY[item.rarity].color)); this.audio.play(item.rarity >= 2 ? 'rare' : 'drop'); }
  dropCopper(x, y, copper) { this.addLoot(x, y, { copper }, 0, new THREE.Color(0xff9a5a)); }
  dropFlask(x, y) { this.addLoot(x, y, { flask: true }, 15, 0xffffff); }
  updateLoot(dt) {
    const h = this.hero;
    for (let i = this.loot.length - 1; i >= 0; i--) {
      const l = this.loot[i];
      l.t += dt;
      const k = Math.min(1, l.t / 0.45);
      if (l.t > 0.45 && !l.item && !(l.flask && h.potions >= this.st.potions)) { // Kupfer und Tränke fliegen zur Heldin
        const d = Math.hypot(h.x - l.x, h.y - l.y);
        if (d < 3.6 && d > 0.05) { const s = Math.min(d, dt * 13); l.x += ((h.x - l.x) / d) * s; l.y += ((h.y - l.y) / d) * s; }
      }
      l.group.position.set(l.x0 + (l.x - l.x0) * k, Math.sin(k * Math.PI) * 1.3 + (k >= 1 ? Math.sin(l.t * 3) * 0.06 : 0), l.y0 + (l.y - l.y0) * k);
      if (l.t < 0.5 || h.dead || Math.hypot(h.x - l.x, h.y - l.y) > 1.5) { l.full = l.full && Math.hypot(h.x - l.x, h.y - l.y) < 2.5; continue; }
      if (l.copper) { h.copper += l.copper; this.audio.play('coins'); this.hud.toast(`+${l.copper} Kupfer`, '#e6a271'); }
      else if (l.flask) { if (h.potions >= this.st.potions) { if (!l.full) { l.full = true; this.hud.toast('Tränke voll', '#ff8566', 15); } continue; } h.potions++; this.audio.play('potion', { vol: 0.5, rate: 1.3 }); this.hud.toast('Trank', '#ffb060', 15); }
      else {
        if (h.bag.length >= BAG) { if (!l.full) { l.full = true; this.hud.toast('Tasche voll', '#ff8566'); } continue; }
        const it = l.item;
        if (!h.equip[it.slot]) { h.equip[it.slot] = it; this.refresh(); this.hud.toast(`${it.name} angelegt`, RARITY[it.rarity].color, it.icon); }
        else { h.bag.push(it); if (itemScore(it) > itemScore(h.equip[it.slot]) + 0.5) h.fresh++; this.hud.toast(it.name, RARITY[it.rarity].color, it.icon); }
        this.audio.play('drop', { rate: 1.3 }); this.save();
      }
      l.group.removeFromParent(); this.loot.splice(i, 1);
    }
  }
  interact() {
    const t = this.hint, h = this.hero;
    if (!t) return;
    if (t.up) return this.travel(this.depth - 1, 'rise');
    if (t.sealed) { this.audio.play('hit_rock', { rate: 0.7 }); return this.hud.toast('Der Wächter hält den Schacht verschlossen', '#ff8a3c'); }
    if (t.ending) return this.onEnding();
    if (t.exit) return this.travel(this.depth + 1, 'jump');
    if (t.p.type === 'bell') return this.ringBell(t.p);
    if (t.p.type === 'shrine') return this.blessing(t.p);
    t.p.used = true;
    h.hp = this.st.maxHp; h.energy = this.st.maxEnergy; h.potions = this.st.potions;
    this.audio.play('levelup', { rate: 0.9, vol: 0.7 }); this.fx.ring(t.p.x, t.p.y, 5, 0.9, 0xff9a40); this.fx.burst(t.p.x, 1.2, t.p.y, 0xff9a40, 60, 6, 0.3, 1.1);
    this.hud.toast('Leben und Tränke aufgefüllt', '#ffb060', 15);
    this.save();
  }
  bagApi(close) {
    const h = this.hero;
    return {
      close, click: () => this.audio.play('click'),
      equip: (it) => { const i = h.bag.indexOf(it), old = h.equip[it.slot]; if (old) h.bag[i] = old; else h.bag.splice(i, 1); h.equip[it.slot] = it; this.refresh(); this.audio.play('drop'); this.save(); },
      melt: (it) => { h.bag.splice(h.bag.indexOf(it), 1); h.copper += salvageValue(it); this.audio.play('coins'); this.save(); },
      junk: () => { h.bag = h.bag.filter((it) => { if (it.rarity >= 2) return true; h.copper += salvageValue(it); return false; }); this.audio.play('coins'); this.save(); },
      plus: (it) => { const c = upgradeCost(it); if (h.copper < c || it.plus >= MAX_PLUS) return; h.copper -= c; it.plus++; this.refresh(); this.audio.play('hit_rock', { rate: 1.2 }); this.save(); },
    };
  }

  // ---------- Zwischenszenen: Sprung in den Schacht, Fall, Landung, Wiederentfachen ----------
  // Läuft in Spielzeit und meldet sich, wenn die Szene vorbei ist. `at(k)` erlaubt Blenden kurz vor Schluss.
  play(name, dur, early = 0, up = false) {
    const h = this.hero, A = this.actor;
    this.input.reset();
    this.cineEnd?.();
    const c = this.cine = { name, dur, t: 0, early, up, x: h.x, y: h.y };
    this.shaft.group.visible = name === 'shaft';
    this.heroGlow.visible = name !== 'shaft';
    this.sun.intensity = name === 'shaft' ? 0.3 : 1.15;
    this.scene.fog.near = name === 'shaft' ? 7 : 20; this.scene.fog.far = name === 'shaft' ? 27 : 34;
    this.axe.visible = name !== 'kindle';
    if (name === 'jump') {
      this.hud.use(null);
      const d = Math.hypot(this.exit.x - h.x, this.exit.y - h.y);
      if (d > 0.3) h.face = Math.atan2(this.exit.y - h.y, this.exit.x - h.x);
      A.play('slam', { once: true, duration: 0.75, from: 0.04, to: 0.3, fade: 0.12 });
      this.audio.play('swing', { rate: 0.6 });
    } else if (name === 'rise' || name === 'ascend') {
      c.at = name === 'rise' ? { x: cellToWorld(this.level.start.x), y: cellToWorld(this.level.start.y) } : this.exit;
      this.hud.use(null);
      A.play('slam', { once: true, duration: 1.1, from: 0.04, to: 0.3, fade: 0.12 });
      this.audio.play('whirl', { rate: 0.7 });
    } else if (name === 'shaft') {
      this.fx.clear();
      A.play('slam', { once: true, duration: dur + 1, from: 0.2, to: 0.38, fade: 0 });
      this.audio.play('whirl', { rate: 0.42, vol: 1.3 });
      if (this.level.boss && !up) this.audio.play('bell', { rate: 0.7, vol: 0.6 });
    } else if (name === 'land') {
      this.fx.clear();
      A.play('slam', { once: true, duration: 0.42, from: 0.36, to: 0.585, fade: 0 });
      this.zoom = 1.45; this.camPos.set(h.x, 0, h.y);
    } else if (name === 'kindle') {
      this.fx.clear();
      A.play('idle', { fade: 0 }); A.root.position.set(h.x, 0, h.y);
      this.zoom = 0.6; this.camPos.set(h.x, 0, h.y);
      this.audio.play('levelup', { rate: 0.8 });
    }
    return new Promise((r) => { this.cineEnd = r; });
  }
  skipFall() { if (this.cine?.name === 'shaft' && this.cine.t > 0.5) this.cine.t = Math.max(this.cine.t, this.cine.dur - this.cine.early - 0.05); }
  updateCine(dt) {
    const c = this.cine, h = this.hero, A = this.actor, P = A.root.position;
    c.t += dt;
    const k = Math.min(1, c.t / c.dur), ease = k * k * (3 - 2 * k);
    A.update(dt);
    if (c.name === 'shaft') {
      const way = 6 * c.t + 9 * c.t * c.t;
      this.shaft.set(c.up ? -way : way, c.up ? 0 : k);
      P.set(SHAFT.x + Math.sin(c.t * 2.1) * 0.25, SHAFT.y - 1 + Math.sin(c.t * 3.3) * 0.12, SHAFT.z + Math.cos(c.t * 1.7) * 0.2);
      A.root.rotation.set(-0.25 + Math.sin(c.t * 2) * 0.15, 0.6 + c.t * 1.5, 0.12);
      this.heroLight.position.set(P.x + 0.5, P.y + 2.4, P.z + 1.2);
      this.heroLight.intensity = 40 + Math.sin(this.time * 23) * 3;
      for (const l of this.lights) l.intensity = 0;
      for (let i = 0; i < 3; i++) {
        const a = rnd(0, TAU), r = rnd(0.3, 2.2);
        this.fx.spark(SHAFT.x + Math.cos(a) * r, SHAFT.y + (c.up ? rnd(1, 5) : -rnd(1, 9)), SHAFT.z + Math.sin(a) * r, 0, (17 + rnd(0, 9)) * (c.up ? -1 : 1), 0, rnd(0.08, 0.2), 0.7, i ? 1.5 : 0.2, i ? 0.55 : 0.9, i ? 0.12 : 0.8, 0, 0);
      }
      const s = 0.03 + k * 0.05, q = this.time * 41;
      this.camera.position.set(SHAFT.x + Math.sin(q) * s, SHAFT.y + 5.8 - k * 0.8, SHAFT.z + 2 + Math.sin(q * 1.3) * s);
      this.camera.up.set(Math.sin(c.t * 0.9) * 0.12, 1, 0);
      this.camera.lookAt(SHAFT.x, SHAFT.y - 0.5, SHAFT.z - 0.05);
      this.camera.up.set(0, 1, 0);
      this.hud.fall(`Sohle ${this.depth}`, this.place, Math.round((c.up ? this.depth + 1 - ease : this.depth - 1 + ease) * 60));
    } else {
      A.root.rotation.set(0, Math.PI / 2 - h.face, 0);
      let light = 1;
      if (c.name === 'jump') {
        const f = THREE.MathUtils.clamp((c.t - 0.22) / 0.5, 0, 1), fall = Math.max(0, c.t - 0.62);
        h.x = c.x + (this.exit.x - c.x) * f; h.y = c.y + (this.exit.y - c.y) * f;
        P.set(h.x, Math.sin(f * Math.PI) * 1.5 - fall * fall * 22, h.y);
        this.exit.beam.k.value = 1 + ease * 2.2;
        if (f >= 1 && !c.hit) { c.hit = true; this.fx.burst(h.x, 0.4, h.y, 0xff9a40, 50, 6, 0.3, 0.8); this.fx.ring(h.x, h.y, 3.4, 0.5, 0xffa050); this.audio.play('whirl', { rate: 0.55 }); }
        for (let i = 0; i < 2; i++) this.fx.ember(this.exit.x, 0.2, this.exit.y, 1.1);
        this.zoom += (0.62 - this.zoom) * (1 - Math.exp(-dt * 4));
        this.v.set(this.exit.x, 0, this.exit.y);
        light = 1 - fall * 1.6;
      } else if (c.at) {
        const ux = c.at.x, uy = c.at.y, warm = c.name === 'ascend', f = Math.min(1, c.t / 0.4), lift = Math.max(0, c.t - 0.35);
        h.x = c.x + (ux - c.x) * f; h.y = c.y + (uy - c.y) * f;
        P.set(h.x, lift * lift * 11, h.y);
        h.face += dt * (2 + lift * 9);
        for (let i = 0; i < 3; i++) this.fx.spark(ux + rnd(-0.8, 0.8), rnd(0, 1), uy + rnd(-0.8, 0.8), 0, rnd(6, 11), 0, warm ? 0.4 : 0.24, 0.6, warm ? 1.7 : 0.25, warm ? 0.7 : 0.9, warm ? 0.18 : 1.2, 0, 0);
        this.zoom += (0.75 - this.zoom) * (1 - Math.exp(-dt * 4));
        this.v.set(ux, 0, uy);
      } else if (c.name === 'land') {
        const f = Math.min(1, c.t / 0.42);
        P.set(h.x, 11 * (1 - f * f), h.y);
        if (f >= 1 && !c.hit) {
          c.hit = true; P.y = 0;
          A.play('slam', { once: true, duration: 0.5, from: 0.585, to: 0.7, fade: 0.03 });
          this.fx.ring(h.x, h.y, 4.2, 0.55, 0xff8a30); this.fx.burst(h.x, 0.2, h.y, 0x9a8a78, 34, 7, 0.4, 0.7); this.fx.burst(h.x, 0.3, h.y, 0xff8a30, 26, 6, 0.28, 0.7);
          this.audio.play('slam', { rate: 0.9 }); this.shake = 0.75; this.flashLight(h.x, h.y, 60); this.buzz(40);
        }
        if (c.t > 0.9) A.play('idle', { fade: 0.3 });
        this.zoom += (1 - this.zoom) * (1 - Math.exp(-dt * 3.2));
        this.v.set(h.x, 0, h.y);
      } else {
        A.u.uDissolve.value = Math.max(0, 0.95 - k * 1.25);
        this.axe.visible = k > 0.55;
        light = ease;
        for (let i = 0; i < 3; i++) { const a = rnd(0, TAU), r = rnd(1.2, 2.4); this.fx.spark(h.x + Math.cos(a) * r, rnd(0.1, 1.8), h.y + Math.sin(a) * r, -Math.cos(a) * r * 1.7, 0.4, -Math.sin(a) * r * 1.7, 0.24, 0.55, 1.6, 0.6, 0.14, 0, 0); }
        if (k >= 0.7 && !c.hit) { c.hit = true; this.fx.ring(h.x, h.y, 3.6, 0.6, 0xff8a30); this.flashLight(h.x, h.y, 50); }
        this.zoom += (1 - this.zoom) * (1 - Math.exp(-dt * 1.8));
        this.v.set(h.x, 0, h.y);
      }
      this.updateLights(dt);
      this.heroLight.position.y += Math.min(0, P.y) * 0.5;
      this.heroLight.intensity *= Math.max(0.05, light); this.heroGlow.material.opacity = Math.max(0, light) * (P.y > 0 ? 1 / (1 + P.y * 0.4) : 1);
      this.camPos.lerp(this.v, 1 - Math.exp(-dt * 7));
      this.shake = Math.max(0, this.shake - dt * 2.4);
      this.placeCamera();
    }
    this.fx.update(dt);
    if (c.t >= c.dur - c.early && this.cineEnd) { const r = this.cineEnd; this.cineEnd = null; r(); }
    if (c.t >= c.dur && c.name !== 'shaft' && c.name !== 'jump' && !c.at) this.endCine();
  }
  endCine() {
    const h = this.hero;
    this.cine = null;
    this.actor.u.uDissolve.value = 0; this.axe.visible = true; this.heroGlow.material.opacity = 1;
    this.actor.root.position.set(h.x, 0, h.y);
    h.state = 'idle'; h.inv = 1;
    this.actor.play('idle', { fade: 0.2 });
    this.hud.cine(false);
  }

  // ---------- Bild ----------
  flashLight(x, y, power, color = 0xff7a20) { this.fxLight.color.set(color); this.fxLight.position.set(x, 1.6, y); this.fxLight.intensity = power; }
  updateLights(dt) {
    const h = this.hero, t = this.time;
    this.heroLight.position.set(h.x + 0.4, 3.7, h.y + 1.7);
    // Letzte Phase des Nachtgießers: Alles Licht außer der eigenen Glut und seiner Brust versiegt
    this.night += ((this.nightTo || 0) - this.night) * (1 - Math.exp(-dt * 1.6));
    const day = 1 - this.night;
    this.sky.intensity = 1.5 * (0.3 + 0.7 * day);
    if (!this.cine) this.sun.intensity = 1.15 * (0.15 + 0.85 * day);
    this.heroLight.intensity = h.dead ? Math.max(3, this.heroLight.intensity - dt * 14) : 46 + Math.sin(t * 9) * 2 + Math.sin(t * 23) * 1.4;
    this.heroGlow.position.set(h.x, 0.055, h.y);
    this.fxLight.intensity *= Math.exp(-dt * 7);
    this.sun.target.position.set(h.x, 0, h.y); this.sun.position.set(h.x - 7, 17, h.y + 6);
    this.exit.beam.t.value = t;
    if (this.exit.open && Math.random() < dt * 14) this.fx.ember(this.exit.x, 0.3, this.exit.y, 1);
    // Die nächstgelegenen Lichtquellen bekommen echte Lichter
    const list = this.world.emitters;
    for (const e of list) e.d = Math.hypot(e.x - h.x, e.y - h.y) + (e.power ? 0 : 99);
    list.sort((a, b) => a.d - b.d);
    this.lights.forEach((l, i) => {
      const e = list[i];
      if (!l.visible) return;
      if (!e || e.d > 16) { l.intensity = 0; return; }
      l.position.set(e.x, e.h, e.y); l.color.set(e.color); l.distance = e.dist;
      l.intensity = e.power * Math.min(1, (16 - e.d) / 4) * (this.night > 0.01 && e !== this.boss?.light ? 0.15 + 0.85 * day : 1) * (e.flicker ? 0.85 + 0.15 * Math.sin(t * 11 + e.x) * Math.sin(t * 7.3) : 0.9 + 0.1 * Math.sin(t * 1.6 + e.x));
      if (e.brazier && Math.random() < dt * 14) this.fx.ember(e.x, 1.1, e.y, 0.35);
    });
  }
  resize(w, h) {
    this.camera.aspect = w / h;
    const portrait = h > w;
    this.camera.fov = portrait ? 50 : 38;
    this.camDist = portrait ? 16.5 : 14.2;
    this.camera.updateProjectionMatrix();
    this.fx.points.material.uniforms.scale.value = (h * this.renderer.getPixelRatio()) / (2 * Math.tan((this.camera.fov * Math.PI) / 360));
  }
  updateCamera(dt) {
    const h = this.hero, m = this.input.move;
    this.v.set(h.x + m.x * 1.1, 0, h.y + m.y * 0.9);
    // Beim Boss weiter zurück und beide ins Bild nehmen
    const b = this.boss && this.boss.awake && !this.boss.dead ? this.boss : null;
    if (b) { this.v.x += THREE.MathUtils.clamp((b.x - h.x) * 0.4, -3, 3); this.v.z += THREE.MathUtils.clamp((b.y - h.y) * (b.h > 5 ? 0.62 : 0.45), b.h > 5 ? -6 : -4, 3); }
    this.zoom += ((b ? (b.h > 5 ? 1.5 : 1.38) : 1) - this.zoom) * (1 - Math.exp(-dt * 2));
    this.camPos.lerp(this.v, 1 - Math.exp(-dt * (b ? 3.5 : 6)));
    this.shake = Math.max(0, this.shake - dt * 2.4);
    this.placeCamera();
  }
  placeCamera() {
    const s = this.shake * this.shake * 0.55, t = this.time * 38;
    const D = this.camDist * this.zoom, el = 0.98;
    this.camera.position.set(this.camPos.x + Math.sin(t) * s, Math.sin(el) * D + Math.sin(t * 1.3) * s, this.camPos.z + Math.cos(el) * D);
    this.camera.lookAt(this.camPos.x + Math.sin(t * 0.9) * s * 0.5, 0.6, this.camPos.z);
  }
  updateHud(dt) {
    const h = this.hero, H = this.hud, st = this.st;
    H.vitals(h, st);
    for (const [k, s] of Object.entries(SKILLS)) H.skill(k, h.cd[k] / s.cd, h.energy < s.cost, h.level < s.level ? s.level : 0);
    H.skill('potion', h.cd.potion, h.potions < 1, 0);
    H.use(h.dead ? null : this.hint?.text || null);
    H.boon(h.dead || this.time - (h.levelAt || -9) < 3.3 ? 0 : h.pendingBoons, () => this.offerBoons());
    H.bagCount(h.fresh);
    const b = h.buff && BUFFS[h.buff.id], f = this.fight;
    H.goal(f?.n ? `Welle ${f.n} von ${WAVES}` : this.level.boss ? (isFinalDepth(this.depth) && this.exit.open && !h.won ? 'Folge den Feuern' : '') : this.guard ? 'Besiege den Wächter' : 'Schacht offen', b ? `${b.name} ${Math.ceil(h.buff.t)} s` : '', b?.color);
    for (const p of this.level.props) if (p.type === 'shrine' && !p.used) { p.node.rotation.y = this.time * 1.4; p.node.position.y = 2.05 + Math.sin(this.time * 2) * 0.1; }
    const c = this.renderer.domElement, w = c.clientWidth, hh = c.clientHeight;
    const project = (x, y, z) => { this.v.set(x, y, z).project(this.camera); return { x: (this.v.x * 0.5 + 0.5) * w, y: (0.5 - this.v.y * 0.5) * hh }; };
    H.updateNumbers(dt, project);
    H.bars(h, this.st.maxHp, this.enemies, project);
    if ((this.mapT = (this.mapT || 0) - dt) <= 0) { this.mapT = 0.1; H.drawMap(h, this.enemies, this.exit); }
  }
  setPaused(p) { this.paused = p; if (p) this.input.reset(); }
  buzz(ms) { try { navigator.vibrate?.(ms); } catch { /* nicht erlaubt */ } }
}
export { isBossDepth, monsterTable };
