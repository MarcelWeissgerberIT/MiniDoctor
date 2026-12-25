import { RARITY, SLOTS, STAT_LABEL, itemStat, itemScore, salvageValue, upgradeCost, MAX_PLUS, heroStats } from './items.js';
import { isFloor, TILE } from './dungeon.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const fmt = (n) => Math.round(n).toLocaleString('de-DE');

const MARK = { chest: '#ffd27a', brazier: '#ff8a3c', bell: '#45d9c4', shrine: '#c890ff' };

export class Hud {
  constructor() {
    this.root = $('hud');
    this.el = { stick: $('stick'), knob: $('knob'), stickbase: $('stickbase') };
    this.nums = Array.from({ length: 26 }, () => { const b = document.createElement('b'); $('numbers').append(b); return { b, t: 1, d: 1 }; });
    this.fill = {
      hp: document.querySelector('.bar.hp .fill'), hpLag: document.querySelector('.bar.hp .lag'), en: document.querySelector('.bar.en .fill'), xp: document.querySelector('.bar.xp .fill'),
      boss: document.querySelector('#boss .fill'), bossLag: document.querySelector('#boss .lag'),
    };
    this.cache = {};
    this.btn = Object.fromEntries([...document.querySelectorAll('#pad [data-act]')].map((b) => [b.dataset.act, b]));
    this.panel = $('panel');
    this.map = $('map').getContext('2d');
  }
  set(key, val, fn) { if (this.cache[key] !== val) { this.cache[key] = val; fn(val); } }

