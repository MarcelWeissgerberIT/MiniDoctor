// Stollen-Generator: Räume + Gänge auf einem Raster. Reine Logik, ohne Three.js.
import { makeRng } from './rng.js';

export const TILE = 2;
export const BOSS_EVERY = 3;
export const isBossDepth = (d) => d % BOSS_EVERY === 0;
// Sohle 12 ist das Finale; danach geht es endlos weiter, und alle zwölf Sohlen kehrt sein Schatten wieder.
export const FINAL_DEPTH = 12;
export const isFinalDepth = (d) => d % FINAL_DEPTH === 0;

export function generate(depth, seed) {
  const rng = makeRng(seed);
  if (isFinalDepth(depth)) return finalLevel(rng, depth);
  return isBossDepth(depth) ? bossLevel(rng, depth) : mineLevel(rng, depth);
}

const makeGrid = (w, h) => ({ w, h, cells: new Uint8Array(w * h) });
const carve = (g, x0, y0, w, h) => {
  for (let y = y0; y < y0 + h; y++)
    for (let x = x0; x < x0 + w; x++)
      if (x > 1 && y > 1 && x < g.w - 2 && y < g.h - 2) g.cells[y * g.w + x] = 1;
};
const center = (r) => ({ x: Math.floor(r.x + r.w / 2), y: Math.floor(r.y + r.h / 2) });

export const isFloor = (g, x, y) => x >= 0 && y >= 0 && x < g.w && y < g.h && g.cells[y * g.w + x] === 1;
export const cellToWorld = (c) => (c + 0.5) * TILE;
export const worldToCell = (v) => Math.floor(v / TILE);

function mineLevel(rng, depth) {
  const size = Math.min(50 + depth, 62);
  const g = makeGrid(size, size);
  const rooms = [];
  const want = Math.min(11 + Math.floor(depth / 2), 16);
  for (let t = 0; t < 700 && rooms.length < want; t++) {
    // Der Startraum bleibt klein, dazwischen liegen immer wieder große Hallen
    const hall = rooms.length % 3 === 1;
    const r = hall ? { w: rng.int(8, 11), h: rng.int(8, 11) } : { w: rng.int(5, 8), h: rng.int(5, 8) };
    r.x = rng.int(3, size - r.w - 4);
    r.y = rng.int(3, size - r.h - 4);
    if (rooms.some((o) => r.x < o.x + o.w + 2 && r.x + r.w + 2 > o.x && r.y < o.y + o.h + 2 && r.y + r.h + 2 > o.y)) continue;
    rooms.push(r);
  }
  for (const r of rooms) {
    carve(g, r.x, r.y, r.w, r.h);
    if (r.w >= 7 && r.h >= 7) r.shape = rng.weighted([['eckig', 3], ['rund', 4], ['felsen', r.w >= 8 && r.h >= 8 ? 4 : 0]]);
    if (r.shape === 'rund') {
      for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++)
        if (Math.hypot((x + 0.5) / r.w - 0.5, (y + 0.5) / r.h - 0.5) > 0.52) g.cells[(r.y + y) * g.w + r.x + x] = 0;
      continue;
    }
    // Vier Felsblöcke geben Deckung und machen aus der Halle einen Kampfplatz
    if (r.shape === 'felsen') for (const x of [r.x + 2, r.x + r.w - 3]) for (const y of [r.y + 2, r.y + r.h - 3]) g.cells[y * g.w + x] = 0;
    // Ecken abknabbern, damit die Räume nicht wie Kisten wirken
    for (const [cx, cy] of [[r.x, r.y], [r.x + r.w - 1, r.y], [r.x, r.y + r.h - 1], [r.x + r.w - 1, r.y + r.h - 1]])
      if (rng.chance(0.65)) g.cells[cy * g.w + cx] = 0;
  }
  // Minimaler Spannbaum über die Raummitten, dazu ein, zwei Rundwege
  const linked = [0];
  const links = [];
  const d = (a, b) => { const p = center(rooms[a]), q = center(rooms[b]); return Math.abs(p.x - q.x) + Math.abs(p.y - q.y); };
  while (linked.length < rooms.length) {
    let best = null;
    for (const a of linked) for (let b = 0; b < rooms.length; b++)
      if (!linked.includes(b) && (!best || d(a, b) < best.d)) best = { a, b, d: d(a, b) };
    linked.push(best.b);
    links.push([best.a, best.b]);
  }
  for (let i = 0; i < 4; i++) {
    const a = rng.int(0, rooms.length - 1), b = rng.int(0, rooms.length - 1);
    if (a !== b) links.push([a, b]);
  }
  for (const [a, b] of links) corridor(g, rng, center(rooms[a]), center(rooms[b]));

  // Start = Raum 0; Ausgang = der von dort am weitesten entfernte Raum
  const start = center(rooms[0]);
  const dist = flood(g, start.x, start.y);
  g.cells.forEach((c, i) => { if (c && dist[i] < 0) g.cells[i] = 0; }); // abgeschnittene Zipfel zuschütten
  const at = (r) => { const c = center(r); return dist[c.y * g.w + c.x]; };
  let exitRoom = 0;
  rooms.forEach((r, i) => { if (at(r) > at(rooms[exitRoom])) exitRoom = i; });
  rooms.forEach((r, i) => { r.kind = i === 0 ? 'start' : i === exitRoom ? 'exit' : 'normal'; });
  // Besondere Räume: Glocke (Wellenkampf) braucht Platz, der Rest wird verlost
  const pickRoom = (kind, ok = () => true) => { const c = rooms.filter((r) => r.kind === 'normal' && ok(r)); if (c.length) rng.pick(c).kind = kind; };
  pickRoom('bell', (r) => r.w * r.h >= 49 && r.shape !== 'felsen');
  for (const k of ['rest', 'treasure', 'shrine', 'treasure', 'rest']) pickRoom(k);

  const level = { ...g, depth, boss: false, rooms, start, exit: center(rooms[exitRoom]), props: [], spawns: [], vents: [] };
  decorate(level, rng);
  populate(level, rng);
  return level;
}

