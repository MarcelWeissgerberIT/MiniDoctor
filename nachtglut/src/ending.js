// Epilog, Abspann und Ausblick in die Tiefe: gemalte Szenen mit Kamerafahrt auf einer 2D-Leinwand.
import { url } from './assets.js';

const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const SRC = { feuer: 'end_feuer', dunkel: 'intro_tal_dunkel', tal: 'intro_tal', morgen: 'end_morgen', tiefe: 'end_tiefe' };
// Zeilen auf die Aufnahme vo_end gelegt (Sekunden)
const VOICE = 19.17;
const LINES = [
  [0.4, 'feuer', 'Der <em>Nachtgießer</em> zerbrach.'],
  [2.9, 'feuer', 'Und die <em>Feuer</em>, die er getrunken hatte, stiegen auf.'],
  [6.6, 'tal', 'Eines nach dem anderen fanden sie heim ins Tal.'],
  [10.8, 'morgen', 'Im ersten Morgenlicht trat die <em>Köhlerin</em> aus dem Berg.'],
  [15, 'morgen', 'Ihre Glut war klein geblieben.'],
  [17.6, 'morgen', 'Doch sie hatte gereicht.'],
];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const ease = (k) => { k = clamp(k); return k * k * (3 - 2 * k); };
const seed = (i) => { const t = Math.sin(i * 127.1 + 311.7) * 43758.5453; return t - Math.floor(t); };

let cache;
export function preloadEnding() {
  if (!cache) {
    cache = {};
    for (const [k, n] of Object.entries(SRC)) { const i = new Image(); i.decoding = 'async'; i.src = url(`img/${n}.webp`); cache[k] = i; }
  }
  return cache;
}

const credits = (d) => {
  const block = (role, ...names) => `<div><small>${role}</small>${names.map((n) => `<b>${n}</b>`).join('')}</div>`;
  return `<h1>Nachtglut</h1>
    <p>Die Köhlerin erreichte Stufe ${d.level}${d.axe ? `<br>und führte die Waffe „${esc(d.axe)}“` : ''}</p>
    <h2>Es traten auf</h2>
    ${block('Die letzte Glut', 'Die Köhlerin')}
    ${block('Der alle Feuer trank', 'Der Nachtgießer')}
    ${block('Der sie ausläutete', 'Der Glöckner der Tiefe')}
    ${block('In den Stollen', 'Wurzler', 'Blindläufer', 'Sporenschleuder', 'Erzbrocken')}
    <h2>Hinter der Glut</h2>
    ${block('Welt, Spiel und Programm', 'Claude')}
    ${block('Figuren und Requisiten', 'Meshy')}
    ${block('Gemälde und Texturen', 'Higgsfield')}
    ${block('Musik', 'ElevenLabs Music')}
    ${block('Klänge', 'Mirelo')}
    ${block('Erzählstimme', 'Seed Audio')}
    ${block('3D-Technik', 'three.js')}
    ${block('Schriften', 'Grenze und Grenze Gotisch', 'von Omnibus-Type')}
    <p class="last">Im Tal brennen die Feuer wieder.<br>Danke, dass du sie heimgebracht hast.</p>`;
};

