import './style.css';
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { loadAll, loadFinal, url } from './assets.js';
import { Hud } from './hud.js';
import { Input } from './input.js';
import { Audio } from './audio.js';
import { Game } from './game.js';
import { isFinalDepth } from './dungeon.js';
import { playEnding, preloadEnding } from './ending.js';
import { INTRO, preloadIntro, introScene } from './intro.js';

const $ = (id) => document.getElementById(id);
const store = { get: (k) => { try { return localStorage.getItem('nachtglut.' + k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem('nachtglut.' + k, v); } catch { /* egal */ } } };
for (const [k, f] of [['skills', 'skills'], ['items', 'items'], ['keyl', 'key_l'], ['keyp', 'key_p']]) document.documentElement.style.setProperty('--' + k, `url("${url(`img/${f}.webp`)}")`);
const touch = matchMedia('(pointer: coarse)').matches;
$('controls').textContent = touch
  ? 'Links ziehen: laufen. Rechts: Angriff halten, Fähigkeiten tippen. Am besten im Querformat und mit Kopfhörern.'
  : 'WASD laufen, Maus oder J angreifen, 1 bis 3 Fähigkeiten, Umschalt Rolle, Q Trank, E benutzen, I Tasche.';

const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: false, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.25;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

const audio = new Audio();
audio.setMuted(store.get('muted') === '1');
const hud = new Hud();
const input = new Input(hud);
let game, composer, bloom;

// ---------- Grafikstufen: automatisch herunterregeln, wenn das Gerät nicht mitkommt ----------
const LEVELS = [
  { name: 'sparsam', dpr: 0.85, bloom: false, shadow: false, lights: 1 },
  { name: 'mittel', dpr: 1.15, bloom: false, shadow: true, lights: 2 },
  { name: 'hoch', dpr: 1.4, bloom: true, shadow: true, lights: 3 },
  { name: 'sehr hoch', dpr: 2, bloom: true, shadow: true, lights: 4 },
];
let auto = store.get('quality') === null;
let q = auto ? (touch ? 2 : 3) : Math.min(3, Math.max(0, +store.get('quality') || 0));
function applyQuality() {
  const L = LEVELS[q];
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, L.dpr));
  game.sun.castShadow = L.shadow;
  game.lights.forEach((l, i) => { l.visible = i < L.lights; });
  resize();
}
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  composer?.setPixelRatio(renderer.getPixelRatio());
  composer?.setSize(w, h);
  game?.resize(w, h);
}
addEventListener('resize', resize);

let slow = 0, frames = 0, acc = 0;
function watchSpeed(dt) {
  if (!auto || game.paused || document.hidden || dt > 0.4) return;
  frames++; acc += dt;
  if (acc < 1.5) return;
  const fps = frames / acc; frames = acc = 0;
  slow = fps < 40 ? slow + 1 : 0;
  if (slow >= 2 && q > 0) { q--; slow = 0; applyQuality(); }
}

// ---------- Schleife ----------
let last = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
  if (game.running) watchSpeed((now - last) / 1000);
  last = now;
  if (!game.running || document.hidden || game.lost) return;
  game.update(dt);
  if (!game.running) return;
  if (LEVELS[q].bloom) composer.render(); else renderer.render(game.scene, game.camera);
}

