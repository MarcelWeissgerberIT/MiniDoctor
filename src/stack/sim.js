// Turmvisite: rules and physics, free of DOM and rendering.
// World units: 1 unit ≈ 10 cm of felt, y points up, floor 1's bed top is y = 0.
import { World, Box, Polygon, Vec2, WeldJoint } from 'planck';
import SHAPES from './shapes.json' with { type: 'json' };

export { SHAPES };
export const DT = 1 / 60;
export const CLEARANCE = 4.8; // hanging item above the tower top
export const THEMES = ['room', 'dusk', 'clouds', 'space'];
export const BED_RATIO = 111 / 900; // bed sprite height / width
const TERMINAL = 8.5;
const HOLD = 1.4;
const LIFT = 1.7;
const PERFECT = 0.28;
const GOOD = 0.6;
export const MAX_LIVES = 3;
export const MAX_MULT = 5;

const EASY = ['aid', 'soap', 'brain', 'plaster', 'book', 'bag'];
const MEDIUM = ['capsule', 'gauze', 'tooth', 'bone', 'boot', 'kidney', 'bottle', 'blood', 'lungs', 'gut', 'teddy', 'warmer'];
const HARD = ['liver', 'stomach', 'heart', 'cell', 'virus'];

export function floorConfig(n) {
  const theme = THEMES[(n - 1) % THEMES.length];
  return {
    theme,
    goal: Math.min(10, 4 + n),
    width: Math.max(3.8, 6.4 - 0.45 * (n - 1)),
    speed: Math.min(2.7, 1.25 + 0.17 * (n - 1)),
    reach: Math.min(3.3, 2.7 + 0.12 * (n - 1)),
    gust: theme === 'dusk' ? 0.7 : 0,
    gravity: theme === 'space' ? 9 : 20,
    limit: n === 1 ? Infinity : Math.max(4, 10 - n),
    turned: n < 3 ? 0 : Math.min(0.6, 0.15 * (n - 1)),
    pool: n === 1 ? EASY : n === 2 ? [...EASY, ...MEDIUM] : [...EASY, ...MEDIUM, ...HARD],
  };
}