// again: Abspann vom Titelbild aus, ohne den Ausblick am Ende. Liefert 'deeper' oder 'title'.
export async function playEnding(box, audio, data, again = false) {
  const I = preloadEnding();
  box.innerHTML = '<canvas></canvas><p class="line"></p><div class="mask"><div class="roll"></div></div><div class="after" hidden><button class="btn big" data-go="deeper">Weiter in die Tiefe</button><button class="btn quiet" data-go="title">Zum Titelbild</button></div><button class="btn skip">Überspringen</button>';
  box.hidden = false;
  const $ = (s) => box.querySelector(s);
  const cv = $('canvas'), c = cv.getContext('2d'), line = $('.line'), roll = $('.roll'), skipB = $('.skip');
  const off = document.createElement('canvas'), o = off.getContext('2d');
  let W = 0, H = 0, D = 1, T = 0, last = performance.now(), dead = false, scene = 'feuer', sceneT = 0, dim = 0, dimTo = 0;
  let skipped; let onSkip = new Promise((r) => { skipped = r; });
  skipB.onclick = () => { audio.play('click'); skipped('skip'); };

  const cover = (g, im, fx, fy, z, below = 0) => { // below: darf unten ins Schwarze laufen, damit ein Punkt höher rückt
    const iw = im.naturalWidth, ih = im.naturalHeight, s = Math.max(W / iw, H / ih) * z, sw = W / s, sh = H / s;
    const sx = clamp(fx * iw - sw / 2, 0, iw - sw), sy = clamp(fy * ih - sh / 2, 0, ih - sh + below * sh);
    g.drawImage(im, sx, sy, sw, Math.min(sh, ih - sy), 0, 0, W, Math.min(sh, ih - sy) * s);
    return (x, y) => ({ x: (x * iw - sx) * s, y: (y * ih - sy) * s });
  };
  const glow = (x, y, r, col, a) => {
    if (r <= 0 || a <= 0) return;
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${col},${Math.min(1, a)})`); g.addColorStop(1, `rgba(${col},0)`);
    c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
  };
  const sparks = (n, t, a, m) => { // aufsteigende Funken über das ganze Bild
    if (calm) return;
    for (let i = 0; i < n; i++) {
      const life = 4 + seed(i) * 5, k = ((t + seed(i + 50) * 20) % life) / life;
      glow(seed(i + 9) * W + Math.sin(t * 0.9 + i) * m * 0.03, H * (1.05 - k * 1.1), 1.6 + seed(i + 7) * 3, '255,170,90', Math.sin(k * Math.PI) * a);
    }
  };
  const PATH = [[0.61, 0.66], [0.47, 0.55], [0.35, 0.47], [0.42, 0.4], [0.57, 0.36], [0.53, 0.28], [0.42, 0.25], [0.48, 0.19], [0.55, 0.16], [0.47, 0.12], [0.53, 0.06]];
  const paint = {
    feuer(t) {
      const k = ease(t / 6.4), at = cover(c, I.feuer, 0.5 - 0.02 * k, 0.72 - 0.42 * k, (H > W ? 1.3 : 1.12)), m = Math.min(W, H);
      c.globalCompositeOperation = 'lighter';
      const b = at(0.61, 0.64); glow(b.x, b.y, m * 0.3, '255,120,40', 0.24 + 0.08 * Math.sin(T * 11));
      if (!calm) for (let i = 0; i < 46; i++) { // Funken laufen auf der gemalten Flammenspur nach oben
        const u = ((T * 0.11 + seed(i)) % 1) * (PATH.length - 1), n = Math.min(PATH.length - 2, Math.floor(u)), f = u - n;
        const p = at(PATH[n][0] + (PATH[n + 1][0] - PATH[n][0]) * f + (seed(i + 20) - 0.5) * 0.045, PATH[n][1] + (PATH[n + 1][1] - PATH[n][1]) * f + (seed(i + 40) - 0.5) * 0.03);
        glow(p.x, p.y, 3 + seed(i + 60) * 6, '255,190,110', 0.75);
      }
    },
    tal(t) {
      const k = ease((t - 0.9) / 2.2), z = 1.12 - 0.02 * t, m = Math.min(W, H);
      const at = cover(c, I.dunkel, 0.53, 0.5, z), f = at(0.565, 0.61), R = Math.hypot(W, H) * 1.1 * k;
      if (R > 2) { // das Licht breitet sich vom Dorffeuer aus
        o.setTransform(D, 0, 0, D, 0, 0); o.globalCompositeOperation = 'source-over'; o.clearRect(0, 0, W, H); cover(o, I.tal, 0.53, 0.5, z);
        o.globalCompositeOperation = 'destination-in';
        const g = o.createRadialGradient(f.x, f.y, R * 0.45, f.x, f.y, R); g.addColorStop(0, '#000'); g.addColorStop(1, 'rgba(0,0,0,0)'); o.fillStyle = g; o.fillRect(0, 0, W, H);
        c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(off, 0, 0); c.setTransform(D, 0, 0, D, 0, 0);
      }
      c.globalCompositeOperation = 'lighter';
      const homes = [[0.565, 0.61], [0.64, 0.41], [0.69, 0.37], [0.22, 0.49], [0.44, 0.63], [0.5, 0.5], [0.75, 0.71], [0.68, 0.5], [0.3, 0.52], [0.62, 0.66]];
      homes.forEach((h, i) => {
        const p = at(...h), q = clamp((t - i * 0.16) / 1.3);
        if (!calm && q > 0 && q < 1) glow(p.x + Math.sin(q * 5 + i) * m * 0.05 * (1 - q), p.y - (1 - q) * (1 - q) * H * 0.8, m * 0.022, '255,180,100', 1);
        if (q >= 1) glow(p.x, p.y, m * (i ? 0.09 : 0.26), '255,140,60', (0.16 + 0.05 * Math.sin(T * 9 + i * 2)) + Math.max(0, 0.6 - (t - i * 0.16 - 1.3)));
      });
    },
    morgen(t) {
      const k = ease(t / 11), at = cover(c, I.morgen, 0.47 + 0.17 * k, 0.5 - 0.04 * k, 1.2 - 0.16 * k), m = Math.min(W, H);
      c.globalCompositeOperation = 'lighter';
      const s = at(0.79, 0.27), f = at(0.777, 0.58);
      glow(s.x, s.y, m * 0.6, '255,170,120', 0.1 + 0.16 * k); glow(f.x, f.y, m * 0.16, '255,140,50', 0.2 + 0.07 * Math.sin(T * 10));
      sparks(14, T, 0.7, m);
    },
    tiefe(t) {
      const k = ease(t / 11), z = 1.02 + 0.5 * k, m = Math.min(W, H);
      const at = cover(c, I.tiefe, 0.5, 0.5 + 0.36 * k, z, 0.5 * k), foot = at(0, 1).y;
      const f = c.createLinearGradient(0, foot - H * 0.16, 0, foot); f.addColorStop(0, 'rgba(4,9,11,0)'); f.addColorStop(1, '#04090b'); c.fillStyle = f; c.fillRect(0, foot - H * 0.16, W, H * 0.16 + 1);
      c.globalCompositeOperation = 'lighter';
      const e = at(0.51, 0.815), l = at(0.215, 0.875), pulse = 0.5 + 0.5 * Math.sin(T * 1.7);
      glow(e.x, e.y, m * (0.1 + 0.1 * pulse), '255,30,16', 0.35 + 0.45 * pulse); glow(l.x, l.y, m * 0.2, '255,150,60', 0.2 + 0.06 * Math.sin(T * 12));
    },
  };
  const frame = (now) => {
    if (dead) return;
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000); last = now; T += dt; sceneT += dt;
    dim += (dimTo - dim) * (1 - Math.exp(-dt * 1.4));
    const dpr = Math.min(devicePixelRatio || 1, 2), w = cv.clientWidth, h = cv.clientHeight;
    if (!w || !h) return;
    if (w !== W || h !== H || dpr !== D) { W = w; H = h; D = dpr; cv.width = off.width = Math.round(w * dpr); cv.height = off.height = Math.round(h * dpr); }
    c.setTransform(D, 0, 0, D, 0, 0); c.globalCompositeOperation = 'source-over'; c.fillStyle = '#04090b'; c.fillRect(0, 0, W, H);
    const need = scene === 'tal' ? [I.tal, I.dunkel] : [I[scene]];
    if (need.every((i) => i.complete && i.naturalWidth)) paint[scene](calm ? 99 : sceneT);
    c.globalCompositeOperation = 'source-over';
    const g = c.createLinearGradient(0, H * 0.5, 0, H); g.addColorStop(0, 'rgba(4,9,11,0)'); g.addColorStop(0.8, 'rgba(4,9,11,.86)'); g.addColorStop(1, 'rgba(4,9,11,.94)');
    c.fillStyle = g; c.fillRect(0, H * 0.5, W, H * 0.5);
    if (dim > 0.01) { c.fillStyle = `rgba(4,9,11,${dim})`; c.fillRect(0, 0, W, H); c.globalCompositeOperation = 'lighter'; sparks(26, T, 0.8 * dim, Math.min(W, H)); c.globalCompositeOperation = 'source-over'; }
    const black = 1 - sceneT / 0.6;
    if (black > 0) { c.fillStyle = `rgba(4,9,11,${Math.min(1, black)})`; c.fillRect(0, 0, W, H); }
  };
  requestAnimationFrame(frame);
  const show = (s) => { if (scene !== s) { scene = s; sceneT = 0; } };
  const say = (html) => { line.innerHTML = html; line.classList.remove('in'); void line.offsetWidth; if (html) line.classList.add('in'); };

  // 1. Epilog
  audio.playMusic('music_end');
  await Promise.race([wait(1400), onSkip]);
  const len = (await Promise.race([audio.voice('vo_end'), wait(2500).then(() => 0)])) || VOICE;
  const t0 = T;
  let at = -1;
  const over = (async () => {
    for (;;) {
      const t = ((T - t0) / len) * VOICE;
      let n = -1; LINES.forEach((l, i) => { if (t >= l[0]) n = i; });
      if (n !== at) { at = n; show(LINES[n][1]); say(LINES[n][2]); }
      if (t > VOICE + 1.8 || dead) return 'done';
      if (await Promise.race([wait(60), onSkip]) === 'skip') return 'skip';
    }
  })();
  if (await over === 'skip') { audio.stopVoice(); onSkip = new Promise((r) => { skipped = r; }); }

  // 2. Abspann: läuft von selbst, Halten macht ihn schneller
  say(''); show('morgen'); if (sceneT < 9) sceneT = 9;
  dimTo = 0.74;
  roll.innerHTML = credits(data);
  let fast = false, y = 0;
  const press = (v) => () => { fast = v; };
  box.onpointerdown = press(true); box.onpointerup = box.onpointercancel = box.onpointerleave = press(false);
  await new Promise((done) => {
    onSkip.then(done);
    let prev = T;
    const step = () => {
      if (dead) return done();
      const dt = T - prev; prev = T;
      const h = roll.parentNode.clientHeight, total = roll.offsetHeight + h * 0.55; // am Ende bleibt der Schlusssatz in der Bildmitte stehen
      y += dt * Math.max(34, h * 0.062) * (fast ? 5 : 1);
      roll.style.transform = `translateY(${Math.round((h - Math.min(y, total)) * 10) / 10}px)`;
      if (y >= total + h * 0.2) return done();
      requestAnimationFrame(step);
    };
    step();
  });
  box.onpointerdown = box.onpointerup = box.onpointercancel = box.onpointerleave = null;
  roll.classList.add('out');
  let go = 'title';
  if (!again) {
    // 3. Ausblick: Es geht weiter
    await wait(500);
    roll.innerHTML = ''; skipB.hidden = true; dimTo = 0; show('tiefe');
    audio.playMusic('music_mine');
    const click = new Promise((r) => { box.querySelectorAll('[data-go]').forEach((b) => { b.onclick = () => { audio.play('click'); r(b.dataset.go); }; }); });
    say('Aber der Schacht endet nicht hier. Tief unten <em>glimmt</em> noch etwas.');
    line.classList.add('up'); $('.after').hidden = false;
    audio.voice('vo_end2');
    go = await click;
    audio.stopVoice();
  }
  return { go, close() { dead = true; box.hidden = true; box.innerHTML = ''; } };
}
