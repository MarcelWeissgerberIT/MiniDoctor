// Geräusche werden live erzeugt (weiche, matschige Klänge), Musik kommt aus zwei Dateien.
let ac, out, noiseBuf, muted = false; const music = {}; let cur = null;
export function unlock() {
  if (ac) { ac.resume?.(); return; }
  try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
  out = ac.createDynamicsCompressor(); const g = ac.createGain(); g.gain.value = .5; out.connect(g).connect(ac.destination);
  noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}
export function setMuted(m) { muted = m; for (const k in music) music[k].muted = m; }
export function play(name) {
  if (cur === name) return; cur = name;
  for (const k in music) if (k !== name) music[k].pause();
  if (!name) return; const m = music[name] ||= Object.assign(new Audio(`assets/${name}.mp3`), { loop: true, volume: .32 }); m.muted = muted; m.currentTime = 0; m.play().catch(() => { cur = null; });
}
export function pauseMusic(p) { const m = music[cur]; if (m) p ? m.pause() : m.play().catch(() => {}); }
const last = {};
function tone(f0, f1, T, v, type = 'sine', t = 0) { const o = ac.createOscillator(), g = ac.createGain(), n = ac.currentTime + t; o.type = type; o.frequency.setValueAtTime(f0, n); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), n + T); g.gain.setValueAtTime(0, n); g.gain.linearRampToValueAtTime(v, n + .008); g.gain.exponentialRampToValueAtTime(.001, n + T); o.connect(g).connect(out); o.start(n); o.stop(n + T + .02); }
function squish(f, T, v, q = 1.2, type = 'lowpass', t = 0) { const s = ac.createBufferSource(), b = ac.createBiquadFilter(), g = ac.createGain(), n = ac.currentTime + t; s.buffer = noiseBuf; b.type = type; b.Q.value = q; b.frequency.setValueAtTime(f, n); b.frequency.exponentialRampToValueAtTime(Math.max(60, f * .25), n + T); g.gain.setValueAtTime(v, n); g.gain.exponentialRampToValueAtTime(.001, n + T); s.connect(b).connect(g).connect(out); s.start(n, Math.random() * .6); s.stop(n + T); }
const S = {
  hit: v => { squish(900, .1, .5 * v, 3); tone(170, 70, .1, .4 * v); }, ko: v => { squish(1400, .4, .8 * v, 2); tone(260, 45, .45, .6 * v, 'triangle'); }, shoot: v => { tone(420, 160, .08, .22 * v, 'triangle'); squish(1800, .05, .2 * v); },
  lob: v => tone(220, 520, .18, .22 * v), boom: v => { squish(700, .3, .8 * v); tone(120, 40, .3, .6 * v); }, cone: v => squish(1500, .14, .42 * v, 1, 'bandpass'), ring: v => { tone(300, 90, .3, .35 * v, 'triangle'); squish(1100, .22, .35 * v); },
  dash: v => squish(2400, .24, .35 * v, 1, 'bandpass'), roll: v => { squish(600, .2, .35 * v, 4); }, tramp: v => { tone(140, 620, .3, .4 * v, 'triangle'); }, land: v => { squish(500, .1, .4 * v); }, pick: v => tone(520, 880, .07, .2 * v), grow: v => { tone(300, 600, .16, .3 * v); tone(450, 900, .2, .3 * v, 'sine', .1); },
  bug: v => { tone(900, 1500, .09, .2 * v); tone(1300, 1900, .1, .14 * v, 'sine', .06); }, smash: v => { squish(2200, .16, .5 * v, 1, 'bandpass'); tone(190, 60, .12, .3 * v, 'square'); }, special: v => { tone(200, 700, .22, .3 * v, 'triangle'); squish(2000, .2, .25 * v); }, heal: v => { tone(500, 760, .16, .16 * v); },
  count: () => tone(440, 430, .14, .35, 'triangle'), go: () => { tone(660, 650, .3, .4, 'triangle'); tone(990, 980, .3, .2, 'triangle'); }, good: () => [523, 659, 784].forEach((f, i) => tone(f, f, .2, .3, 'triangle', i * .09)), bad: () => [392, 330, 262].forEach((f, i) => tone(f, f * .97, .24, .3, 'triangle', i * .11)), click: () => { squish(1200, .05, .35, 2); tone(300, 200, .05, .2); },
  win: () => [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, f, .26, .34, 'triangle', i * .13)), lose: () => [440, 392, 349, 262].forEach((f, i) => tone(f, f * .96, .34, .3, 'triangle', i * .2)),
};
export function sfx(n, v = 1) { if (!ac || muted || v < .04 || !S[n]) return; const t = ac.currentTime; if (t - (last[n] || -1) < .035) return; last[n] = t; S[n](v); }
