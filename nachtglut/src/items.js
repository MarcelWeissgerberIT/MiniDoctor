// Beute, Werte, Stufen und Gaben. Reine Logik.
export const RARITY = [
  { id: 'schlicht', name: 'Schlicht', color: '#b9b2a6', affixes: 0, mult: 1 },
  { id: 'gut', name: 'Solide', color: '#5fc9a4', affixes: 1, mult: 1.12 },
  { id: 'selten', name: 'Selten', color: '#b68cff', affixes: 2, mult: 1.28 },
  { id: 'glut', name: 'Glutgeboren', color: '#ff8a3c', affixes: 3, mult: 1.5 },
];

export const SLOTS = { waffe: 'Waffe', ruestung: 'Rüstung', kopf: 'Kopf', stiefel: 'Stiefel', ring: 'Ring', anhaenger: 'Anhänger' };

// icon = Index im 4×4-Bogen items.webp
export const BASES = [
  { slot: 'waffe', name: 'Köhleraxt', icon: 0, dmg: 1 },
  { slot: 'waffe', name: 'Grubenhacke', icon: 1, dmg: 1.05 },
  { slot: 'waffe', name: 'Kupferhippe', icon: 2, dmg: 0.92, crit: 5 },
  { slot: 'waffe', name: 'Gießerhammer', icon: 3, dmg: 1.12 },
  { slot: 'ruestung', name: 'Rußmantel', icon: 4, armor: 1 },
  { slot: 'ruestung', name: 'Schuppenweste', icon: 5, armor: 1.2 },
  { slot: 'ruestung', name: 'Wurzelharnisch', icon: 6, armor: 0.9, hp: 12 },
  { slot: 'ruestung', name: 'Schieferpanzer', icon: 7, armor: 1.4 },
  { slot: 'kopf', name: 'Lederkapuze', icon: 8, armor: 0.5 },
  { slot: 'kopf', name: 'Grubenhelm', icon: 9, armor: 0.65 },
  { slot: 'kopf', name: 'Beinmaske', icon: 10, armor: 0.4, crit: 3 },
  { slot: 'stiefel', name: 'Eisenstiefel', icon: 11, armor: 0.45, speed: 3 },
  { slot: 'ring', name: 'Glutring', icon: 12, energy: 8 },
  { slot: 'anhaenger', name: 'Kristallamulett', icon: 13, hp: 14 },
  { slot: 'anhaenger', name: 'Glöckchen', icon: 14, crit: 3, energy: 4 },
];

export const AFFIXES = {
  dmgPct: { label: '% Schaden', base: 6, per: 0.9, names: ['der Wucht', 'des Zorns'] },
  hp: { label: ' Leben', base: 10, per: 3, names: ['der Eiche', 'des Bergs'] },
  armor: { label: ' Rüstung', base: 3, per: 1.2, names: ['des Schiefers', 'der Kruste'] },
  crit: { label: '% kritische Treffer', base: 3, per: 0.35, cap: 15, names: ['des Falken', 'der Scharte'] },
  haste: { label: '% Angriffstempo', base: 5, per: 0.4, cap: 18, names: ['der Eile', 'des Funkens'] },
  leech: { label: ' Leben pro Treffer', base: 1, per: 0.3, names: ['des Egels', 'der Wurzel'] },
  energy: { label: ' Glut', base: 6, per: 0.8, cap: 40, names: ['der Kohle', 'des Meilers'] },
  speed: { label: '% Lauftempo', base: 3, per: 0.2, cap: 10, names: ['des Windes', 'der Flucht'] },
};
export const STAT_LABEL = { dmg: ' Schaden', ...Object.fromEntries(Object.entries(AFFIXES).map(([k, v]) => [k, v.label])) };

let nextId = 1;
export function rollItem(rng, depth, luck = 0, forceRarity = null) {
  const r = forceRarity ?? rng.weighted([[0, 56], [1, 30 + luck * 6], [2, 10 + luck * 5], [3, 1.6 + luck * 2]]);
  const rar = RARITY[r];
  const base = rng.pick(BASES);
  const power = depth + rng.range(-0.4, 0.6);
  const stats = {};
  const add = (k, v) => { stats[k] = (stats[k] || 0) + v; };
  if (base.dmg) add('dmg', Math.max(1, Math.round((5 + power * 2.6) * base.dmg * rar.mult)));
  if (base.armor) add('armor', Math.max(1, Math.round((5 + power * 2.2) * base.armor * rar.mult)));
  if (base.hp) add('hp', Math.round(base.hp * (1 + power * 0.2) * rar.mult));
  if (base.crit) add('crit', base.crit);
  if (base.energy) add('energy', base.energy);
  if (base.speed) add('speed', base.speed);
  const pool = Object.keys(AFFIXES);
  const used = [];
  for (let i = 0; i < rar.affixes; i++) {
    const k = pool.splice(rng.int(0, pool.length - 1), 1)[0];
    const a = AFFIXES[k];
    let v = (a.base + a.per * power) * rng.range(0.8, 1.2) * (r === 3 ? 1.2 : 1);
    if (a.cap) v = Math.min(v, a.cap);
    add(k, Math.max(1, Math.round(v)));
    used.push(k);
  }
  const suffix = used.length ? ' ' + rng.pick(AFFIXES[used[0]].names) : '';
  return { id: Date.now().toString(36) + (nextId++).toString(36), slot: base.slot, icon: base.icon, name: base.name + suffix, rarity: r, depth, plus: 0, stats };
}

