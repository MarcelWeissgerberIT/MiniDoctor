import { url } from './assets.js';

const SFX = ['swing', 'hit_wood', 'hit_rock', 'whirl', 'lance', 'slam', 'roll', 'potion', 'die_husk', 'die_spore', 'die_brute', 'screech',
  'bell', 'roar', 'coins', 'drop', 'rare', 'chest', 'levelup', 'step', 'click', 'hurt', 'spit', 'pour', 'shatter', 'furnace'];
const GAIN = { swing: 0.4, step: 0.13, click: 0.5, hit_wood: 0.75, hit_rock: 0.6, screech: 0.32, coins: 0.45, die_husk: 0.6, die_spore: 0.7, die_brute: 0.7, roll: 0.5, hurt: 0.55, spit: 0.45, whirl: 0.6, lance: 0.5, slam: 0.8, pour: 0.75, shatter: 1, furnace: 0.75 };

export class Audio {
  constructor() { this.buffers = {}; this.last = {}; this.music = null; this.wanted = null; this.muted = false; this.raw = {}; }

  // Dateien schon beim Laden holen, dekodiert wird nach der ersten Berührung.
  preload() {
    for (const n of [...SFX, 'music_title', 'vo_intro']) this.raw[n] = fetch(url(`audio/${n}.mp3`)).then((r) => r.arrayBuffer()).catch(() => null);
  }

  // iPhone: ohne das hier schweigt Web-Ton, solange der Lautlos-Schalter an ist.
  ignoreSilentSwitch() {
    if (navigator.audioSession) { try { navigator.audioSession.type = 'playback'; } catch { /* älteres iOS: Umweg unten */ } }
    if (!(navigator.audioSession || navigator.maxTouchPoints)) return;
    if (!this.tag) {
      const t = this.tag = document.createElement('audio');
      t.src = url('audio/silence.mp3'); t.loop = true; t.preload = 'auto'; t.playsInline = true;
      t.setAttribute('playsinline', ''); t.setAttribute('x-webkit-airplay', 'deny');
      t.style.display = 'none';
      document.body.append(t);
    }
    if (this.tag.paused && !document.hidden) this.tag.play().catch(() => {});
  }