  vitals(h, st) {
    const s = (k, v, els) => this.set(k, Math.round(v * 500) / 500, (x) => els.forEach((e) => { e.style.transform = `scaleX(${x})`; }));
    s('hp', Math.max(0, h.hp / st.maxHp), [this.fill.hp, this.fill.hpLag]);
    s('en', h.energy / st.maxEnergy, [this.fill.en]);
    s('xp', h.xp / h.xpNext, [this.fill.xp]);
    this.set('hpt', `${Math.max(0, Math.ceil(h.hp))} / ${st.maxHp}`, (v) => { $('hptext').textContent = v; });
    this.set('lvl', h.level, (v) => { $('lvl').innerHTML = `<span>${v}</span>`; });
    this.set('pot', h.potions, (v) => { $('potions').textContent = v; });
    this.set('low', h.hp / st.maxHp < 0.28 && h.hp > 0, (v) => $('vignette').classList.toggle('low', v));
  }
  skill(name, cd, dry, lock) {
    const b = this.btn[name];
    this.set('cd' + name, Math.round(cd * 40) / 40, (v) => b.style.setProperty('--cd', v));
    this.set('dry' + name, dry, (v) => b.classList.toggle('dry', v));
    this.set('lk' + name, lock || 0, (v) => { b.classList.toggle('locked', !!v); if (v) b.dataset.lock = 'St. ' + v; else delete b.dataset.lock; });
  }
  hurt() { const v = $('vignette').classList; v.add('hurt'); clearTimeout(this.ht); this.ht = setTimeout(() => v.remove('hurt'), 90); }
  boss(e) {
    this.set('bossv', e?.name || '', (v) => { $('boss').hidden = !v; if (v) { $('boss').firstElementChild.textContent = v; $('boss').classList.toggle('final', e.type === 'final'); } });
    if (e) this.set('bossh', Math.round((e.hp / e.maxHp) * 400) / 400, (v) => { this.fill.boss.style.transform = this.fill.bossLag.style.transform = `scaleX(${Math.max(0, v)})`; });
  }
  depth(d) { $('depth').textContent = `Sohle ${d}`; }
  goal(text, buff, color) {
    this.set('goal', text, (v) => { $('goal').textContent = v; });
    this.set('buff', buff, (v) => { $('buff').textContent = v; $('buff').style.color = color || ''; });
  }
  bagCount(n) { this.set('bagn', n, (v) => { $('bagnew').hidden = !v; $('bagnew').textContent = v; }); }
  use(text) { this.set('use', text, (v) => { $('use').hidden = !v; $('use').textContent = v || ''; }); }
  boon(n, cb) { this.set('boon', n, (v) => { $('boonbtn').hidden = !v; $('boonbtn').textContent = v > 1 ? `Gabe wählen (${v})` : 'Gabe wählen'; }); $('boonbtn').onclick = cb; }
  banner(a, b = '') { const e = $('banner'); e.children[0].textContent = a; e.children[1].textContent = b; e.classList.remove('on'); void e.offsetWidth; e.classList.add('on'); }
  // Zwischenszene: Anzeige ausblenden, im Schacht Sohle und Tiefe zeigen
  cine(on) { this.root.classList.toggle('cine', on); if (!on) $('fall').hidden = true; }
  fall(a, b, m) { const e = $('fall'); e.hidden = false; this.set('fa', a, (v) => { e.children[0].textContent = v; }); this.set('fb', b, (v) => { e.children[1].textContent = v; }); this.set('fm', m, (v) => { e.children[2].textContent = `${v} m unter Tage`; }); }
  subtitle(t, sec) { $('subtitle').textContent = t; clearTimeout(this.st); this.st = setTimeout(() => { $('subtitle').textContent = ''; }, sec * 1000); }
  toast(text, color, icon) {
    const t = document.createElement('div');
    t.className = 'toast'; t.style.setProperty('--c', color);
    if (icon != null) { const i = document.createElement('i'); i.className = 'icon'; i.style.setProperty('--i', icon); t.append(i); }
    t.append(text);
    const box = $('toasts'); box.append(t);
    while (box.children.length > 4) box.firstChild.remove();
    setTimeout(() => t.remove(), 3400);
  }
  number(text, x, y, z, cls = '') {
    const n = this.nums.reduce((a, b) => (b.t / b.d > a.t / a.d ? b : a));
    Object.assign(n, { t: 0, d: cls.includes('crit') ? 0.95 : 0.7, x: x + (Math.random() - 0.5) * 0.7, y, z });
    n.b.textContent = text; n.b.className = cls;
  }
  updateNumbers(dt, project) {
    for (const n of this.nums) {
      if (n.t >= n.d) continue;
      n.t += dt;
      const k = Math.min(1, n.t / n.d), p = project(n.x, n.y + k * 1.1, n.z);
      const s = k < 0.18 ? 0.6 + k * 4 : 1.3 - Math.min(0.3, (k - 0.18) * 1.2);
      n.b.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -50%) scale(${s})`;
      n.b.style.opacity = k > 0.65 ? (1 - k) / 0.35 : 1;
    }
  }

  // Kleine Lebensbalken über der Heldin und allen wachen Gegnern
  bars(h, maxHp, enemies, project) {
    const list = this.hb ??= [], box = $('hpbars');
    let i = 0;
    const put = (o, y, k, cls) => {
      const p = project(o.x, y, o.y);
      const b = list[i] ??= (() => { const d = document.createElement('div'); d.innerHTML = '<i></i>'; box.append(d); return d; })();
      i++;
      if (b.className !== cls) b.className = cls;
      b.style.transform = `translate(${Math.round(p.x)}px,${Math.round(p.y)}px)`;
      const f = Math.round(Math.max(0, Math.min(1, k)) * 50) / 50;
      if (b.f !== f) { b.f = f; b.firstChild.style.transform = `scaleX(${f})`; }
    };
    if (!h.dead) put(h, 2.3, h.hp / maxHp, 'me');
    for (const e of enemies) if (!e.dead && e.vis && !e.big && (e.awake || e.hp < e.maxHp)) put(e, e.h * (e.elite ? 1.32 : 1) + 0.35, e.hp / e.maxHp, e.elite ? 'foe elite' : 'foe');
    for (; i < list.length; i++) if (list[i].className !== 'off') list[i].className = 'off';
  }

  // Karte: erforschte Zellen einmal in einen Puffer malen, dann um die Heldin drehen
  mapReset(level) {
    this.level = level;
    this.seen = new Uint8Array(level.w * level.h);
    this.buf = document.createElement('canvas');
    this.buf.width = level.w * 4; this.buf.height = level.h * 4;
    this.bctx = this.buf.getContext('2d');
  }
  explore(cx, cy) {
    const l = this.level, R = 5;
    for (let y = cy - R; y <= cy + R; y++) for (let x = cx - R; x <= cx + R; x++) {
      if (!isFloor(l, x, y) || this.seen[y * l.w + x] || Math.hypot(x - cx, y - cy) > R) continue;
      this.seen[y * l.w + x] = 1;
      this.bctx.fillStyle = '#4d7672'; this.bctx.fillRect(x * 4, y * 4, 4, 4);
    }
  }
  drawMap(hero, enemies, exit) {
    const c = this.map, S = 132, k = 1.25;
    c.clearRect(0, 0, S, S);
    c.save();
    c.beginPath(); c.arc(S / 2, S / 2, S / 2 - 1, 0, 7); c.clip();
    const T = (wx, wy) => [S / 2 + ((wx - hero.x) / TILE) * 4 * k, S / 2 + ((wy - hero.y) / TILE) * 4 * k];
    c.imageSmoothingEnabled = false;
    const [ox, oy] = T(0, 0);
    c.drawImage(this.buf, ox, oy, this.buf.width * k, this.buf.height * k);
    const dot = (x, y, r, col) => { const [a, b] = T(x, y); c.fillStyle = col; c.beginPath(); c.arc(a, b, r, 0, 7); c.fill(); };
    const seen = (x, y) => this.seen[Math.floor(y / TILE) * this.level.w + Math.floor(x / TILE)];
    for (const p of this.level.props) if (!p.gone && !p.used && seen(p.x, p.y) && MARK[p.type]) dot(p.x, p.y, 4, MARK[p.type]);
    if (this.level.boss) dot((this.level.start.x + 0.5) * TILE, (this.level.start.y + 0.5) * TILE, 4, '#7fe8ff');
    if (seen(exit.x, exit.y)) dot(exit.x, exit.y, 5, exit.open ? '#ffffff' : '#7a7a7a');
    for (const e of enemies) if ((e.awake || (e.guard && seen(e.x, e.y))) && !e.dead) dot(e.x, e.y, e.elite || e.big ? 4 : 2.6, '#ff5a3a');
    c.restore();
    c.fillStyle = '#ffe2bd'; c.beginPath(); c.arc(S / 2, S / 2, 4, 0, 7); c.fill();
  }

  // ---------- Fenster ----------
  show(html, wire) { this.panel.innerHTML = html; this.panel.hidden = false; this.panel.scrollTop = 0; wire?.(this.panel); }
  hide() { this.panel.hidden = true; this.panel.innerHTML = ''; }
  get open() { return !this.panel.hidden; }

  boons(list, level, pick) {
    this.show(`<div class="center"><h2>Stufe ${level}</h2><div>Die Glut antwortet. Wähle eine Gabe.</div>
      <div class="boons">${list.map((b, i) => `<button class="boon" data-i="${i}" style="--i:${b.icon}"><i></i><b>${esc(b.name)}</b><span>${esc(b.text)}</span></button>`).join('')}</div></div>`, (p) => {
      // Kurze Sperre, damit hektisches Tippen im Kampf nichts auswählt
      const t0 = performance.now();
      p.querySelectorAll('.boon').forEach((b) => { b.onclick = () => { if (performance.now() - t0 > 450) pick(list[+b.dataset.i]); }; });
    });
  }

  bag(hero, api) {
    let sel = null;
    const cell = (it, cur) => {
      const r = RARITY[it.rarity];
      const up = cur !== undefined && itemScore(it) > itemScore(cur) + 0.5;
      return `<button class="cell${sel === it ? ' sel' : ''}" data-id="${it.id}" style="--c:${r.color}" aria-label="${esc(it.name)}"><i class="icon" style="--i:${it.icon}"></i>${it.plus ? `<em>+${it.plus}</em>` : ''}${up ? '<span class="up">▲</span>' : ''}</button>`;
    };
    const draw = () => {
      const st = heroStats(hero.level, hero.equip, hero.boons);
      if (sel && !hero.bag.includes(sel) && hero.equip[sel.slot] !== sel) sel = null;
      const eq = Object.entries(SLOTS).map(([s, n]) => (hero.equip[s] ? cell(hero.equip[s]) : `<div class="cell"><small>${n}</small></div>`)).join('');
      const bag = hero.bag.map((it) => cell(it, hero.equip[it.slot] || null)).join('') + '<div class="cell"></div>'.repeat(Math.max(0, 20 - hero.bag.length));
      let det = '<p>Tippe auf ein Stück, um es zu vergleichen. ▲ heißt: vermutlich besser als das Angelegte.</p>';
      if (sel) {
        const worn = hero.equip[sel.slot] === sel, cur = worn ? null : hero.equip[sel.slot];
        const keys = [...new Set([...Object.keys(sel.stats), ...Object.keys(cur?.stats || {})])];
        const rows = keys.map((k) => {
          const v = itemStat(sel, k), d = cur ? v - itemStat(cur, k) : 0;
          return `<li><span>+${v}${STAT_LABEL[k]}</span>${d ? `<b class="${d > 0 ? 'good' : 'bad'}">${d > 0 ? '+' : '−'}${Math.abs(d)}</b>` : ''}</li>`;
        }).join('');
        const cost = upgradeCost(sel);
        det = `<h4 style="color:${RARITY[sel.rarity].color}">${esc(sel.name)}${sel.plus ? ' +' + sel.plus : ''}</h4><p>${RARITY[sel.rarity].name}, ${SLOTS[sel.slot]}${cur ? ` (verglichen mit ${esc(cur.name)})` : ''}</p><ul>${rows}</ul>
          <div class="acts">${worn ? '' : '<button class="btn" data-do="equip">Anlegen</button>'}
          <button class="btn quiet" data-do="plus" ${hero.copper < cost || sel.plus >= MAX_PLUS ? 'disabled' : ''}>${sel.plus >= MAX_PLUS ? 'Voll geschmiedet' : `Schmieden (${cost})`}</button>
          ${worn ? '' : `<button class="btn quiet" data-do="melt">Einschmelzen (+${salvageValue(sel)})</button>`}</div>`;
      }
      const row = (a, b) => `<dt>${a}</dt><dd>${b}</dd>`;
      const keep = this.panel.scrollTop;
      this.show(`<div class="head"><h2>Tasche</h2><span class="copper">${fmt(hero.copper)} Kupfer</span><button class="btn" data-do="close">Schließen</button></div>
        <div class="bag"><div><h3>Angelegt</h3><div class="slots">${eq}</div><dl class="stats">${row('Schaden', `${fmt(st.dmgMin)}–${fmt(st.dmgMax)}`)}${row('Leben', fmt(st.maxHp))}${row('Rüstung', fmt(st.armor))}${row('Kritisch', fmt(st.crit * 100) + ' %')}${row('Tempo', fmt(st.haste * 100) + ' %')}${row('Glut', fmt(st.maxEnergy))}</dl></div>
        <div><h3>Fundstücke (${hero.bag.length} von 20)</h3><div class="cells">${bag}</div>${hero.bag.some((i) => i.rarity < 2) ? '<div class="acts" style="margin-top:10px"><button class="btn quiet" data-do="junk">Schlichtes und Solides einschmelzen</button></div>' : ''}</div>
        <div class="det"><div class="detail">${det}</div></div></div>`, (p) => {
        p.querySelectorAll('.cell[data-id]').forEach((b) => { b.onclick = () => { api.click(); sel = [...hero.bag, ...Object.values(hero.equip)].find((i) => i && i.id === b.dataset.id); draw(); }; });
        p.querySelectorAll('[data-do]').forEach((b) => { b.onclick = () => { const d = b.dataset.do; if (d === 'close') return api.close(); api[d](sel); draw(); }; });
      });
      this.panel.scrollTop = keep;
    };
    draw();
  }

  pause(o) {
    this.show(`<div class="center"><h2>Rast</h2><div>Sohle ${o.depth}, tiefste bisher: ${o.best}</div><div class="menu">
      <button class="btn" data-k="resume">Weiterspielen</button>
      <button class="btn quiet" data-k="mute">Ton: ${o.muted ? 'aus' : 'an'}</button>
      <button class="btn quiet" data-k="tone">Testton abspielen</button>
      <small class="snd">Tonstatus: ${o.sound}. Kein Ton? Stummschalter und Lautstärke am Gerät prüfen.</small>
      <button class="btn quiet" data-k="quality">Grafik: ${o.quality}</button>
      <button class="btn quiet" data-k="full">Vollbild</button>
      <button class="btn quiet" data-k="quit">Zum Titelbild</button></div></div>`, (p) => p.querySelectorAll('[data-k]').forEach((b) => { b.onclick = () => o.on(b.dataset.k); }));
  }
  death(o) {
    this.show(`<div class="center"><h2>Die Glut erlischt</h2><div>Sohle ${o.depth}, ${o.kills} Gegner erschlagen</div><div class="copper">${o.lost ? `${fmt(o.lost)} Kupfer bleiben in der Tiefe zurück.` : 'Deine Ausrüstung bleibt dir.'}</div>${o.weak ? `<div class="weak">Auch ${o.who?.startsWith('Schatten') ? 'der Schatten' : (o.who || 'der Boss').replace(/^Der (\S+).*/, 'der $1')} ist angeschlagen: Beim nächsten Versuch hat er ${o.weak}\u00a0% weniger Leben und schlägt schwächer zu.</div>` : ''}<button class="btn big" style="margin-top:12px">Neu entfachen</button>${o.up ? `<button class="btn" data-do="up" style="margin-top:10px">Erst stärker werden: zurück zu Sohle ${o.depth - 1}</button>` : ''}</div>`, (p) => { p.querySelector('.btn').onclick = o.go; if (o.up) p.querySelector('[data-do=up]').onclick = o.up; });
  }
}
