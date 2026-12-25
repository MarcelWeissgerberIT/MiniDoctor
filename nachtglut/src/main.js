import './style.css';
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { loadAll, url } from './assets.js';
import { Hud } from './hud.js';
import { Input } from './input.js';
import { Audio } from './audio.js';
import { Game } from './game.js';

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
  if (!game.running || document.hidden) return;
  game.update(dt);
  if (!game.running) return;
  if (LEVELS[q].bloom) composer.render(); else renderer.render(game.scene, game.camera);
}

const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
async function fadeTo(fn) { $('fade').classList.add('on'); await wait(470); await fn(); await wait(60); $('fade').classList.remove('on'); }
let travelling = false;
function travel(depth) {
  if (travelling) return;
  travelling = true;
  game.setPaused(true);
  fadeTo(() => game.enter(depth)).finally(() => { travelling = false; });
}

function meta(a) {
  if (a === 'mute') { audio.setMuted(!audio.muted); store.set('muted', audio.muted ? '1' : '0'); return; }
  if (hud.open) { if (hud.closable) { hud.closable = false; hud.hide(); game.setPaused(false); } return; }
  if (game.hero.dead || !game.running || travelling) return;
  audio.play('click');
  const close = () => { audio.play('click'); hud.closable = false; hud.hide(); game.setPaused(false); };
  game.setPaused(true);
  hud.closable = true;
  if (a === 'bag') { game.hero.fresh = 0; hud.bag(game.hero, game.bagApi(close)); return; }
  const draw = () => hud.pause({ depth: game.depth, best: game.hero.best, muted: audio.muted, quality: auto ? `automatisch (${LEVELS[q].name})` : LEVELS[q].name, on: (k) => {
    if (k === 'resume') close();
    if (k === 'mute') { audio.setMuted(!audio.muted); store.set('muted', audio.muted ? '1' : '0'); draw(); }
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
  $('start').textContent = s ? 'Neu beginnen' : 'Hinabsteigen';
}
const INTRO = [[0, 'In jener Nacht schlug tief unter der alten Gießerei eine Glocke.'], [0.27, 'Und im ganzen Tal erloschen die Feuer.'], [0.48, 'Nur eine Glut blieb übrig.'], [0.66, 'Nun trägt sie eine Köhlerin hinab in die Dunkelheit.']];
async function intro() {
  const box = $('intro'), p = box.querySelector('p');
  box.hidden = false;
  let skip = false;
  const stop = new Promise((r) => { $('skip').onclick = () => { skip = true; r(); }; });
  const t0 = performance.now();
  const len = (await Promise.race([audio.voice('vo_intro'), wait(2500).then(() => 0)])) || 15;
  while (!skip) {
    const t = (performance.now() - t0) / 1000 / len;
    if (t > 1.03) break;
    const line = INTRO.filter((l) => l[0] <= t).pop()[1];
    if (p.textContent !== line) p.textContent = line;
    await Promise.race([wait(100), stop]);
  }
  audio.stopVoice();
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
  await fadeTo(() => { $('hud').hidden = false; game.enter(s ? s.depth : 1); });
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
  composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: touch ? 2 : 4 }));
  composer.addPass(new RenderPass(game.scene, game.camera));
  bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.45, 0.5, 0.8);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  applyQuality();
  $('loadbar').hidden = true; $('menu').hidden = false;
  $('continue').onclick = () => begin(true);
  $('start').onclick = () => begin(false);
  // Browser geben Ton erst nach einer Berührung frei
  addEventListener('pointerdown', () => audio.unlock());
  addEventListener('keydown', () => audio.unlock());
  toTitle();
  requestAnimationFrame(frame);
  if (new URLSearchParams(location.search).has('debug')) window.__game = game;
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { audio.suspend(); if (game?.running && !game.paused && !game.hero.dead) meta('pause'); if (game?.running) game.save(); } else audio.resume();
});
boot().catch((e) => { console.error(e); $('tagline').textContent = 'Das Spiel konnte nicht geladen werden. Bitte lade die Seite neu.'; });
