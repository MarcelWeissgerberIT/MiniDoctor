// Higgsfield music and effects through Web Audio, plus a tiny synthesized
// glockenspiel that climbs with the streak.
const FILES = ['land', 'squeak', 'fall', 'level', 'over', 'drop', 'music'];
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];

export class Audio {
  constructor(prefs) {
    this.prefs = prefs;
    this.buffers = {};
  }
  /** Must run inside a user gesture: phones keep audio locked until then. */
  unlock() {
    if (this.ctx) return void this.ctx.resume?.();
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    this.ctx = new Ctx();
    this.fx = this.ctx.createGain();
    this.mus = this.ctx.createGain();
    this.fx.connect(this.ctx.destination);
    this.mus.connect(this.ctx.destination);
    this.apply();
    for (const f of FILES)
      fetch(`assets/stack/${f}.mp3`)
        .then((r) => r.arrayBuffer())
        .then((b) => this.ctx.decodeAudioData(b))
        .then((b) => {
          this.buffers[f] = b;
          if (f === 'music') this.#loop(b);
        })
        .catch(() => {}); // the game is fully playable without sound
  }
  #loop(buffer) {
    const s = this.ctx.createBufferSource();
    s.buffer = buffer;
    s.loop = true;
    s.connect(this.mus);
    s.start();
  }
  apply() {
    if (!this.ctx) return;
    this.fx.gain.value = this.prefs.sound ? 0.9 : 0;
    this.mus.gain.setTargetAtTime(this.prefs.music ? (this.ducked ? 0.1 : 0.3) : 0, this.ctx.currentTime, 0.15);
  }
  duck(on) {
    this.ducked = on;
    this.apply();
  }
  suspend(on) {
    if (this.ctx) on ? this.ctx.suspend() : this.ctx.resume();
  }
  play(name, { rate = 1, gain = 1 } = {}) {
    if (!this.buffers[name]) return;
    const s = this.ctx.createBufferSource(), g = this.ctx.createGain();
    s.buffer = this.buffers[name];
    s.playbackRate.value = rate;
    g.gain.value = gain;
    s.connect(g).connect(this.fx);
    s.start();
  }
  chime(step) {
    if (!this.ctx) return;
    const n = Math.min(step, SCALE.length) - 1;
    [0, 7].forEach((add, i) => {
      const t = this.ctx.currentTime + i * 0.07;
      const f = 659.3 * 2 ** ((SCALE[n] + add) / 12);
      for (const [mul, vol] of [[1, 0.2], [2.76, 0.05]]) {
        const o = this.ctx.createOscillator(), g = this.ctx.createGain();
        o.frequency.value = f * mul;
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(vol, t + 0.004);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
        o.connect(g).connect(this.fx);
        o.start(t);
        o.stop(t + 0.75);
      }
    });
  }
}
