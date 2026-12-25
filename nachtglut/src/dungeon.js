// Stollen-Generator: Räume + Gänge auf einem Raster. Reine Logik, ohne Three.js.
import { makeRng } from './rng.js';

export const TILE = 2;
export const BOSS_EVERY = 3;
export const isBossDepth = (d) => d % BOSS_EVERY === 0;

export function generate(depth, seed) {
  const rng = makeRng(seed);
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
  const size = Math.min(34 + depth, 44);
  const g = makeGrid(size, size);
  const rooms = [];
  const want = Math.min(7 + Math.floor(depth / 2), 11);
  for (let t = 0; t < 400 && rooms.length < want; t++) {
    const r = { w: rng.int(5, 8), h: rng.int(5, 8) };
    r.x = rng.int(3, size - r.w - 4);
    r.y = rng.int(3, size - r.h - 4);
    if (rooms.some((o) => r.x < o.x + o.w + 2 && r.x + r.w + 2 > o.x && r.y < o.y + o.h + 2 && r.y + r.h + 2 > o.y)) continue;
    rooms.push(r);
  }
  for (const r of rooms) {
    carve(g, r.x, r.y, r.w, r.h);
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
  for (let i = 0; i < 2; i++) {
    const a = rng.int(0, rooms.length - 1), b = rng.int(0, rooms.length - 1);
    if (a !== b) links.push([a, b]);
  }
  for (const [a, b] of links) corridor(g, rng, center(rooms[a]), center(rooms[b]));

  // Start = Raum 0; Ausgang = der von dort am weitesten entfernte Raum
  const start = center(rooms[0]);
  const dist = flood(g, start.x, start.y);
  const at = (r) => { const c = center(r); return dist[c.y * g.w + c.x]; };
  let exitRoom = 0;
  rooms.forEach((r, i) => { if (at(r) > at(rooms[exitRoom])) exitRoom = i; });
  rooms.forEach((r, i) => { r.kind = i === 0 ? 'start' : i === exitRoom ? 'exit' : 'normal'; });
  const others = rooms.filter((r) => r.kind === 'normal');
  if (others.length) rng.pick(others).kind = 'rest';
  const treasure = others.filter((r) => r.kind === 'normal');
  if (treasure.length) rng.pick(treasure).kind = 'treasure';

  const level = { ...g, depth, boss: false, rooms, start, exit: center(rooms[exitRoom]), props: [], spawns: [] };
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
  const level = { ...g, depth, boss: true, rooms: [entry, hall], start: center(entry), exit: { x: 12, y: 7 }, props: [], spawns: [] };
  const P = (type, x, y) => level.props.push({ type, x: x * TILE, y: y * TILE, r: PROP_R[type], rot: rng.range(0, 6.28) });
  for (const [x, y] of [[8.5, 9], [17.5, 9], [8.5, 15], [17.5, 15]]) P('pillar', x, y);
  for (const [x, y] of [[7, 7.5], [19, 7.5], [7, 16.5], [19, 16.5]]) P('shroom', x, y);
  P('brazier', 11, 26); P('barrel', 15, 26); P('barrel', 15.2, 28.6);
  level.spawns.push({ type: 'boss', x: 13 * TILE, y: 10 * TILE, elite: false });
  return level;
}

function corridor(g, rng, a, b) {
  const w = rng.chance(0.3) ? 3 : 2;
  const run = (x0, y0, x1, y1) => carve(g, Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0) + w, Math.abs(y1 - y0) + w);
  if (rng.chance(0.5)) { run(a.x, a.y, b.x, a.y); run(b.x, a.y, b.x, b.y); }
  else { run(a.x, a.y, a.x, b.y); run(a.x, b.y, b.x, b.y); }
}

export const PROP_R = { pillar: 0.55, shroom: 0.7, brazier: 0.7, barrel: 0.55, chest: 0.8 };

function decorate(level, rng) {
  const free = (x, y, r) => level.props.every((p) => Math.hypot(p.x - x, p.y - y) > p.r + r + 0.9)
    && Math.hypot(cellToWorld(level.start.x) - x, cellToWorld(level.start.y) - y) > 3
    && Math.hypot(cellToWorld(level.exit.x) - x, cellToWorld(level.exit.y) - y) > 3.2;
  const place = (room, type, edge) => {
    for (let t = 0; t < 20; t++) {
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
      level.props.push({ type, x, y, r, rot: rng.range(0, Math.PI * 2) });
      return;
    }
  };
  for (const room of level.rooms) {
    const n = Math.round((room.w * room.h) / 22);
    for (let i = 0; i < n; i++) place(room, 'shroom', true);
    for (let i = 0; i < rng.int(1, 3); i++) place(room, 'barrel', true);
    if (room.w * room.h > 40) for (let i = 0; i < 2; i++) place(room, 'pillar', false);
    if (room.kind === 'rest') place(room, 'brazier', false);
    if (room.kind === 'treasure') place(room, 'chest', false);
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

function populate(level, rng) {
  const table = monsterTable(level.depth);
  for (const room of level.rooms) {
    if (room.kind === 'start' || room.kind === 'rest') continue;
    const base = 3 + Math.min(level.depth * 0.4, 3);
    let n = Math.round(base + rng.range(-1, 1.5) + (room.kind === 'treasure' ? 1 : 0));
    const eliteRoom = rng.chance(room.kind === 'treasure' ? 0.7 : 0.16);
    for (let i = 0; i < n; i++) {
      for (let t = 0; t < 12; t++) {
        const x = rng.range(room.x + 0.6, room.x + room.w - 0.6) * TILE;
        const y = rng.range(room.y + 0.6, room.y + room.h - 0.6) * TILE;
        if (!isFloor(level, worldToCell(x), worldToCell(y))) continue;
        if (level.props.some((p) => Math.hypot(p.x - x, p.y - y) < p.r + 0.8)) continue;
        level.spawns.push({ type: rng.weighted(table), x, y, elite: eliteRoom && i === 0 });
        break;
      }
    }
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