export const starterAxe = () => ({ id: 'start', slot: 'waffe', icon: 0, name: 'Alte Köhleraxt', rarity: 0, depth: 0, plus: 0, stats: { dmg: 5 } });

const WEIGHT = { dmg: 3.2, armor: 1.1, hp: 0.5, dmgPct: 2.4, crit: 2.2, haste: 2.2, leech: 4, energy: 0.5, speed: 1.4 };
export const plusFactor = (it) => 1 + it.plus * 0.1;
export const itemStat = (it, k) => {
  const v = it.stats[k] || 0;
  return k === 'dmg' || k === 'armor' || k === 'hp' ? Math.round(v * plusFactor(it)) : v;
};
export const itemScore = (it) => (it ? Object.keys(it.stats).reduce((s, k) => s + itemStat(it, k) * (WEIGHT[k] || 1), 0) : 0);
export const salvageValue = (it) => Math.round((4 + it.depth * 2) * (1 + it.rarity * 1.6) * plusFactor(it));
export const upgradeCost = (it) => Math.round((14 + it.depth * 7) * (1 + it.rarity * 0.5) * Math.pow(1.45, it.plus));
export const MAX_PLUS = 9;

export const xpForLevel = (l) => Math.round(28 * Math.pow(l, 1.55));

// Gaben: beim Stufenaufstieg wählt man eine von dreien.
export const BOONS = [
  { id: 'kraft', name: 'Schwere Hand', text: '+12 % Schaden', max: 8, icon: 0, stats: { dmgPct: 12 } },
  { id: 'leben', name: 'Dicke Rinde', text: '+22 Leben', max: 8, icon: 6, stats: { hp: 22 } },
  { id: 'tempo', name: 'Funkenflug', text: '+9 % Angriffstempo', max: 5, icon: 1, stats: { haste: 9 } },
  { id: 'krit', name: 'Scharfes Auge', text: '+6 % kritische Treffer', max: 5, icon: 0, stats: { crit: 6 } },
  { id: 'glut', name: 'Tiefe Glut', text: '+15 Glut, schnellere Erholung', max: 4, icon: 5, stats: { energy: 15 } },
  { id: 'egel', name: 'Zehrende Klinge', text: '+2 Leben pro Treffer', max: 4, icon: 6, stats: { leech: 2 } },
  { id: 'faecher', name: 'Glutfächer', text: 'Glutlanze wirft zwei Lanzen mehr', max: 2, icon: 2 },
  { id: 'sog', name: 'Feuersog', text: 'Wirbel zieht Gegner heran und trifft weiter', max: 2, icon: 1 },
  { id: 'beben', name: 'Nachbeben', text: 'Erdbrand bebt ein zweites Mal', max: 1, icon: 4 },
  { id: 'spur', name: 'Feuerspur', text: 'Die Rolle hinterlässt Flammen', max: 2, icon: 3 },
  { id: 'flasche', name: 'Große Flasche', text: '+1 Trank, heilt stärker', max: 3, icon: 6 },
  { id: 'brand', name: 'Schwelbrand', text: 'Treffer setzen Gegner in Brand', max: 3, icon: 5 },
];
export function rollBoons(rng, owned) {
  const pool = BOONS.filter((b) => (owned[b.id] || 0) < b.max);
  const out = [];
  while (out.length < 3 && pool.length) out.push(pool.splice(rng.int(0, pool.length - 1), 1)[0]);
  return out;
}

export function heroStats(level, equip, boons) {
  const s = { dmg: 0, armor: 0, hp: 0, dmgPct: 0, crit: 5, haste: 0, leech: 0, energy: 0, speed: 0 };
  for (const it of Object.values(equip)) if (it) for (const k in it.stats) s[k] += itemStat(it, k);
  for (const b of BOONS) if (b.stats && boons[b.id]) for (const k in b.stats) s[k] += b.stats[k] * boons[b.id];
  const dmg = (6 + level * 1.4 + s.dmg) * (1 + s.dmgPct / 100);
  return {
    dmgMin: dmg * 0.85, dmgMax: dmg * 1.15,
    maxHp: Math.round(90 + level * 10 + s.hp),
    maxEnergy: 100 + s.energy,
    energyRegen: 7 + (boons.glut || 0) * 1.5,
    armor: s.armor,
    crit: Math.min(s.crit, 60) / 100,
    haste: 1 + Math.min(s.haste, 80) / 100,
    leech: s.leech,
    speed: 5.4 * (1 + Math.min(s.speed, 30) / 100),
    potions: 3 + (boons.flasche || 0),
    potionHeal: 0.4 + (boons.flasche || 0) * 0.08,
  };
}
// Rüstung mindert Schaden mit abnehmendem Ertrag, nie über 70 %.
export const mitigate = (dmg, armor, depth) => dmg * (1 - Math.min(0.7, armor / (armor + 45 + depth * 14)));
