import './style.css';
import { Sim, DT, MAX_LIVES } from './sim.js';
import { Renderer } from './render.js';
import { Audio } from './audio.js';
import { STR } from './strings.js';

const $ = (s) => document.querySelector(s);
const store = {
  get(k, d) {
    try { return JSON.parse(localStorage.getItem('tv_' + k)) ?? d; } catch { return d; }
  },
  set(k, v) {
    try { localStorage.setItem('tv_' + k, JSON.stringify(v)); } catch {}
  },
};
// the language choice is shared with MiniDoctor
let lang = (() => {
  try {
    const l = localStorage.getItem('md_lang');
    if (l === 'de' || l === 'en') return l;
  } catch {}
  return navigator.language?.startsWith('en') ? 'en' : 'de';
})();
const t = (k) => STR[lang][k];
const num = (n, d = 0) => n.toLocaleString(lang, { minimumFractionDigits: d, maximumFractionDigits: d });

const prefs = store.get('prefs', { sound: true, music: true });
const audio = new Audio(prefs);
const view = new Renderer($('#view'));
let sim = new Sim();
let mode = 'title'; // title | play | paused | over
let perfects = 0;
let turnedOnce = store.get('turned', false);
let acc = 0, last = 0;

// ---------- interface ----------
function texts() {
  document.documentElement.lang = lang;
  $('#play').textContent = t('play');
  $('#lang').textContent = t('lang');
  $('#turn').setAttribute('aria-label', t('turn'));
  $('#pause').setAttribute('aria-label', t('pauseLabel'));
  const best = store.get('best', 0);
  $('#best').textContent = best ? `${t('best')}: ${num(best)} ${t('points')}` : t('tagline');
  toggles();
}
function toggles() {
  for (const b of document.querySelectorAll('[data-toggle]')) {
    const k = b.dataset.toggle;
    b.textContent = `${t(k)}: ${t(prefs[k] ? 'on' : 'off')}`;
    b.onclick = () => {
      prefs[k] = !prefs[k];
      store.set('prefs', prefs);
      audio.unlock();
      audio.apply();
      toggles();
    };
  }
}
let shown = {};
function hud() {
  const { score, lives, standing, floor } = sim;
  if (shown.score !== score) {
    const el = $('#score');
    el.textContent = num(score);
    el.classList.toggle('long', score > 999);
    el.classList.remove('bump');
    void el.offsetWidth;
    el.classList.add('bump');
  }
  if (shown.lives !== lives) {
    [...$('#lives').children].forEach((c, i) => c.classList.toggle('gone', i >= lives));
    $('#lives').setAttribute('aria-label', `${lives}/${MAX_LIVES}`);
  }
  if (shown.floor !== floor || shown.lang !== lang) {
    $('#floor-name').textContent = `${t('floor')} ${floor}, ${t(sim.cfg.theme)}`;
    $('#goal').innerHTML = '<i></i>'.repeat(sim.cfg.goal);
    shown.standing = -1;
  }
  if (shown.standing !== standing) [...$('#goal').children].forEach((c, i) => c.classList.toggle('on', i < standing));
  shown = { score, lives, standing, floor, lang };

  const it = sim.carrier.item;
  const tip = $('#tip');
  const first = mode === 'play' && it && sim.stacked === 0 && floor === 1;
  const turn = mode === 'play' && it && !turnedOnce && sim.stacked >= 2;
  tip.hidden = !(first || turn);
  tip.classList.toggle('side', turn && !first);
  if (first || turn) tip.textContent = t(first ? 'tipDrop' : 'tipTurn');
  $('#turn').classList.toggle('hint', !!turn);
}
function show(next) {
  mode = next;
  $('#title').hidden = next !== 'title';
  $('#card').hidden = next !== 'paused' && next !== 'over';
  $('#hud').hidden = next === 'title';
  $('#floor').hidden = $('#turn').hidden = next !== 'play';
  if (next !== 'play') $('#tip').hidden = true;
  audio.duck(next === 'paused' || next === 'over');
}
function start() {
  audio.unlock();
  sim = new Sim();
  view.reset();
  perfects = 0;
  shown = {};
  acc = 0;
  show('play');
}
function toTitle() {
  texts();
  show('title');
}
function pause() {
  if (mode !== 'play') return;
  show('paused');
  $('#card').innerHTML = `<div class="sheet"><h2>${t('paused')}</h2>
    <button class="cta" id="c-go">${t('resume')}</button>
    <div class="links"><button data-toggle="music"></button><button data-toggle="sound"></button></div>
    <div class="links"><button id="c-again">${t('restart')}</button><button id="c-menu">${t('menu')}</button></div></div>`;
  toggles();
  $('#c-go').onclick = () => (audio.unlock(), show('play'));
  $('#c-again').onclick = start;
  $('#c-menu').onclick = toTitle;
  $('#c-go').focus({ preventScroll: true });
}
function gameOver() {
  const old = store.get('best', 0);
  const record = sim.score > old;
  if (record) store.set('best', sim.score);
  show('over');
  $('#card').innerHTML = `<div class="sheet">
    <img src="assets/stack/${record ? 'joy' : 'sorry'}.webp" alt="" />
    <h2>${t(record ? 'record' : 'over')}</h2>
    <p class="big">${num(sim.score)}<small>${t('points')}</small></p>
    <dl>${record ? '' : `<dt>${t('best')}</dt><dd>${num(old)}</dd>`}
      <dt>${t('reached')}</dt><dd>${t('floor')} ${sim.floor}</dd>
      <dt>${t('height')}</dt><dd>${num(sim.metres, 1)} m</dd>
      <dt>${t('streak')}</dt><dd>${sim.bestCombo}× ${t('perfects')}</dd></dl>
    <button class="cta" id="c-again">${t('again')}</button>
    <div class="links"><button id="c-menu">${t('menu')}</button></div></div>`;
  $('#c-again').onclick = start;
  $('#c-menu').onclick = toTitle;
}