  // Muss aus einer Berührung heraus laufen; darf beliebig oft aufgerufen werden.
  unlock() {
    this.ignoreSilentSwitch();
    if (this.ctx) {
      if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const c = this.ctx = new AC();
    c.resume().catch(() => {});
    this.master = c.createGain();
    this.master.gain.value = this.muted ? 0 : 1;
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 5;
    this.master.connect(comp).connect(c.destination);
    this.sfxBus = c.createGain();
    this.musicBus = c.createGain(); this.musicBus.gain.value = 0.75;
    this.duck = c.createGain();
    this.sfxBus.connect(this.master);
    this.musicBus.connect(this.duck).connect(this.master);
    // Höhlenhall
    const len = c.sampleRate * 1.8, ir = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2); }
    const conv = c.createConvolver(); conv.buffer = ir;
    const wet = c.createGain(); wet.gain.value = 0.16;
    this.sfxBus.connect(conv).connect(wet).connect(this.master);
    for (const n of SFX) this.load(n);
    if (this.wanted) this.playMusic(this.wanted);
    this.startAmb();
  }

  async load(n) {
    if (this.buffers[n]) return this.buffers[n];
    try {
      const raw = await (this.raw[n] ??= fetch(url(`audio/${n}.mp3`)).then((r) => r.arrayBuffer()));
      const b = await this.ctx.decodeAudioData(raw.slice(0));
      if (!n.startsWith('music_')) this.buffers[n] = b;
      return b;
    } catch { delete this.raw[n]; return null; } // beim nächsten Mal neu holen
  }

  play(n, { vol = 1, rate = 1, vary = 0.08, pan = 0, gap = 0.04 } = {}) {
    const c = this.ctx, b = this.buffers[n];
    if (!c || !b || c.state !== 'running') return;
    if (c.currentTime - (this.last[n] || -1) < gap) return;
    this.last[n] = c.currentTime;
    const s = c.createBufferSource(); s.buffer = b;
    s.playbackRate.value = rate * (1 + (Math.random() * 2 - 1) * vary);
    const g = c.createGain(); g.gain.value = vol * (GAIN[n] ?? 0.8);
    s.connect(g);
    if (c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = Math.max(-0.8, Math.min(0.8, pan)); g.connect(p).connect(this.sfxBus); } else g.connect(this.sfxBus);
    s.start();
  }

  async playMusic(n) {
    this.wanted = n;
    if (!this.ctx || this.music?.name === n) return;
    const prev = this.music;
    const me = this.music = { name: n };
    const c = this.ctx;
    if (prev?.g) { prev.g.gain.setTargetAtTime(0, c.currentTime, 0.6); prev.s.stop(c.currentTime + 3); }
    if (!n) return;
    const b = await this.load(n);
    if (!b || this.music !== me) return;
    me.s = c.createBufferSource(); me.s.buffer = b; me.s.loop = true;
    me.g = c.createGain(); me.g.gain.value = 0;
    me.g.gain.setTargetAtTime(1, c.currentTime, 0.8);
    me.s.connect(me.g).connect(this.musicBus); me.s.start();
  }

  async startAmb() {
    const b = await this.load('amb');
    if (!b) return;
    const s = this.ctx.createBufferSource(); s.buffer = b; s.loop = true;
    const g = this.ctx.createGain(); g.gain.value = 0.6;
    s.connect(g).connect(this.master); s.start();
  }

  // Erzählstimme: Musik kurz absenken. Gibt die Länge in Sekunden zurück.
  async voice(n) {
    if (!this.ctx) return 0;
    this.stopVoice();
    const token = this.vtoken = {};
    const b = await this.load(n);
    if (!b || this.vtoken !== token) return 0;
    const c = this.ctx, s = c.createBufferSource(); s.buffer = b;
    const g = c.createGain(); g.gain.value = 1.15;
    s.connect(g).connect(this.master); s.start();
    this.vsrc = s;
    this.duck.gain.setTargetAtTime(0.35, c.currentTime, 0.2);
    s.onended = () => { if (this.vsrc === s) { this.vsrc = null; this.duck.gain.setTargetAtTime(1, c.currentTime, 0.6); } };
    return b.duration;
  }
  stopVoice() { this.vtoken = null; const s = this.vsrc; if (s) { this.vsrc = null; s.stop(); this.duck.gain.setTargetAtTime(1, this.ctx.currentTime, 0.3); } }

  // Testton im Pausenmenü: einmal über Web-Audio, einmal über ein gewöhnliches Audio-Element.
  test() {
    this.unlock();
    const c = this.ctx;
    if (c) {
      try {
        const o = c.createOscillator(), g = c.createGain(), t = c.currentTime;
        o.frequency.value = 660;
        g.gain.setValueAtTime(1e-4, t); g.gain.exponentialRampToValueAtTime(0.3, t + 0.03); g.gain.exponentialRampToValueAtTime(1e-4, t + 0.6);
        o.connect(g).connect(c.destination); o.start(t); o.stop(t + 0.65);
      } catch { /* dann eben nur die Glocke */ }
    }
    try {
      const a = this.testTag ??= new window.Audio(url('audio/bell.mp3'));
      a.currentTime = 0;
      a.play().then(() => { this.tagOk = true; }, () => { this.tagOk = false; });
    } catch { this.tagOk = false; }
  }
  status() {
    const c = this.ctx;
    if (!c) return window.AudioContext || window.webkitAudioContext ? 'noch nicht gestartet' : 'auf diesem Gerät nicht verfügbar';
    const n = SFX.filter((k) => this.buffers[k]).length;
    return `${c.state === 'running' ? 'läuft' : `gesperrt (${c.state})`}, ${n} von ${SFX.length} Klängen geladen${this.tagOk === false ? ', Glockenton blockiert' : this.tagOk ? ', Glockenton gestartet' : ''}`;
  }

  setMuted(m) { this.muted = m; if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 1, this.ctx.currentTime, 0.05); }
  suspend() { this.tag?.pause(); this.ctx?.suspend().catch(() => {}); }
  resume() { this.tag?.play().catch(() => {}); this.ctx?.resume().catch(() => {}); }
}