const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
async function fadeTo(fn) { $('fade').classList.add('on'); await wait(470); await fn(); await wait(60); $('fade').classList.remove('on'); }
const quick = async (on) => { $('fade').classList.add('quick'); $('fade').classList.toggle('on', on); await wait(170); };
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
let travelling = false;
// how: 'jump' = Sprung in den Schacht, 'rise' = vom Boss zurück nach oben, 'fall' = Spielbeginn, 'kindle' = nach dem Tod
async function travel(depth, how = 'jump') {
  if (travelling) return;
  travelling = true;
  const ready = isFinalDepth(depth) ? Promise.race([loadFinal(), wait(15000)]) : null;
  if (ready) preloadEnding();
  try {
    if (calm) { game.setPaused(true); await ready; await fadeTo(() => game.enter(depth)); hud.banner(`Sohle ${depth}`, game.place); return; }
    if (how === 'jump') { hud.cine(true); await game.play('jump', 1.25, 0.2); }
    if (how === 'rise') { hud.cine(true); await game.play('rise', 1.2, 0.2); }
    await quick(true);
    await ready;
    game.enter(depth); // baut die neue Sohle, solange das Bild schwarz ist
    hud.cine(true);
    if (how === 'kindle') {
      const done = game.play('kindle', 1.5); await quick(false); await done;
    } else {
      const fall = game.play('shaft', 2.9, 0.2, how === 'rise'); await quick(false); await fall;
      await quick(true); $('fall').hidden = true;
      const done = game.play('land', 1.3); await quick(false); await done;
    }
  } finally {
    travelling = false;
    if (game.cine) game.endCine();
    $('fade').classList.remove('on', 'quick');
  }
}
// Nach dem Endboss: Epilog, Abspann, dann geht es mit allem Fortschritt endlos weiter.
async function finale() {
  if (travelling) return;
  travelling = true;
  const next = game.depth + 1;
  let end;
  try {
    preloadEnding();
    hud.cine(true); hud.use(null);
    await game.play('ascend', 1.9, 0.2);
    game.hero.won = true; game.depth = next; game.hero.best = Math.max(game.hero.best, next); game.save();
    await fadeTo(() => { game.running = false; $('hud').hidden = true; $('ending').hidden = false; });
    end = await playEnding($('ending'), audio, creditData(game.hero));
  } finally {
    travelling = false;
    if (game.cine) game.endCine();
  }
  if (end.go === 'title') { await fadeTo(() => { end.close(); toTitle(); }); return; }
  await quick(true); end.close(); $('hud').hidden = false;
  await travel(next, 'fall');
}
const creditData = (h) => ({ level: h.level, axe: h.equip.waffe?.name });
addEventListener('pointerdown', () => { if (game?.cine) game.skipFall(); });

function meta(a) {
  if (a === 'mute') { audio.setMuted(!audio.muted); store.set('muted', audio.muted ? '1' : '0'); return; }
  if (hud.open) { if (hud.closable) { hud.closable = false; hud.hide(); game.setPaused(false); } return; }
  if (game.hero.dead || !game.running || travelling) return;
  audio.play('click');
  const close = () => { audio.play('click'); hud.closable = false; hud.hide(); game.setPaused(false); };
  game.setPaused(true);
  hud.closable = true;
  if (a === 'bag') { game.hero.fresh = 0; hud.bag(game.hero, game.bagApi(close)); return; }
  const draw = () => hud.pause({ depth: game.depth, best: game.hero.best, muted: audio.muted, sound: audio.status(), quality: auto ? `automatisch (${LEVELS[q].name})` : LEVELS[q].name, on: (k) => {
    if (k === 'resume') close();
    if (k === 'mute') { audio.setMuted(!audio.muted); store.set('muted', audio.muted ? '1' : '0'); draw(); }
    if (k === 'tone') { audio.test(); setTimeout(() => { if (document.querySelector('#panel [data-k="tone"]')) draw(); }, 900); }
    if (k === 'quality') { if (auto) { auto = false; q = 0; } else if (q === 3) { auto = true; q = touch ? 2 : 3; } else q++; if (auto) { try { localStorage.removeItem('nachtglut.quality'); } catch { /* egal */ } } else store.set('quality', String(q)); applyQuality(); draw(); }
    if (k === 'full') fullscreen(true);
    if (k === 'quit') { game.save(); hud.closable = false; hud.hide(); fadeTo(toTitle); }
  } });
  draw();
}
function fullscreen(toggle) {
  const d = document;
  if (d.fullscreenElement) { if (toggle) d.exitFullscreen(); return; }
  d.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).then(() => screen.orientation?.lock?.('landscape')).catch(() => {});
}

