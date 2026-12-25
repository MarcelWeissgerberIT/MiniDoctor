// Touch (dynamischer Joystick links, Knöpfe rechts), Tastatur und Maus in einer Schnittstelle.
export class Input {
  constructor(hud) {
    this.move = { x: 0, y: 0 };
    this.held = new Set();      // gedrückte Aktionen
    this.queue = [];            // frisch ausgelöste Aktionen
    this.keys = new Set();
    this.aim = null;            // Mausposition in Pixeln
    const zone = hud.el.stick, knob = hud.el.knob, base = hud.el.stickbase;
    let id = null, ox = 0, oy = 0;
    const R = 52;
    const setStick = (x, y) => {
      const l = Math.hypot(x, y), k = l > R ? R / l : 1;
      knob.style.transform = `translate(${x * k}px, ${y * k}px)`;
      const m = Math.min(1, l / R);
      this.stick = l > 7 ? { x: (x / l) * m, y: (y / l) * m } : null;
      // Der Ankerpunkt wandert mit, wenn der Daumen weiter zieht
      if (l > R * 1.5) { ox += x - (x / l) * R * 1.5; oy += y - (y / l) * R * 1.5; base.style.left = ox + 'px'; base.style.top = oy + 'px'; }
    };
    zone.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') { if (e.button === 0) { this.aim = { x: e.clientX, y: e.clientY }; this.press('attack'); } return; }
      if (id !== null) return;
      id = e.pointerId; zone.setPointerCapture(id);
      ox = e.clientX; oy = e.clientY;
      base.style.left = ox + 'px'; base.style.top = oy + 'px';
      base.classList.add('on'); setStick(0, 0);
    });
    zone.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse') { this.aim = { x: e.clientX, y: e.clientY }; return; }
      if (e.pointerId === id) setStick(e.clientX - ox, e.clientY - oy);
    });
    const end = (e) => {
      if (e.pointerType === 'mouse') { this.release('attack'); return; }
      if (e.pointerId !== id) return;
      id = null; this.stick = null; base.classList.remove('on'); knob.style.transform = '';
      base.style.left = base.style.top = '';
    };
    zone.addEventListener('pointerup', end); zone.addEventListener('pointercancel', end);
    for (const b of hud.root.querySelectorAll('[data-act]')) {
      const a = b.dataset.act;
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); if (e.pointerType !== 'mouse') this.aim = null; b.setPointerCapture(e.pointerId); b.classList.add('down'); this.press(a); });
      const up = () => { b.classList.remove('down'); this.release(a); };
      b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up);
    }
    const KEY = { KeyJ: 'attack', Space: 'attack', Digit1: 'lance', KeyK: 'lance', Digit2: 'whirl', KeyL: 'whirl', Digit3: 'quake', KeyO: 'quake', ShiftLeft: 'roll', ShiftRight: 'roll', KeyQ: 'potion', KeyE: 'use', Enter: 'use', KeyI: 'bag', Tab: 'bag', Escape: 'pause', KeyP: 'pause', KeyM: 'mute' };
    addEventListener('keydown', (e) => {
      if (e.repeat) { if (KEY[e.code]) e.preventDefault(); return; }
      this.keys.add(e.code);
      if (KEY[e.code]) { if (e.target?.tagName === 'BUTTON' && (e.code === 'Space' || e.code === 'Enter')) return; e.preventDefault(); this.press(KEY[e.code]); }
    });
    addEventListener('keyup', (e) => { this.keys.delete(e.code); if (KEY[e.code]) this.release(KEY[e.code]); });
    addEventListener('blur', () => this.reset());
    addEventListener('contextmenu', (e) => e.preventDefault());
  }
  press(a) { this.held.add(a); this.queue.push(a); }
  release(a) { this.held.delete(a); }
  reset() { this.held.clear(); this.queue.length = 0; this.keys.clear(); this.stick = null; }
  poll() {
    const k = this.keys;
    let x = 0, y = 0;
    if (k.has('KeyA') || k.has('ArrowLeft')) x--;
    if (k.has('KeyD') || k.has('ArrowRight')) x++;
    if (k.has('KeyW') || k.has('ArrowUp')) y--;
    if (k.has('KeyS') || k.has('ArrowDown')) y++;
    if (this.stick) { x = this.stick.x; y = this.stick.y; } else if (x && y) { x *= 0.7071; y *= 0.7071; }
    this.move.x = x; this.move.y = y;
    const q = this.queue; this.queue = [];
    return q;
  }
}
