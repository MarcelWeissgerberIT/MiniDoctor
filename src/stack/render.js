// Canvas renderer: felt sprites, camera, thread, fluff and floating words.
import { SHAPES, THEMES, BED_RATIO, CLEARANCE } from './sim.js';

const VIEW_W = 9; // world units across the stage
const HELI = { w: 3.5, hookX: 0.644, mastX: 0.638, ratio: 481 / 620 };
const ROPE = 0.7;
const FLUFF = {
  aid: '#c9262b', soap: '#a5e3c4', brain: '#eda3b0', plaster: '#d9ac8a', book: '#2f7f92', bag: '#7a4527',
  capsule: '#f0b53a', gauze: '#f0ece0', tooth: '#f5f3ec', bone: '#efe8d0', boot: '#f0ece0', kidney: '#6d2c52',
  bottle: '#a9601c', blood: '#c01a20', lungs: '#e08a95', gut: '#d3a083', teddy: '#8b5a35', warmer: '#e88f9b',
  liver: '#74291f', stomach: '#ee7f70', heart: '#c71a20', cell: '#c9201e', virus: '#76b043',
};
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function load(src) {
  return new Promise((ok, fail) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = () => fail(new Error(src));
    i.src = src;
  });
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.reset();
  }
  async load() {
    const names = ['items', 'heli', 'bed', ...THEMES.map((_, i) => `bg${i}`)];
    const imgs = await Promise.all(names.map((n) => load(`assets/stack/${n}.webp`)));
    this.img = Object.fromEntries(names.map((n, i) => [n, imgs[i]]));
    // dark copy of the atlas for cheap soft shadows
    const s = document.createElement('canvas');
    s.width = this.img.items.width / 2;
    s.height = this.img.items.height / 2;
    const c = s.getContext('2d');
    c.drawImage(this.img.items, 0, 0, s.width, s.height);
    c.globalCompositeOperation = 'source-in';
    c.fillStyle = '#2a1420';
    c.fillRect(0, 0, s.width, s.height);
    this.img.shadow = s;
  }
  reset() {
    this.cam = null;
    this.bits = [];
    this.words = [];
    this.shake = 0;
    this.fade = 1;
    this.theme = null;
    this.prevTheme = null;
    this.t = 0;
  }
  resize() {
    const r = this.canvas.getBoundingClientRect();
    const d = Math.min(2.5, devicePixelRatio || 1);
    this.canvas.width = Math.round(r.width * d);
    this.canvas.height = Math.round(r.height * d);
    this.u = this.canvas.width / VIEW_W;
    this.viewH = this.canvas.height / this.u;
  }
  X(x) {
    return (x + VIEW_W / 2) * this.u;
  }
  Y(y) {
    return this.canvas.height - (y - this.cam) * this.u;
  }

  burst(x, y, colour, n, power = 1) {
    if (this.calm) n = Math.ceil(n / 3);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = (1 + Math.random() * 3) * power;
      this.bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v + 1.5 * power, r: 0.05 + Math.random() * 0.09, c: colour, life: 1, spin: Math.random() * 6, cross: false });
    }
  }
  confetti(x, y, n, spread = 1) {
    const cs = ['#c5262c', '#f6ecda', '#f0b53a', '#2f7f92'];
    if (this.calm) n = Math.ceil(n / 3);
    for (let i = 0; i < n; i++)
      this.bits.push({ x: x + (Math.random() - 0.5) * spread, y, vx: (Math.random() - 0.5) * 7, vy: 3 + Math.random() * 6, r: 0.1 + Math.random() * 0.1, c: cs[i % 4], life: 1.6, spin: Math.random() * 6, cross: true });
  }
  word(text, x, y, big = false) {
    this.words.push({ text, x: clamp(x, -2.6, 2.6), y, t: 0, big });
  }

  #bg(i, alpha, scroll) {
    const { ctx, canvas } = this, im = this.img[`bg${i}`];
    // a little taller than the view, so it can glide while the tower grows
    const s = Math.max(canvas.width / im.width, (canvas.height * 1.12) / im.height);
    const w = im.width * s, h = im.height * s;
    ctx.globalAlpha = alpha;
    ctx.drawImage(im, (canvas.width - w) / 2, canvas.height - h + (h - canvas.height) * scroll, w, h);
    ctx.globalAlpha = 1;
  }
  #sprite(kind, x, y, angle, squash = 0) {
    const { ctx, u } = this, [ax, ay, aw, ah] = SHAPES[kind].atlas, { w, h } = SHAPES[kind];
    const q = this.calm ? 0 : squash * 0.1;
    for (const shadow of [true, false]) {
      const o = shadow ? 0.09 * u : 0;
      ctx.save();
      ctx.translate(this.X(x) + o * 0.7, this.Y(y) + o + q * h * 0.5 * u);
      ctx.scale(1 + q, 1 - q);
      ctx.rotate(-angle);
      if (shadow) {
        ctx.globalAlpha = 0.25;
        ctx.drawImage(this.img.shadow, ax / 2, ay / 2, aw / 2, ah / 2, (-w / 2) * u, (-h / 2) * u, w * u, h * u);
      } else ctx.drawImage(this.img.items, ax, ay, aw, ah, (-w / 2) * u, (-h / 2) * u, w * u, h * u);
      ctx.restore();
    }
  }
  #seam(item) {
    const { ctx, u } = this, p = item.body.getWorldPoint(item.seam);
    ctx.strokeStyle = '#fff6e4';
    ctx.lineWidth = 0.065 * u;
    ctx.lineCap = 'round';
    const grow = clamp(item.age * 3 - 1, 0, 1);
    ctx.beginPath();
    for (let i = -1; i <= 1; i++) {
      const x = this.X(p.x + i * 0.27), y = this.Y(p.y), r = 0.11 * u * grow;
      ctx.moveTo(x - r, y - r); ctx.lineTo(x + r, y + r);
      ctx.moveTo(x + r, y - r); ctx.lineTo(x - r, y + r);
    }
    ctx.stroke();
  }
  #heli(sim) {
    const { ctx, u, t } = this, c = sim.carrier;
    const bob = this.calm ? 0 : Math.sin(t * 5) * 0.05;
    const hookY = this.heliY + bob;
    const w = HELI.w * u, h = w * HELI.ratio;
    const tilt = clamp(c.vx * 0.022, -0.12, 0.12);
    const hx = this.X(c.x), hy = this.Y(hookY);

    if (c.item) {
      const it = c.item, shp = SHAPES[it.kind];
      const half = (Math.abs(Math.cos(it.angle)) * shp.h + Math.abs(Math.sin(it.angle)) * shp.w) / 2;
      const hurry = clamp((1.6 - c.left) / 1.6, 0, 1); // the thread frays before it lets go by itself
      const jitter = hurry && !this.calm ? Math.sin(t * 60) * 0.05 * hurry : 0;
      if (sim.floor < 3) {
        ctx.strokeStyle = sim.floor === 1 ? '#f6ecdaaa' : '#f6ecda66';
        ctx.lineWidth = 0.06 * u;
        ctx.setLineDash([0.16 * u, 0.22 * u]);
        ctx.beginPath();
        ctx.moveTo(hx, this.Y(c.y - half - 0.15));
        ctx.lineTo(hx, this.Y(sim.top + 0.05));
        ctx.stroke();
        ctx.setLineDash([]);
      }
      const top = this.Y(c.y + half * 0.8);
      ctx.lineCap = 'round';
      for (const [col, lw, dash] of [[hurry ? '#c5262c' : '#c9a878', 0.1, []], [hurry ? '#f6ecda' : '#8f6f45', 0.035, [0.09 * u, 0.1 * u]]]) {
        ctx.strokeStyle = col;
        ctx.lineWidth = lw * u * (1 - hurry * 0.5);
        ctx.setLineDash(dash);
        ctx.beginPath();
        ctx.moveTo(hx, hy - 0.08 * u);
        ctx.lineTo(hx + jitter * u, top);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      this.#sprite(it.kind, c.x + jitter, c.y, it.angle);
    }

    ctx.save();
    ctx.translate(hx, hy);
    ctx.rotate(tilt);
    ctx.drawImage(this.img.heli, -HELI.hookX * w, -h, w, h);
    // rotor: two felt blades seen edge-on
    ctx.translate((HELI.mastX - HELI.hookX) * w, -h + 0.03 * u);
    const spin = this.calm ? 1 : Math.abs(Math.cos(t * 31));
    ctx.fillStyle = '#f6ecda55';
    ctx.beginPath();
    ctx.ellipse(0, 0, 1.75 * u, 0.13 * u, 0, 0, 7);
    ctx.fill();
    ctx.fillStyle = '#8d8781';
    ctx.beginPath();
    ctx.roundRect(-1.7 * u * spin, -0.06 * u, 3.4 * u * spin, 0.12 * u, 0.06 * u);
    ctx.fill();
    ctx.restore();
  }

  draw(sim, dt, texts) {
    if (!this.canvas.width || !this.img) return;
    const { ctx, canvas, u } = this;
    this.t += dt;

    // camera: bed near the lower fifth, helicopter below the score
    const top = sim.top;
    const goal = Math.max(sim.bed.top - this.viewH * 0.23, top + CLEARANCE + 7 - this.viewH);
    this.cam = this.cam === null ? goal : lerp(this.cam, goal, 1 - Math.exp(-dt * 3.2));
    this.heliY = sim.carrier.y + 1.6 + ROPE;
    const theme = THEMES.indexOf(sim.cfg.theme);
    if (theme !== this.theme) {
      this.prevTheme = this.theme;
      this.fadeTo = this.prevTheme === null ? 1 : 0;
      this.theme = theme;
      this.fade = this.fadeTo;
    }
    this.fade = Math.min(1, this.fade + dt / 1.2);
    this.shake *= Math.exp(-dt * 9);

    const k = this.calm ? 0 : this.shake * u;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const scroll = 1 - Math.exp(-Math.max(0, top - sim.bed.top) / 9);
    if (this.fade < 1 && this.prevTheme !== null) this.#bg(this.prevTheme, 1, 1);
    this.#bg(theme, this.fade, scroll);
    ctx.setTransform(1, 0, 0, 1, (Math.random() - 0.5) * k, (Math.random() - 0.5) * k);

    for (const b of sim.beds) {
      const p = b === sim.bed ? sim.liftProgress : 1;
      const drop = (1 - p) ** 2 * 9;
      const h = b.w * BED_RATIO;
      ctx.globalAlpha = 0.22;
      ctx.fillStyle = '#2a1420';
      ctx.fillRect(this.X(-b.w / 2 + 0.08), this.Y(b.top - 0.12 + drop), b.w * u, h * u);
      ctx.globalAlpha = 1;
      ctx.drawImage(this.img.bed, this.X(-b.w / 2), this.Y(b.top + drop), b.w * u, h * u);
    }
    for (const i of sim.items) {
      const p = i.body.getPosition();
      this.#sprite(i.kind, p.x, p.y, i.body.getAngle(), i.squash);
    }
    for (const i of sim.items) if (i.seam) this.#seam(i);
    if (sim.state !== 'over') this.#heli(sim);

    for (const b of this.bits) {
      b.vy -= (b.cross ? 11 : 6) * dt;
      b.vx *= 1 - 2 * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt * 1.5;
      b.spin += dt * 5;
      ctx.save();
      ctx.globalAlpha = clamp(b.life * 2, 0, 1);
      ctx.fillStyle = b.c;
      ctx.translate(this.X(b.x), this.Y(b.y));
      ctx.rotate(b.spin);
      const r = b.r * u;
      if (b.cross) {
        ctx.fillRect(-r, -r * 0.36, r * 2, r * 0.72);
        ctx.fillRect(-r * 0.36, -r, r * 0.72, r * 2);
      } else {
        ctx.beginPath();
        ctx.ellipse(0, 0, r, r * 0.7, 0, 0, 7);
        ctx.fill();
      }
      ctx.restore();
    }
    this.bits = this.bits.filter((b) => b.life > 0);

    ctx.textAlign = 'center';
    ctx.lineJoin = 'round';
    for (const w of this.words) {
      w.t += dt;
      const pop = this.calm ? 1 : Math.min(1, w.t * 7) * (1 + 0.25 * Math.max(0, 0.25 - w.t));
      this.#text(w.text, this.X(w.x), this.Y(w.y + w.t * 0.9), (w.big ? 0.95 : 0.62) * pop, clamp((w.big ? 1.6 : 1.1) - w.t, 0, 0.3) / 0.3);
    }
    this.words = this.words.filter((w) => w.t < (w.big ? 1.6 : 1.1));

    if (sim.state === 'hold') {
      const y = canvas.height * 0.36, r = 0.95 * u;
      this.#text(texts.hold, canvas.width / 2, y, 0.85, 1);
      ctx.lineCap = 'round';
      ctx.lineWidth = 0.3 * u;
      ctx.strokeStyle = '#3b1d29';
      ctx.beginPath(); ctx.moveTo(canvas.width / 2 - 2 * r, y + 0.55 * u); ctx.lineTo(canvas.width / 2 + 2 * r, y + 0.55 * u); ctx.stroke();
      ctx.lineWidth = 0.16 * u;
      ctx.strokeStyle = '#f0b53a';
      ctx.beginPath(); ctx.moveTo(canvas.width / 2 - 2 * r, y + 0.55 * u); ctx.lineTo(canvas.width / 2 - 2 * r + 4 * r * clamp(sim.holdProgress, 0, 1), y + 0.55 * u); ctx.stroke();
    }
  }
  #text(s, x, y, size, alpha) {
    const { ctx, u } = this;
    ctx.globalAlpha = alpha;
    ctx.font = `900 ${size * u}px "Grandstander Variable", ui-rounded, sans-serif`;
    ctx.lineWidth = size * u * 0.26;
    ctx.strokeStyle = '#3b1d29';
    ctx.fillStyle = '#f6ecda';
    ctx.strokeText(s, x, y);
    ctx.fillText(s, x, y);
    ctx.globalAlpha = 1;
  }
  fluff(kind) {
    return FLUFF[kind];
  }
  /** Draws one item into a small canvas (hearts in the HUD). */
  stamp(kind, w, h) {
    const c = document.createElement('canvas'), [x, y, sw, sh] = SHAPES[kind].atlas;
    c.width = w * 3;
    c.height = h * 3;
    const s = Math.min(c.width / sw, c.height / sh);
    c.getContext('2d').drawImage(this.img.items, x, y, sw, sh, (c.width - sw * s) / 2, (c.height - sh * s) / 2, sw * s, sh * s);
    return c;
  }
}