// ---------- game events ----------
const buzz = (p) => {
  try { navigator.vibrate?.(p); } catch {}
};
const on = {
  drop: () => audio.play('drop', { gain: 0.45, rate: 1.1 }),
  rotate: () => audio.play('squeak', { gain: 0.35, rate: 1.5 }),
  land(e) {
    audio.play('land', { rate: 0.9 + Math.random() * 0.25 });
    view.burst(e.x, e.y - 0.8, view.fluff(e.kind), 10);
    view.shake = Math.max(view.shake, 0.08);
    buzz(12);
    if (e.grade === 'perfect') {
      perfects++;
      audio.chime(e.combo);
      view.confetti(e.x, e.y, 10);
      view.word(e.combo > 1 ? `${t('perfect')} ×${Math.min(5, e.combo)}` : t('perfect'), e.x, e.y + 1.3);
      buzz([12, 30, 20]);
    } else view.word(`+${e.points}`, e.x, e.y + 1.3);
  },
  fall(e) {
    audio.play('fall', { gain: 0.7 });
    if (e.costs) {
      audio.play('squeak', { rate: 0.7 });
      view.shake = 0.35;
      buzz(90);
    }
  },
  floor(e) {
    audio.play('level');
    view.confetti(0, sim.top + 1.5, 60, 6);
    view.word(t('done'), 0, sim.top + 4.4, true);
    view.word(`+${e.bonus}`, 0, sim.top + 3.4);
    if (e.healed) setTimeout(() => mode === 'play' && view.word(t('life'), -2.4, sim.top + 5.4), 500);
    buzz([20, 40, 20, 40, 50]);
  },
  start: () => view.word(t('n_' + sim.cfg.theme), 0, sim.top + 2.4),
  over() {
    audio.play('over');
    buzz([60, 50, 160]);
    const run = sim;
    setTimeout(() => sim === run && mode === 'play' && gameOver(), 1100);
  },
};

// ---------- loop ----------
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000 || 0);
  last = now;
  if (mode === 'title' || mode === 'paused') return;
  acc += dt;
  while (acc >= DT) {
    acc -= DT;
    sim.step();
    for (const e of sim.events.splice(0)) on[e.type]?.(e);
  }
  view.draw(sim, dt, { hold: t('hold') });
  if (mode === 'play') hud();
}

// ---------- input ----------
function turn() {
  if (mode === 'play' && sim.rotate() && !turnedOnce) store.set('turned', (turnedOnce = true));
}
$('#view').addEventListener('pointerdown', (e) => {
  if (!e.isPrimary || mode !== 'play') return;
  audio.unlock();
  sim.drop();
});
$('#turn').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  turn();
});
$('#pause').onclick = pause;
$('#play').onclick = start;
$('#lang').onclick = () => {
  lang = lang === 'de' ? 'en' : 'de';
  try { localStorage.setItem('md_lang', lang); } catch {}
  texts();
};
addEventListener('keydown', (e) => {
  if (e.repeat) return;
  const onButton = document.activeElement?.tagName === 'BUTTON' && document.activeElement.id !== 'pause' && document.activeElement.id !== 'turn';
  if (mode === 'play') {
    if (e.code === 'Space' || e.code === 'ArrowDown') e.preventDefault(), sim.drop();
    else if (e.code === 'KeyR' || e.code === 'ArrowRight' || e.code === 'ArrowUp') e.preventDefault(), turn();
    else if (e.code === 'KeyP' || e.code === 'Escape') pause();
  } else if (e.code === 'Space' && !onButton) {
    e.preventDefault();
    if (mode === 'paused') show('play');
    else start();
  }
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pause();
  audio.suspend(document.hidden);
});
document.addEventListener('contextmenu', (e) => e.preventDefault());

// ---------- boot ----------
texts();
$('#play').disabled = true;
view.load().then(() => {
  for (let i = 0; i < MAX_LIVES; i++) $('#lives').append(view.stamp('heart', 34, 42));
  $('#play').disabled = false;
  requestAnimationFrame(frame);
}).catch((e) => {
  console.error(e);
  $('#best').textContent = lang === 'de' ? 'Bilder konnten nicht geladen werden. Bitte neu laden.' : 'Images failed to load. Please reload.';
});
if (new URLSearchParams(location.search).has('debug')) window.tv = { get sim() { return sim; }, view, start };