function bossLevel(rng, depth) {
  const g = makeGrid(26, 34);
  const hall = { x: 5, y: 5, w: 16, h: 14, kind: 'boss' };
  const entry = { x: 10, y: 25, w: 6, h: 5, kind: 'start' };
  carve(g, hall.x, hall.y, hall.w, hall.h);
  carve(g, entry.x, entry.y, entry.w, entry.h);
  carve(g, 12, 18, 2, 8);
  for (const [x, y] of [[5, 5], [6, 5], [5, 6], [20, 5], [19, 5], [20, 6], [5, 18], [6, 18], [5, 17], [20, 18], [19, 18], [20, 17]]) g.cells[y * g.w + x] = 0;
  const level = { ...g, depth, boss: true, rooms: [entry, hall], start: center(entry), exit: { x: 12, y: 7 }, props: [], spawns: [], vents: [] };
  const P = (type, x, y) => level.props.push({ type, x: x * TILE, y: y * TILE, r: PROP_R[type], rot: rng.range(0, 6.28) });
  for (const [x, y] of [[8.5, 9], [17.5, 9], [8.5, 15], [17.5, 15]]) P('pillar', x, y);
  for (const [x, y] of [[7, 7.5], [19, 7.5], [7, 16.5], [19, 16.5]]) P('shroom', x, y);
  P('chest', 10.9, 28.7); level.props.at(-1).prep = true; // Vorrat vor dem Kampf, siehe game.enter
  P('brazier', 11, 26); P('barrel', 15, 26); P('barrel', 15.2, 28.6);
  level.spawns.push({ type: 'boss', x: 13 * TILE, y: 10 * TILE, elite: false });
  return level;
}

