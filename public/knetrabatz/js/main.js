import { HEROES, CLASSES, byId } from './heroes.js';
import { MAPS, TABLES, buildMap, W, H } from './maps.js';
import { MODES, modeById } from './modes.js';
import { Game, rng } from './sim.js';
import { SKILLS } from './ai.js';
import { Renderer } from './render.js';
import * as A from './audio.js';

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('knetrabatz.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('knetrabatz.' + k, JSON.stringify(v)); } catch { /* ohne Speicher geht es auch */ } } };
const hot = self.claude?.hot, sel = { hero: 'radi', mode: 'rauferei', map: 'zufall', skill: 1, mute: false, ...store.get('sel', {}), ...(hot?.data?.sel || {}) };
if (!byId[sel.hero]) sel.hero = 'radi'; if (!modeById[sel.mode]) sel.mode = 'rauferei'; if (!MAPS.some(m => m.id === sel.map)) sel.map = 'zufall';
hot?.snapshot?.(() => ({ sel }));
const wins = store.get('wins', {}); const save = () => store.set('sel', sel);
const img = (id, b) => `assets/h/${id}_${b ? 'b' : 'f'}.webp`;
let R3, game, me, state = 'menu', acc = 0, lastT = 0, slow = 0, aimSp = false, endT = 0, touch = matchMedia('(pointer: coarse)').matches;

// ---------- Menüs ----------
function show(id) { $$('.screen').forEach(s => s.hidden = s.id !== id); document.body.dataset.screen = id || 'game'; $('#hud').hidden = !!id && id !== 'pause'; }
const COL = [['#c99a55', '#7a4a2a', '#caa06a', '#f0d49a', '#efe6cc', '#e0502f'], ['#7b5341', '#c86a42', '#a9b05a', '#6aa844', '#5aa5c6', '#e0502f'], ['#dfe6d3', '#fffdf6', '#c0803c', '#3f8a46', '#a81f3c', '#e0502f'], ['#b77a78', '#2c8f8a', '#efe0c2', '#fff6ea', '#6f9fd0', '#e0502f'], ['#55657d', '#a4b0c0', '#f0e2b8', '#4f7a4a', '#a8d4ee', '#e0502f']];
function thumb(def) {
  const c = document.createElement('canvas'), k = 6; c.width = W * k; c.height = H * k; const x = c.getContext('2d'), g = buildMap(def), P = COL[def.table]; x.fillStyle = P[0]; x.fillRect(0, 0, c.width, c.height);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const v = g[j * W + i]; if (!v) continue; if (v < 3) { x.fillStyle = '#0003'; x.fillRect(i * k + 1, j * k + 2, k, k); } x.fillStyle = P[v]; x.beginPath(); v === 3 || v === 4 ? x.arc(i * k + k / 2, j * k + k / 2, k * .62, 0, 7) : x.roundRect(i * k, j * k, k - .4, k - .4, 1.5); x.fill(); }
  return c;
}
const thumbs = {}; const th = id => thumbs[id] ||= thumb(MAPS.find(m => m.id === id)).toDataURL();
function home() {
  const h = byId[sel.hero], m = modeById[sel.mode], k = MAPS.find(q => q.id === sel.map);
  $('#c-hero').innerHTML = `<img src="${img(h.id)}" alt=""><span><small>Held</small><b>${h.name}</b></span>`;
  $('#c-mode').innerHTML = `<img src="assets/${m.icon}.webp" alt=""><span><small>Modus</small><b>${m.name}</b></span>`;
  $('#c-map').innerHTML = `${k ? `<img class="mt" src="${th(k.id)}" alt="">` : '<i class="dice"></i>'}<span><small>Karte</small><b>${k ? k.name : 'Zufällig'}</b></span>`;
  $('#c-skill').innerHTML = SKILLS.map((s, i) => `<button data-skill="${i}" aria-pressed="${sel.skill === i}">${s.name}</button>`).join('');
  $('#mute').textContent = sel.mute ? 'Ton an' : 'Ton aus'; show('home');
}
const acts = a => a.map(x => (x.dmg || 0) * (x.n > 1 && x.spread < 100 ? Math.min(x.n, 3) : 1) * (x.burst || 1)).reduce((p, q) => p + q, 0);
function heroScreen() {
  $('#hgrid').innerHTML = HEROES.map(h => `<button data-hero="${h.id}" aria-pressed="${h.id === sel.hero}" style="--c:${h.col}"><img src="${img(h.id)}" alt="" loading="lazy"><b>${h.name}</b></button>`).join(''); heroInfo(); show('heroes'); $('#hgrid [aria-pressed=true]')?.scrollIntoView({ block: 'nearest' });
}
function heroInfo() {
  const h = byId[sel.hero], bar = (n, v) => `<div class="bar"><span>${n}</span><i><em style="width:${Math.max(6, Math.min(100, v))}%"></em></i></div>`, r = Math.max(...h.atk.acts.map(a => a.radius && a.t === 'ring' ? a.radius : a.range || 0));
  $('#hinfo').style.setProperty('--c', h.col);
  $('#hinfo').innerHTML = `<div class="stage"><img src="${img(h.id)}" alt="${h.name} von vorn"></div><div class="txt"><h2>${h.name}</h2><p class="t">${h.title}</p><p class="cls"><b>${h.cls}</b> ${CLASSES[h.cls]}${wins[h.id] ? ` · ${wins[h.id]} ${wins[h.id] === 1 ? 'Sieg' : 'Siege'}` : ''}</p>${bar('Knetmasse', h.hp / 1.7)}${bar('Tempo', (h.spd - 2.6) * 52)}${bar('Reichweite', r * 9)}${bar('Wucht', acts(h.atk.acts) * 2.6)}<dl><dt>${h.atk.name}</dt><dd>${h.atk.txt}</dd><dt>Knaller: ${h.sp.name}</dt><dd>${h.sp.txt}</dd></dl><button class="go" data-act="home">Diesen nehmen</button></div>`;
}
function modeScreen() { $('#mgrid').innerHTML = MODES.map(m => `<button data-mode="${m.id}" aria-pressed="${m.id === sel.mode}"><img src="assets/${m.icon}.webp" alt=""><span><b>${m.name}</b><small>${m.team ? '4 gegen 4' : 'Jeder gegen jeden'}</small><p>${m.txt}</p></span></button>`).join(''); show('modes'); }
function mapScreen() {
  $('#kgrid').innerHTML = `<button class="rnd" data-map="zufall" aria-pressed="${sel.map === 'zufall'}"><i class="dice"></i><b>Zufällige Karte</b></button>` + TABLES.map((t, i) => `<h3>${t.name}</h3>` + MAPS.filter(m => m.table === i).map(m => `<button data-map="${m.id}" aria-pressed="${m.id === sel.map}"><img src="${th(m.id)}" alt="Grundriss ${m.name}"><b>${m.name}</b></button>`).join('')).join(''); show('maps');
}
// ---------- Runde ----------
async function start() {
  A.unlock(); A.play('battle'); show('loading'); state = 'load';
  const map = MAPS.find(m => m.id === sel.map) || MAPS[(Math.random() * MAPS.length) | 0], mode = modeById[sel.mode];
  $('#loading h2').textContent = map.name; $('#loading p').textContent = `${mode.name}: ${mode.txt}`; $('#loading img').src = th(map.id);
  const rnd = rng(Date.now()), pool = HEROES.map(h => h.id).filter(i => i !== sel.hero); for (let i = pool.length - 1; i > 0; i--) { const j = (rnd() * (i + 1)) | 0; [pool[i], pool[j]] = [pool[j], pool[i]]; }
  const roster = [{ id: sel.hero, bot: false }, ...pool.slice(0, 7).map((id, i) => ({ id, bot: true, skill: mode.team && i < 3 ? Math.max(1, sel.skill) : sel.skill }))];
  $('#vs').innerHTML = roster.map((r, i) => `<img src="${img(r.id)}" alt="${byId[r.id].name}" class="${i === 0 ? 'me' : mode.team && i < 4 ? 'a' : 'b'}">`).join('');
  game = new Game({ map, mode: mode.id, roster }); me = game.heroes[0];
  try { R3 ||= new Renderer($('#gl'), $('#ov')); } catch { $('#loading p').textContent = 'Dein Browser stellt gerade kein WebGL bereit. Ohne das kann die Runde nicht starten.'; state = 'menu'; $('#loading .back').hidden = false; return; }
  R3.meI = 0; R3.myTeam = me.team; await R3.load(game); R3.resize();
  $('#feed').innerHTML = ''; $('#big').className = ''; $('#hp-img').src = img(me.def.id); $('#sp-name').textContent = me.def.sp.name; $('#goal').textContent = goalText(); hudCache = {}; aimSp = false; endT = 0; keys.clear(); fire = false; acc = 0; walkT = store.get('walked', false) ? 0 : 1; $('#walk').hidden = !walkT; state = 'play'; show(null); lastT = performance.now(); big(mode.name, mode.txt, 2.6); A.sfx('count');
}
function goalText() { const m = game.mode; return m.id === 'klumpen' ? 'Bleib als Letzter übrig' : `Ziel: ${m.goal} ${m.unit}`; }
let bigTimer; function big(t, s = '', T = 1.3, c = '') { const b = $('#big'); b.innerHTML = `<b></b><span></span>`; b.firstChild.textContent = t; b.lastChild.textContent = s; b.className = 'on ' + c; clearTimeout(bigTimer); bigTimer = setTimeout(() => b.className = '', T * 1000); }
function feed(by, h) { const d = document.createElement('div'), n = x => `<img src="${img(x.def.id)}" alt="">`, c = x => x === me ? 'me' : x.team === me.team ? 'a' : 'b'; d.innerHTML = by ? `<span class="${c(by)}">${n(by)}${by.def.name}</span><i>plättet</i><span class="${c(h)}">${n(h)}${h.def.name}</span>` : `<span class="${c(h)}">${n(h)}${h.def.name}</span><i>ist hinüber</i>`; $('#feed').prepend(d); while ($('#feed').children.length > 4) $('#feed').lastChild.remove(); setTimeout(() => d.remove(), 5000); }
function onEvents(list) {
  const mine = t => t === me.team;
  for (const e of list) {
    const x = e.x ?? e.h?.x, y = e.y ?? e.h?.y, v = x === undefined ? 1 : Math.max(0, 1 - Math.hypot(x - me.x, y - me.y) / 13) ** 1.3 * (e.h === me || e.src === me ? 1 : .6);
    if (['shoot', 'lob', 'boom', 'cone', 'ring', 'dash', 'roll', 'tramp', 'land', 'smash', 'special', 'ko', 'grow', 'bug'].includes(e.k)) A.sfx(e.k, v);
    if (e.k === 'hit' && e.n > 2) A.sfx('hit', v); if (e.k === 'pick' && e.h === me) A.sfx('pick'); if (e.k === 'heal' && e.h === me) A.sfx('heal');
    switch (e.k) {
      case 'count': if (e.n > 0) { A.sfx('count'); if (e.n < 3) big(e.n, '', .8); } else { A.sfx('go'); big('Rabatz!', '', .9); } break;
      case 'ko': feed(e.by, e.h); if (e.by === me) { big(`${e.h.def.name} plattgemacht`, '', 1); A.sfx('good'); } else if (e.h === me) { A.sfx('bad'); if (!game.mode.team && !game.over) big(`Platz ${e.h.place}`, 'Du kannst weiter zuschauen oder gleich neu starten.', 3); } break;
      case 'flagtake': big(mine(e.team) ? 'Euer Fähnchen ist weg' : e.h === me ? 'Du hast das Fähnchen' : 'Fähnchen geschnappt', e.h === me ? 'Zurück zu eurem Sockel!' : '', 1.6, mine(e.team) ? 'bad' : ''); A.sfx(mine(e.team) ? 'bad' : 'good'); break;
      case 'capture': big(mine(e.team) ? 'Fähnchen heimgebracht' : 'Gegner bringt Fähnchen heim', '', 1.8, mine(e.team) ? '' : 'bad'); A.sfx(mine(e.team) ? 'good' : 'bad'); break;
      case 'flagback': big(mine(e.team) ? 'Euer Fähnchen steht wieder' : 'Ihr Fähnchen steht wieder', '', 1.1); break;
      case 'cushion': big('Das Kissen zieht um', '', 1.4); break; case 'own': A.sfx(mine(e.team) ? 'good' : 'bad'); break;
      case 'deliver': if (e.h === me) big(`${e.n} abgeliefert`, '', 1); if (e.h === me) A.sfx('good'); break;
      case 'over': endT = 2.4; { const w = e.team === me.team, d = e.team < 0; big(d ? 'Unentschieden' : w ? 'Gewonnen!' : 'Verloren', '', 2.6, w || d ? '' : 'bad'); A.play(null); A.sfx(w ? 'win' : 'lose'); if (w) { wins[me.def.id] = (wins[me.def.id] || 0) + 1; store.set('wins', wins); } } break;
    }
  }
}
let hudCache = {}; const put = (k, v) => { if (hudCache[k] !== v) { hudCache[k] = v; $(k).textContent = v; } }, sty = (k, p, v) => { if (hudCache[k + p] !== v) { hudCache[k + p] = v; $(k).style.setProperty(p, v); } };
function hud() {
  const g = game, m = g.mode, l = Math.ceil(g.left), pc = m.id === 'ente' ? ' %' : ''; put('#time', `${(l / 60) | 0}:${String(l % 60).padStart(2, '0')}`);
  if (m.team) { put('#s0', Math.floor(g.score[0]) + pc); put('#s1', Math.floor(g.score[1]) + pc); sty('#b0', '--v', Math.min(100, g.score[0] / m.goal * 100) + '%'); sty('#b1', '--v', Math.min(100, g.score[1] / m.goal * 100) + '%'); } else { put('#s0', g.heroes.filter(h => h.alive).length + ' übrig'); put('#s1', me.kills + ' platt'); sty('#b0', '--v', '0%'); sty('#b1', '--v', '0%'); }
  put('#hp', Math.ceil(me.hp)); sty('#hpbar', '--v', me.hp / me.max * 100 + '%'); sty('#sp', '--v', me.sp * 100 + '%'); $('#sp').classList.toggle('ready', me.sp >= 1); $('#sp').classList.toggle('arm', aimSp); sty('#roll', '--v', (1 - me.rollCd / 3.6) * 100 + '%');
  const d = $('#dead'); if (!me.alive && !g.over) { d.hidden = false; put('#dead b', m.team ? `Wird neu geknetet: ${Math.ceil(me.resp)}` : `Platz ${me.place}`); $('#again2').hidden = m.team; } else d.hidden = true;
}
function results() {
  state = 'end'; const g = game, t = g.over.team, w = t === me.team, team = g.mode.team, val = h => h.kills * 12 + h.dmg * .1 + h.heal * .12 + (w ? 0 : 0), list = [...g.heroes].sort((a, b) => team ? a.team - b.team || val(b) - val(a) : a.place - b.place), best = [...g.heroes].sort((a, b) => val(b) - val(a))[0];
  $('#res h2').textContent = t < 0 ? 'Unentschieden' : team ? (w ? 'Gewonnen!' : 'Verloren') : w ? 'Du bist der letzte Klumpen!' : `Platz ${me.place} von 8`; $('#res').className = 'screen ' + (w ? 'won' : 'lost');
  $('#res .sum').textContent = `${g.mode.name} auf ${g.mapDef.name}${team ? `, ${Math.floor(g.score[0])} zu ${Math.floor(g.score[1])}` : ''}`; $('#star').innerHTML = `<img src="${img(best.def.id)}" alt=""><p><b>${best.def.name}</b>${best === me ? 'Das warst du.' : 'Figur der Runde'}</p>`;
  $('#rows').innerHTML = list.map(h => `<tr class="${h === me ? 'me' : team && h.team === me.team ? 'a' : 'b'}"><td><img src="${img(h.def.id)}" alt=""></td><th scope="row">${h.def.name}</th><td>${team ? '' : h.place + '.'}</td><td>${h.kills}</td><td>${h.deaths}</td><td>${Math.round(h.dmg)}</td><td>${Math.round(h.heal)}</td></tr>`).join(''); show('res'); A.play('menu');
}
// ---------- Eingabe ----------
const keys = new Set(); let mouse = [0, 0], fire = false; const sticks = {};
addEventListener('keydown', e => { if (state !== 'play') { if (e.key === 'Escape' && state === 'pause') resume(); return; } const k = e.key.toLowerCase(); if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) e.preventDefault(); if (e.repeat) return; keys.add(k); touch = false; document.body.classList.remove('touch'); if (k === ' ' || k === 'shift') me.in.roll = true; if (k === 'e' || k === 'q') special(); if (k === 'escape' || k === 'p') pause(); if (k === 'm') toggleMute(); });
addEventListener('keyup', e => keys.delete(e.key.toLowerCase())); addEventListener('blur', () => { keys.clear(); fire = false; if (state === 'play' && !game.over) pause(); });
const special = () => { if (me.sp >= 1 && me.alive) me.in.sp = true; };
const ov = $('#ov'); ov.addEventListener('contextmenu', e => e.preventDefault());
ov.addEventListener('pointerdown', e => {
  A.unlock(); if (e.pointerType === 'mouse') { touch = false; document.body.classList.remove('touch'); mouse = [e.clientX, e.clientY]; if (e.button === 2) special(); else fire = true; return; }
  touch = true; document.body.classList.add('touch'); ov.setPointerCapture(e.pointerId); const side = e.clientX < innerWidth * .45 ? 'L' : 'R'; if (sticks[side]) return; const q = sticks[side] = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: 0, y: 0, t: performance.now() };
  // Wer in den ruhenden Steuerkreis tippt, lenkt sofort von dessen Mitte aus
  if (side === 'L') { const b = $('#stL').getBoundingClientRect(), cx = b.left + b.width / 2, cy = b.top + b.height / 2, dx = e.clientX - cx, dy = e.clientY - cy, l = Math.hypot(dx, dy); if (l < 70) { q.x0 = cx; q.y0 = cy; const k = 1 / Math.max(52, l); q.x = dx * k; q.y = dy * k; } }
  stickUI(side);
});
ov.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') { mouse = [e.clientX, e.clientY]; return; } for (const s of ['L', 'R']) { const q = sticks[s]; if (q?.id !== e.pointerId) continue; let dx = (e.clientX - q.x0) / 52, dy = (e.clientY - q.y0) / 52, l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; } q.x = dx; q.y = dy; stickUI(s); } });
const up = e => { if (e.pointerType === 'mouse') { fire = false; return; } for (const s of ['L', 'R']) if (sticks[s]?.id === e.pointerId) { if (s === 'R' && state === 'play') { const q = sticks.R; if (Math.hypot(q.x, q.y) < .3) { autoAim(); } else { me.in.ax = q.x; me.in.ay = q.y; me.in.d = Math.hypot(q.x, q.y) * me.reach; } if (aimSp) { special(); aimSp = false; } else tapFire = .12; } delete sticks[s]; stickUI(s); } };
let walkT = 0; // Laufhinweis, bis man das erste Mal eine Sekunde gelaufen ist
let tapFire = 0; ov.addEventListener('pointerup', up); ov.addEventListener('pointercancel', up);
function stickUI(s) { const el = $('#st' + s), q = sticks[s]; el.classList.toggle('on', !!q); if (q) { el.style.left = q.x0 + 'px'; el.style.top = q.y0 + 'px'; el.firstElementChild.style.transform = `translate(${q.x * 40}px,${q.y * 40}px)`; } else { el.style.left = el.style.top = el.firstElementChild.style.transform = ''; } }
function autoAim() { let b = null, bd = 12; for (const f of game.foes(me.team)) { if (!f.turret && !game.sees(me, f)) continue; const d = Math.hypot(f.x - me.x, f.y - me.y); if (d < bd) { bd = d; b = f; } } if (b) { me.in.ax = b.x - me.x; me.in.ay = b.y - me.y; me.in.d = bd; } else { me.in.d = me.reach * .7; } }
function input(dt) {
  const I = me.in, k = (...a) => a.some(x => keys.has(x)); let x = (k('d', 'arrowright') ? 1 : 0) - (k('a', 'arrowleft') ? 1 : 0), y = (k('s', 'arrowdown') ? 1 : 0) - (k('w', 'arrowup') ? 1 : 0); if (sticks.L) { x = sticks.L.x; y = sticks.L.y; } I.mx = x; I.my = y;
  if (walkT > 0 && game.time > 0 && Math.hypot(x, y) > .3 && (walkT -= dt) <= 0) { $('#walk').hidden = true; store.set('walked', true); }
  if (touch) { const q = sticks.R; if (q && Math.hypot(q.x, q.y) > .3) { I.ax = q.x; I.ay = q.y; I.d = Math.hypot(q.x, q.y) * me.reach; } else if (!q && tapFire <= 0 && Math.hypot(x, y) > .3) { I.ax = x; I.ay = y; } tapFire -= dt; I.fire = tapFire > 0; }
  else { const [gx, gy] = R3.ground(...mouse); I.ax = gx - me.x; I.ay = gy - me.y; I.d = Math.hypot(I.ax, I.ay); I.fire = fire; }
}
function loop(t) {
  requestAnimationFrame(loop); if (state !== 'play') return; let dt = Math.min(.1, (t - lastT) / 1000); lastT = t; if (dt <= 0) return;
  slow = slow * .97 + dt * .03; if (slow > .027 && R3.q > .55 && game.time > 4) { R3.q -= .2; R3.resize(); slow = .016; }
  if (me.alive) input(dt); acc += dt; while (acc >= 1 / 60) { game.step(1 / 60); acc -= 1 / 60; }
  const ev = game.events; game.events = []; R3.events(ev, me); onEvents(ev);
  const focus = me.alive || game.mode.team ? me : (game.heroes.filter(h => h.alive).sort((a, b) => b.kills - a.kills)[0] || me);
  R3.draw(game, focus, dt, { show: me.alive && !game.over && (!touch || (sticks.R && Math.hypot(sticks.R.x, sticks.R.y) > .3)), sp: aimSp || (!touch && keys.has('shift')), lx: touch ? 0 : (mouse[0] / innerWidth - .5) * 3, ly: touch ? 0 : (mouse[1] / innerHeight - .5) * 2 }); hud();
  if (game.over && (endT -= dt) <= 0) results();
}
function pause() { if (state !== 'play') return; state = 'pause'; A.pauseMusic(true); show('pause'); }
function resume() { state = 'play'; lastT = performance.now(); A.pauseMusic(false); show(null); }
function toggleMute() { sel.mute = !sel.mute; A.setMuted(sel.mute); save(); $$('.mute').forEach(b => b.textContent = sel.mute ? 'Ton an' : 'Ton aus'); }
const ACT = { play: start, home: () => { state = 'menu'; A.play('menu'); home(); }, heroes: heroScreen, modes: modeScreen, maps: mapScreen, help: () => show('help'), pause, resume, mute: toggleMute, roll: () => { if (state === 'play') me.in.roll = true; }, sp: () => { if (me.sp < 1) return; if (touch && !['heal', 'shield', 'pool', 'ring', 'stealth', 'reveal', 'pull'].includes(me.def.sp.acts[0].t)) aimSp = !aimSp; else { if (touch) autoAim(); special(); } }, full: () => document.documentElement.requestFullscreen?.().catch(() => {}) };
document.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; A.unlock(); if (state !== 'play') A.sfx('click'); const d = b.dataset;
  if (d.hero) { sel.hero = d.hero; $$('#hgrid button').forEach(q => q.setAttribute('aria-pressed', q === b)); heroInfo(); } else if (d.mode) { sel.mode = d.mode; home(); } else if (d.map) { sel.map = d.map; home(); } else if (d.skill) { sel.skill = +d.skill; home(); } else if (d.act) ACT[d.act]?.(e); save(); if (state === 'menu' && d.act !== 'play') A.play('menu'); });
addEventListener('resize', () => R3?.resize()); document.body.classList.toggle('touch', touch); A.setMuted(sel.mute); home(); requestAnimationFrame(loop);
self.__k = { get game() { return game; }, get r() { return R3; }, sel, start };