/** Small seedable generator so that runs can be replayed in tests. */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Sim {
  constructor(seed = Date.now()) {
    this.rand = rng(seed);
    this.world = new World({ gravity: Vec2(0, -20) });
    this.world.on('begin-contact', (c) => this.#contact(c));
    this.items = []; // every item still visible, oldest first
    this.beds = [];
    this.events = [];
    this.floor = 1;
    this.score = 0;
    this.lives = MAX_LIVES;
    this.combo = 0;
    this.bestCombo = 0;
    this.stacked = 0;
    this.time = 0;
    this.grace = 0;
    this.phase = 0;
    this.state = 'play'; // play | hold | lift | over
    this.timer = 0;
    this.touches = [];
    this.deck = [];
    this.cfg = floorConfig(1);
    this.#addBed(0);
    this.top = 0;
    this.carrier = { x: 0, y: CLEARANCE, vx: 0, item: null, wait: 0.5, left: Infinity };
  }

  get bed() {
    return this.beds[this.beds.length - 1];
  }
  get mult() {
    return Math.min(MAX_MULT, Math.max(1, this.combo));
  }
  /** Items that count towards the current floor. */
  get standing() {
    return this.items.filter((i) => i.floor === this.floor && i.touched && !i.lost).length;
  }
  /** Height of the whole tower in metres. */
  get metres() {
    return Math.max(0, this.top) / 10;
  }

  #emit(type, data = {}) {
    this.events.push({ type, ...data });
  }

  #addBed(topY) {
    const w = this.cfg.width, h = w * BED_RATIO;
    const body = this.world.createBody({ position: Vec2(0, topY - h / 2) });
    body.createFixture({ shape: Box((w / 2) * 0.985, h / 2), friction: 1 });
    const bed = { bed: true, body, w, h, top: topY, floor: this.floor };
    body.setUserData(bed);
    this.beds.push(bed);
  }

  #draw() {
    if (!this.deck.length) {
      this.deck = [...this.cfg.pool];
      for (let i = this.deck.length - 1; i > 0; i--) {
        const j = Math.floor(this.rand() * (i + 1));
        [this.deck[i], this.deck[j]] = [this.deck[j], this.deck[i]];
      }
    }
    const kind = this.deck.pop();
    const turns = this.rand() < this.cfg.turned ? 1 + Math.floor(this.rand() * 3) : 0;
    return { kind, turns, angle: turns * (Math.PI / 2) };
  }

  rotate() {
    const it = this.carrier.item;
    if (!it || this.state !== 'play') return false;
    it.turns += 1;
    this.#emit('rotate');
    return true;
  }

  drop() {
    const c = this.carrier;
    if (!c.item || this.state !== 'play') return false;
    const { kind, turns } = c.item;
    const body = this.world.createBody({
      type: 'dynamic',
      position: Vec2(c.x, c.y),
      angle: turns * (Math.PI / 2),
      linearVelocity: Vec2(0, -2),
      angularDamping: 1.2,
    });
    for (const p of SHAPES[kind].parts)
      body.createFixture({ shape: Polygon(p.map(([x, y]) => Vec2(x, y))), density: 1, friction: 0.95, restitution: 0.02 });
    const item = { kind, body, floor: this.floor, touched: false, lost: false, squash: 0, age: 0 };
    body.setUserData(item);
    this.items.push(item);
    c.item = null;
    c.wait = Infinity; // the next one is hooked up once this one touched down
    this.#emit('drop', { x: c.x, y: c.y });
    return true;
  }

  #contact(contact) {
    const a = contact.getFixtureA().getBody().getUserData();
    const b = contact.getFixtureB().getBody().getUserData();
    for (const [item, other] of [[a, b], [b, a]])
      if (!item.bed && !item.touched && !item.lost && (other.bed || other.touched)) {
        item.touched = true; // also stops further contacts of this step
        this.touches.push([item, other, Vec2(contact.getWorldManifold(null).points[0])]);
      }
  }

  #land(item, other, at) {
    const v = item.body.getLinearVelocity();
    item.body.setLinearVelocity(Vec2(v.x * 0.3, v.y * 0.15)); // felt swallows the impact
    item.body.setAngularVelocity(item.body.getAngularVelocity() * 0.2);
    item.body.setLinearDamping(0.6);
    item.body.setAngularDamping(6);
    item.squash = 1;
    const p = item.body.getWorldCenter();
    const dx = Math.abs(p.x - (other.bed ? 0 : other.body.getWorldCenter().x));
    const grade = dx < PERFECT ? 'perfect' : dx < GOOD ? 'good' : 'ok';
    if (grade === 'perfect') {
      this.combo++;
      // a perfect hit is sewn on: the two pieces stay together from now on
      this.world.createJoint(new WeldJoint({}, other.body, item.body, at));
      item.seam = item.body.getLocalPoint(at);
    }
    else if (grade === 'ok') this.combo = 0;
    this.bestCombo = Math.max(this.bestCombo, this.combo);
    const points = grade === 'perfect' ? 25 * this.mult : grade === 'good' ? 15 : 10;
    this.score += points;
    this.stacked++;
    this.#emit('land', { x: p.x, y: p.y, kind: item.kind, grade, points, combo: this.combo });
    this.carrier.wait = 0.45;
  }

  #lose(item) {
    item.lost = true;
    if (!item.touched) this.carrier.wait = 0.45;
    this.combo = 0;
    const costs = this.grace <= 0; // one collapse costs one life, not one per item
    if (costs) {
      this.lives--;
      this.grace = 1.8;
    }
    const p = item.body.getPosition();
    this.#emit('fall', { x: p.x, y: p.y, costs });
    if (this.lives <= 0 && this.state !== 'over') {
      this.state = 'over';
      this.carrier.item = null;
      this.#emit('over');
    }
  }

  #finishFloor() {
    this.state = 'lift';
    this.timer = 0;
    const bonus = 50 * this.floor + 25 * this.lives;
    this.score += bonus;
    const healed = this.lives < MAX_LIVES;
    if (healed) this.lives++;
    for (const i of this.items) if (!i.lost) i.body.setStatic();
    this.#emit('floor', { floor: this.floor, bonus, healed });
    this.floor++;
    this.cfg = floorConfig(this.floor);
    this.deck = [];
    this.world.setGravity(Vec2(0, -this.cfg.gravity));
    this.#addBed(this.top + this.cfg.width * BED_RATIO);
    // floors far below are out of sight
    const old = this.floor - 3;
    this.items = this.items.filter((i) => i.floor > old || (this.world.destroyBody(i.body), false));
    this.beds = this.beds.filter((b) => b.floor > old || (this.world.destroyBody(b.body), false));
  }

  #measure() {
    let top = this.bed.top;
    for (const i of this.items) {
      if (!i.touched || i.lost || i.floor !== this.floor) continue;
      for (let f = i.body.getFixtureList(); f; f = f.getNext()) top = Math.max(top, f.getAABB(0).upperBound.y - 0.01);
    }
    this.top = top;
  }

  step() {
    this.time += DT;
    this.grace -= DT;
    const { cfg, carrier: c } = this;

    // helicopter
    this.phase += cfg.speed * DT;
    const x = cfg.reach * Math.sin(this.phase) + cfg.gust * Math.sin(this.phase * 2.3 + 1);
    c.vx = (x - c.x) / DT;
    c.x = x;
    c.y += (this.top + CLEARANCE - c.y) * 0.06;
    if (this.state === 'play') {
      if (c.item) {
        const target = c.item.turns * (Math.PI / 2);
        c.item.angle += (target - c.item.angle) * 0.25;
        c.left -= DT;
        if (c.left <= 0) this.drop();
      } else if ((c.wait -= DT) <= 0 && this.standing < cfg.goal) {
        c.item = this.#draw();
        c.left = cfg.limit;
        this.#emit('hook');
      }
    }

    // physics
    for (const i of this.items)
      if (!i.touched && !i.lost) {
        const v = i.body.getLinearVelocity();
        if (v.y < -TERMINAL) i.body.setLinearVelocity(Vec2(v.x, -TERMINAL));
      }
    this.world.step(DT, 10, 6);
    for (const t of this.touches.splice(0)) this.#land(...t);
    let calm = true;
    for (const i of this.items) {
      i.age += DT;
      i.squash *= 0.86;
      if (i.floor !== this.floor || i.body.isStatic()) continue;
      const p = i.body.getPosition();
      if (!i.lost && (p.y < this.bed.top - 1.6 || Math.abs(p.x) > 7)) this.#lose(i);
      if (!i.lost && (!i.touched || i.body.getLinearVelocity().length() > 0.7)) calm = false;
    }
    this.items = this.items.filter((i) => !(i.lost && i.body.getPosition().y < this.bed.top - 14 && (this.world.destroyBody(i.body), true)));
    this.#measure();

    // floor goal
    if (this.state === 'play' && this.standing >= cfg.goal) {
      this.state = 'hold';
      this.timer = 0;
      this.#emit('hold');
    } else if (this.state === 'hold') {
      if (this.standing < cfg.goal) {
        this.state = 'play';
        c.wait = 0.4;
      } else if (calm && (this.timer += DT) >= HOLD) this.#finishFloor();
    } else if (this.state === 'lift' && (this.timer += DT) >= LIFT) {
      this.state = 'play';
      c.wait = 0.2;
      this.#emit('start', { floor: this.floor });
    }
  }

  get holdProgress() {
    return this.state === 'hold' ? this.timer / HOLD : 0;
  }
  /** 0 → 1 while a new bed is lowered onto the finished floor. */
  get liftProgress() {
    return this.state === 'lift' ? Math.min(1, this.timer / 0.9) : 1;
  }
}