// Die Gießerei: ein großes Rund mit vier Schmelzbecken am Rand
function finalLevel(rng, depth) {
  const g = makeGrid(28, 35);
  const hall = { x: 5, y: 4, w: 18, h: 16, kind: 'boss' };
  const entry = { x: 11, y: 26, w: 6, h: 5, kind: 'start' };
  carve(g, hall.x, hall.y, hall.w, hall.h);
  for (let y = 0; y < hall.h; y++) for (let x = 0; x < hall.w; x++)
    if (Math.hypot((x + 0.5) / hall.w - 0.5, (y + 0.5) / hall.h - 0.5) > 0.53) g.cells[(hall.y + y) * g.w + hall.x + x] = 0;
  carve(g, entry.x, entry.y, entry.w, entry.h);
  carve(g, 13, 19, 2, 8);
  const level = { ...g, depth, boss: true, final: true, rooms: [entry, hall], start: center(entry), exit: { x: 13, y: 6 }, props: [], spawns: [], vents: [], forges: [] };
  const P = (type, x, y) => level.props.push({ type, x: x * TILE, y: y * TILE, r: PROP_R[type], rot: rng.range(0, 6.28) });
  for (const [x, y] of [[9.5, 8.5], [18.5, 8.5], [9.5, 15.5], [18.5, 15.5]]) P('pillar', x, y);
  for (const [x, y] of [[7, 9.5], [21, 9.5], [7.6, 15.2], [20.4, 15.2], [11, 6], [17, 6]]) level.forges.push({ x: x * TILE, y: y * TILE });
  P('chest', 11.9, 29.7); level.props.at(-1).prep = true;
  P('brazier', 12, 27); P('barrel', 16, 27); P('barrel', 16.2, 29.6);
  level.spawns.push({ type: 'final', x: 14 * TILE, y: 10.5 * TILE, elite: false });
  return level;
}

function corridor(g, rng, a, b) {
  const w = rng.chance(0.3) ? 3 : 2;
  const run = (x0, y0, x1, y1) => carve(g, Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0) + w, Math.abs(y1 - y0) + w);
  if (rng.chance(0.5)) { run(a.x, a.y, b.x, a.y); run(b.x, a.y, b.x, b.y); }
  else { run(a.x, a.y, a.x, b.y); run(a.x, b.y, b.x, b.y); }
}

export const PROP_R = { pillar: 0.55, shroom: 0.7, brazier: 0.7, barrel: 0.55, chest: 0.8, bell: 0.95, shrine: 0.55 };