function toTitle() {
  game.running = false;
  $('hud').hidden = true;
  $('title').hidden = false;
  audio.playMusic('music_title');
  const s = Game.peek();
  $('continue').hidden = !s;
  if (s) $('continue').textContent = `Weiter: Sohle ${s.depth}, Stufe ${s.level}`;
  $('credits').hidden = !s?.won;
  $('tagline').textContent = s?.won ? 'Im Tal brennen die Feuer wieder. Doch tief unten glimmt noch etwas.' : 'Im Tal sind die Feuer erloschen. Eine Glut ist übrig.';
  $('start').textContent = s ? 'Neu beginnen' : 'Hinabsteigen';
}
async function intro() {
  const box = $('intro'), p = box.querySelector('p');
  const say = (line) => {
    if (p.textContent === line) return;
    p.innerHTML = line.replace(/Glocke|Feuer|Glut|Köhlerin/, '<em>$&</em>');
    p.classList.remove('in'); void p.offsetWidth; p.classList.add('in');
  };
  p.textContent = '';
  box.hidden = false;
  say(INTRO[0][1]);
  const scene = introScene(box, audio);
  let skip = false;
  const stop = new Promise((r) => { $('skip').onclick = () => { skip = true; r(); }; });
  const t0 = performance.now();
  const len = (await Promise.race([audio.voice('vo_intro'), wait(2500).then(() => 0)])) || 15;
  while (!skip) {
    const t = (performance.now() - t0) / 1000 / len;
    if (t > 1.03) break;
    scene.set(t, len);
    say(INTRO.filter((l) => l[0] <= t).pop()[1]);
    await Promise.race([wait(50), stop]);
  }
  audio.stopVoice();
  scene.stop();
  box.hidden = true;
}
let busy = false;
async function begin(cont) {
  if (busy) return;
  busy = true;
  audio.unlock(); audio.play('click');
  if (touch) fullscreen();
  const s = cont && Game.peek();
  if (s) game.restore(s); else game.resetHero();
  await fadeTo(async () => { $('title').hidden = true; });
  if (!s) await intro();
  $('hud').hidden = false;
  await travel(s ? s.depth : 1, 'fall');
  busy = false;
}

// ---------- Start ----------
async function boot() {
  audio.preload();
  await loadAll((k) => { document.querySelector('#loadbar i').style.transform = `scaleX(${k})`; });
  await Promise.race([document.fonts?.ready, wait(2000)]);
  game = new Game({ renderer, hud, input, audio });
  game.travel = travel;
  game.onMeta = meta;
  game.onEnding = finale;
  composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: touch ? 2 : 4 }));
  composer.addPass(new RenderPass(game.scene, game.camera));
  bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.45, 0.5, 0.8);
  // Ungültige Pixel (NaN/unendlich) dürfen nicht in den Weichzeichner: Einer genügt, und das ganze Bild wird schwarz.
  bloom.materialHighPassFilter.fragmentShader = bloom.materialHighPassFilter.fragmentShader.replace('vec4 texel = texture2D( tDiffuse, vUv );', `vec4 texel = texture2D( tDiffuse, vUv );
    uvec4 bits = floatBitsToUint( texel ) & 0x7fffffffu;
    if ( max( max( bits.r, bits.g ), max( bits.b, bits.a ) ) >= 0x7f800000u ) texel = vec4( 0.0, 0.0, 0.0, 1.0 );
    texel.rgb = clamp( texel.rgb, 0.0, 24.0 );`);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  applyQuality();
  // Nimmt das Gerät uns die Grafik weg: sichern, anhalten, bei Rückkehr weiterspielen
  let giveUp;
  $('reload').onclick = () => location.reload();
  $('view').addEventListener('webglcontextlost', () => {
    if (!game.running) return;
    game.save(); game.lost = true;
    giveUp = setTimeout(() => { $('lost').hidden = false; }, 2500);
  });
  $('view').addEventListener('webglcontextrestored', () => {
    clearTimeout(giveUp); $('lost').hidden = true; game.lost = false;
    if (auto && q > 0) q--;
    applyQuality();
  });
  $('loadbar').hidden = true; $('menu').hidden = false;
  if (!Game.peek()) preloadIntro();
  $('continue').onclick = () => begin(true);
  $('start').onclick = () => begin(false);
  $('credits').onclick = async () => {
    if (busy) return;
    busy = true; audio.unlock(); audio.play('click');
    let end;
    await fadeTo(() => { $('title').hidden = true; $('ending').hidden = false; });
    end = await playEnding($('ending'), audio, creditData(Game.peek()), true);
    await fadeTo(() => { end.close(); toTitle(); });
    busy = false;
  };
  // Browser geben Ton erst nach einer Berührung frei
  // (iPhone: erst das Loslassen zählt als Berührung)
  for (const ev of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) addEventListener(ev, () => audio.unlock(), { capture: true, passive: true });
  toTitle();
  requestAnimationFrame(frame);
  setTimeout(loadFinal, 4000);
  if (new URLSearchParams(location.search).has('debug')) window.__game = game;
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { audio.suspend(); if (game?.running && !game.paused && !game.hero.dead) meta('pause'); if (game?.running) game.save(); } else audio.resume();
});
boot().catch((e) => { console.error(e); $('tagline').textContent = 'Das Spiel konnte nicht geladen werden. Bitte lade die Seite neu.'; });