function decorate(level, rng) {
  const free = (x, y, r) => level.props.every((p) => Math.hypot(p.x - x, p.y - y) > p.r + r + 0.9)
    && Math.hypot(cellToWorld(level.start.x) - x, cellToWorld(level.start.y) - y) > 3
    && Math.hypot(cellToWorld(level.exit.x) - x, cellToWorld(level.exit.y) - y) > 3.2;
  const place = (room, type, edge) => {
    for (let t = 0; t < 40; t++) {
      const m = edge ? 0.9 : PROP_R[type] + 1.1; // frei stehende Dinge lassen ringsum Platz zum Vorbeigehen
      let x = rng.range(room.x + m / TILE, room.x + room.w - m / TILE) * TILE;
      let y = rng.range(room.y + m / TILE, room.y + room.h - m / TILE) * TILE;
      if (edge) {
        if (rng.chance(0.5)) x = (rng.chance(0.5) ? room.x * TILE + m : (room.x + room.w) * TILE - m);
        else y = (rng.chance(0.5) ? room.y * TILE + m : (room.y + room.h) * TILE - m);
      }
      const r = PROP_R[type];
      if (!isFloor(level, worldToCell(x), worldToCell(y)) || !free(x, y, r)) continue;
      if (edge && nearCorridor(level, room, x, y)) continue;
      const p = { type, x, y, r, rot: rng.range(0, Math.PI * 2) };
      level.props.push(p);
      return p;
    }
  };
  // Das Wichtige zuerst, damit es sicher Platz findet
  const SPECIAL = { rest: 'brazier', treasure: 'chest', bell: 'bell', shrine: 'shrine' };
  for (const room of level.rooms) if (SPECIAL[room.kind]) {
    const p = place(room, SPECIAL[room.kind], false);
    if (p && room.kind === 'treasure') p.trap = rng.chance(0.45); // Hinterhalt beim Öffnen
  }
  for (const room of level.rooms) {
    const n = Math.min(4, Math.round((room.w * room.h) / 22));
    for (let i = 0; i < n; i++) place(room, 'shroom', true);
    for (let i = 0; i < rng.int(1, 3); i++) place(room, 'barrel', true);
    if (room.w * room.h > 40 && room.kind !== 'bell' && room.shape !== 'felsen') for (let i = 0; i < 2; i++) place(room, 'pillar', false);
  }
  // Sporenschlote: stoßen regelmäßig Gas aus, treffen Heldin und Gegner
  if (level.depth < 2) return;
  const spots = level.rooms.filter((r) => ['normal', 'treasure', 'shrine'].includes(r.kind));
  for (let i = 0, n = Math.min(2 + level.depth, 9); i < n && spots.length; i++) {
    const room = rng.pick(spots);
    for (let t = 0; t < 20; t++) {
      const x = rng.range(room.x + 1, room.x + room.w - 1) * TILE, y = rng.range(room.y + 1, room.y + room.h - 1) * TILE;
      if (!isFloor(level, worldToCell(x), worldToCell(y)) || !free(x, y, 0.8) || level.vents.some((v) => Math.hypot(v.x - x, v.y - y) < 4)) continue;
      level.vents.push({ x, y, r: 1.8, t: rng.range(0.5, 4) });
      break;
    }
  }
}

// Liegt außerhalb der nächsten Raumkante direkt ein Gang? Dann nichts davor stellen.
function nearCorridor(level, room, x, y) {
  const cx = worldToCell(x), cy = worldToCell(y);
  const out = [];
  if (cx <= room.x) out.push([room.x - 1, cy]);
  if (cx >= room.x + room.w - 1) out.push([room.x + room.w, cy]);
  if (cy <= room.y) out.push([cx, room.y - 1]);
  if (cy >= room.y + room.h - 1) out.push([cx, room.y + room.h]);
  return out.some(([a, b]) => isFloor(level, a, b) || isFloor(level, a + 1, b) || isFloor(level, a - 1, b) || isFloor(level, a, b + 1) || isFloor(level, a, b - 1));
}

export function monsterTable(depth) {
  const t = [['husk', 10]];
  if (depth >= 1) t.push(['spore', 3 + depth * 0.4]);
  if (depth >= 2) t.push(['runner', 4 + depth * 0.5]);
  if (depth >= 2) t.push(['brute', 1 + depth * 0.35]);
  return t;
}

// Rudel: jeder Raum bekommt eine Zusammensetzung, damit sich die Kämpfe unterscheiden.
const PACKS = [
  { id: 'gemischt', w: 8, from: 1, n: 1 },
  { id: 'horde', w: 4, from: 1, n: 1.5, types: [['husk', 1]] },
  { id: 'nest', w: 3, from: 1, n: 0.9, types: [['spore', 2], ['husk', 1]] },
  { id: 'meute', w: 4, from: 2, n: 1.15, types: [['runner', 1]] },
  { id: 'bruch', w: 3, from: 4, n: 0.6, types: [['brute', 1], ['spore', 1]] },
];
export const MAX_SPAWNS = 62;

function populate(level, rng) {
  const table = monsterTable(level.depth);
  const packs = PACKS.filter((p) => level.depth >= p.from).map((p) => [p, p.w]);
  const put = (type, elite, x, y, guard) => {
    if (!isFloor(level, worldToCell(x), worldToCell(y)) || level.props.some((p) => Math.hypot(p.x - x, p.y - y) < p.r + 0.8)) return false;
    level.spawns.push({ type, x, y, elite, ...(guard && { guard: true }) });
    return true;
  };
  // Der Wächter steht am Schacht; erst sein Tod gibt den Abstieg frei
  const ex = cellToWorld(level.exit.x), ey = cellToWorld(level.exit.y);
  const kind = level.depth === 1 ? 'husk' : rng.pick(['brute', 'husk', 'runner']);
  let placed = false;
  for (let t = 0; t < 80 && !placed; t++) { const a = rng.range(0, Math.PI * 2), d = rng.range(2.4, 4); placed = put(kind, true, ex + Math.cos(a) * d, ey + Math.sin(a) * d, true); }
  if (!placed) level.spawns.push({ type: kind, x: ex, y: ey, elite: true, guard: true });

  for (const room of level.rooms) {
    if (['start', 'rest', 'bell'].includes(room.kind)) continue;
    const pack = room.kind === 'exit' ? PACKS[0] : rng.weighted(packs);
    const base = Math.min(2 + (room.w * room.h) / 22 + Math.min(level.depth * 0.3, 2.5), 8);
    const n = Math.max(2, Math.round((base + rng.range(-1, 1.2)) * pack.n * (room.kind === 'exit' ? 0.6 : 1)));
    const eliteRoom = room.kind !== 'exit' && rng.chance(room.kind === 'treasure' ? 0.6 : 0.16);
    for (let i = 0; i < n && level.spawns.length < MAX_SPAWNS; i++)
      for (let t = 0; t < 12; t++)
        if (put(rng.weighted(pack.types || table), eliteRoom && i === 0, rng.range(room.x + 0.6, room.x + room.w - 0.6) * TILE, rng.range(room.y + 0.6, room.y + room.h - 0.6) * TILE)) break;
  }
}

// Breitensuche: Schrittabstand jeder Bodenzelle zum Ziel (-1 = unerreichbar).
export function flood(g, tx, ty, max = Infinity, out = new Int16Array(g.w * g.h)) {
  out.fill(-1);
  if (!isFloor(g, tx, ty)) return out;
  const q = [ty * g.w + tx];
  out[q[0]] = 0;
  for (let i = 0; i < q.length; i++) {
    const c = q[i], d = out[c];
    if (d >= max) continue;
    for (const n of [c - 1, c + 1, c - g.w, c + g.w]) if (g.cells[n] === 1 && out[n] < 0) { out[n] = d + 1; q.push(n); }
  }
  return out;
}

export function lineOfSight(g, x0, y0, x1, y1) {
  const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 0.5);
  for (let i = 1; i < n; i++) {
    const t = i / n;
    if (!isFloor(g, worldToCell(x0 + (x1 - x0) * t), worldToCell(y0 + (y1 - y0) * t))) return false;
  }
  return true;
}

// Kreis gegen Wände und Requisiten schieben; ändert p.x/p.y.
export function collide(level, p, r) {
  const cx = worldToCell(p.x), cy = worldToCell(p.y);
  for (let y = cy - 1; y <= cy + 1; y++) for (let x = cx - 1; x <= cx + 1; x++) {
    if (isFloor(level, x, y)) continue;
    const nx = Math.max(x * TILE, Math.min(p.x, (x + 1) * TILE));
    const ny = Math.max(y * TILE, Math.min(p.y, (y + 1) * TILE));
    const dx = p.x - nx, dy = p.y - ny, d = Math.hypot(dx, dy);
    if (d >= r || d === 0) continue;
    p.x = nx + (dx / d) * r;
    p.y = ny + (dy / d) * r;
  }
  for (const o of level.props) {
    if (o.gone) continue;
    const dx = p.x - o.x, dy = p.y - o.y, d = Math.hypot(dx, dy), m = r + o.r;
    if (d < m && d > 0.001) { p.x = o.x + (dx / d) * m; p.y = o.y + (dy / d) * m; }
  }
}
