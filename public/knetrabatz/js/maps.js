// 20 Karten auf 5 Tischen. Jede Karte beschreibt nur ihre linke Hälfte, die rechte entsteht durch Drehung um 180 Grad.
// Stempel:  w Wand, c Kiste (zerstörbar), h Versteck, p Pfütze (bremst), t Knopf-Trampolin
//   'w x y b h'        Rechteck
//   'w/ x y n'  'w\\ x y n'   Diagonale nach oben bzw. unten
//   'wo x y r'         Ring        'h. x y r'  Scheibe
//   'w: x y b h dx dy' Punktraster
export const W = 40, H = 24;
export const T = { FREE: 0, WALL: 1, CRATE: 2, HIDE: 3, PUDDLE: 4, TRAMP: 5 };
const CH = { w: 1, c: 2, h: 3, p: 4, t: 5 };

export const TABLES = [
  { id: 'bank', name: 'Werkbank' }, { id: 'beet', name: 'Hochbeet' }, { id: 'kueche', name: 'Küchentisch' },
  { id: 'decke', name: 'Flickendecke' }, { id: 'sims', name: 'Fenstersims bei Nacht' },
];

export const MAPS = [
  { id: 'leimtopf', name: 'Leimtopf', table: 0, s: 'w 8 4 1 5|w 8 15 1 5|c 8 9 1 2|h 11 10 3 4|w 14 5 4 1|w 14 18 4 1|h 14 6 4 2|c 17 11 1 2|p. 16 14 1.6|t 5 2 1 1' },
  { id: 'schraubzwinge', name: 'Schraubzwinge', table: 0, s: 'w 10 3 6 1|w 10 3 1 5|w 10 20 6 1|w 10 16 1 5|h 11 4 4 3|h 11 17 4 3|c 15 9 1 6|w 18 7 1 3|t 7 12 1 1|h 18 14 2 3' },
  { id: 'saegespaene', name: 'Sägespäne', table: 0, s: 'h. 9 6 2.4|h. 9 18 2.4|h. 17 12 2.6|w 13 8 2 2|w 13 14 2 2|w 6 11 1 2|c 16 3 2 2|c 16 19 2 2|w 18 6 1 1' },
  { id: 'schublade', name: 'Offene Schublade', table: 0, s: 'w 7 6 8 1|w 7 17 8 1|w 12 10 1 4|h 8 7 3 2|h 8 15 3 2|c 15 6 3 1|c 15 17 3 1|p 14 11 3 2|w 18 2 1 3|t 18 9 1 1' },
  { id: 'maulwurf', name: 'Maulwurfshügel', table: 1, s: 'wo 10 7 2|w. 10 17 1.2|h. 14 12 2|h 6 2 3 2|h 6 20 3 2|w. 17 4 1.2|c 16 16 2 2|p. 18 20 1.5|h 18 8 2 2' },
  { id: 'spalier', name: 'Bohnenspalier', table: 1, s: 'w: 7 4 9 17 4 4|h: 9 6 8 13 4 4|h 9 11 3 2|c: 7 6 9 13 4 4|h 17 10 2 4|p 13 21 4 1' },
  { id: 'giesskanne', name: 'Umgekippte Gießkanne', table: 1, s: 'p. 12 12 2.8|p 14 10 6 3|w 9 5 5 1|w 9 18 5 1|h 9 3 5 2|h 9 19 5 2|w 17 6 1 3|w 17 15 1 3|c 7 11 1 2|t 16 3 1 1' },
  { id: 'kompost', name: 'Komposthaufen', table: 1, s: 'c. 11 6 2|c. 11 18 2|w 11 6 1 1|w 11 18 1 1|h 14 10 4 4|w 8 11 2 2|w 15 3 1 3|w 15 18 1 3|h. 18 5 1.5|h. 18 19 1.5' },
  { id: 'zuckerdose', name: 'Zuckerdose', table: 2, s: 'wo 16 12 3|c 12 11 2 3|w 8 5 2 2|w 8 17 2 2|h 11 3 4 2|h 11 19 4 2|c 17 6 2 1|c 17 17 2 1|h 6 11 1 2' },
  { id: 'marmelade', name: 'Marmeladensturz', table: 2, s: 'p. 17 7 3|p. 13 16 2.6|w 9 4 1 4|w 9 13 1 3|w 13 11 4 1|h 10 4 2 3|h 15 19 4 2|c 14 4 1 3|t 6 19 1 1|w 18 14 1 2' },
  { id: 'brettchen', name: 'Fünf Brettchen', table: 2, s: 'w 7 3 4 2|w 7 19 4 2|w 9 10 2 4|w 14 6 4 2|w 14 16 4 2|h 11 3 2 2|h 11 19 2 2|h 14 8 4 1|h 14 15 4 1|c 14 11 1 2' },
  { id: 'krumen', name: 'Krümelschlacht', table: 2, s: 'c: 7 3 11 18 3 3|h 8 8 2 2|h 8 14 2 2|w 12 11 2 2|h 16 10 2 4|t 15 2 1 1|t 15 21 1 1' },
  { id: 'nadelkissen', name: 'Nadelkissen', table: 3, s: 'w: 8 3 11 18 5 3|h. 11 12 2|h 14 4 3 2|h 14 18 3 2|c 16 9 1 2|c 16 13 1 2|t 6 8 1 1|t 6 15 1 1' },
  { id: 'reissverschluss', name: 'Reißverschluss', table: 3, s: 'w 18 0 1 4|w 18 6 1 3|w 18 15 1 3|w 18 20 1 4|h 14 5 2 4|h 14 15 2 4|w 9 7 3 1|w 9 16 3 1|c 12 11 2 2|c 18 4 1 2|h 7 10 1 4' },
  { id: 'zickzack', name: 'Zickzackstich', table: 3, s: 'w\\ 7 3 5|w/ 7 20 5|w\\ 14 7 4|w/ 14 16 4|h. 8 12 1.8|h 13 3 4 2|h 13 19 4 2|c 14 11 2 2|p. 18 12 1.5' },
  { id: 'taschentuch', name: 'Das große Taschentuch', table: 3, s: 'w 6 6 1 3|w 6 15 1 3|h. 15 6 2.6|h. 15 18 2.6|c 10 11 2 2|w 12 2 1 2|w 12 20 1 2|t 17 12 1 1' },
  { id: 'eisblumen', name: 'Eisblumen', table: 4, s: 'w\\ 9 4 3|w/ 9 6 3|w\\ 9 17 3|w/ 9 19 3|p. 16 12 2.8|h 7 10 2 4|h 14 3 3 2|h 14 19 3 2|c 13 8 2 1|c 13 15 2 1|w 18 7 1 1' },
  { id: 'kerzenlicht', name: 'Kerzenlicht', table: 4, s: 'c: 8 4 10 16 3 5|w 12 6 3 1|w 12 17 3 1|w 15 10 1 4|h 9 10 3 4|h 17 3 2 2|h 17 19 2 2|w 6 7 1 2|w 6 15 1 2' },
  { id: 'moosmauer', name: 'Moosmauer', table: 4, s: 'w 7 9 5 1|w 7 14 5 1|h 8 10 4 4|w 14 3 1 5|w 14 16 1 5|h 15 4 2 3|h 15 17 2 3|c 14 11 2 2|p 18 5 2 3|t 10 6 1 1' },
  { id: 'schneetreiben', name: 'Schneetreiben', table: 4, s: 'w. 9 5 1.2|w. 13 9 1.2|w. 9 18 1.2|w. 14 17 1.2|h. 17 14 2|h. 12 13 1.4|p. 16 4 2|c 6 11 1 2|c 18 9 1 2|h 6 3 2 2' },
];

export function buildMap(def) {
  const g = new Uint8Array(W * H);
  const put = (x, y, v) => { if (x >= 0 && y >= 0 && x < W && y < H) { g[y * W + x] = v; g[(H - 1 - y) * W + (W - 1 - x)] = v; } };
  for (const st of def.s.split('|')) {
    const [op, ...a] = st.split(' '), n = a.map(Number), v = CH[op[0]], form = op[1];
    if (!form) for (let y = 0; y < n[3]; y++) for (let x = 0; x < n[2]; x++) put(n[0] + x, n[1] + y, v);
    else if (form === '/') for (let i = 0; i < n[2]; i++) { put(n[0] + i, n[1] - i, v); }
    else if (form === '\\') for (let i = 0; i < n[2]; i++) { put(n[0] + i, n[1] + i, v); }
    else if (form === ':') for (let y = 0; y < n[3]; y += n[5]) for (let x = 0; x < n[2]; x += n[4]) put(n[0] + x, n[1] + y, v);
    else for (let y = 0; y < H; y++) for (let x = 0; x < W / 2; x++) {
      const d = Math.hypot(x - n[0], y - n[1]);
      if (form === '.' ? d <= n[2] : Math.abs(d - n[2]) < .5 && Math.abs(x - n[0]) > .5 && Math.abs(y - n[1]) > .5) put(x, y, v);
    }
  }
  // Startzonen, Mitte und Nebenziele bleiben frei
  const clear = (cx, cy, r) => { for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (Math.hypot(x + .5 - cx, y + .5 - cy) < r && g[y * W + x] !== T.HIDE) g[y * W + x] = 0; };
  clear(3, 12, 3.2); clear(W - 3, 12, 3.2); clear(20, 12, 1.9);
  for (const [x, y] of FFA_SPAWNS) clear(x, y, 1.1);
  return g;
}
export const FFA_SPAWNS = [[3, 3], [37, 21], [3, 21], [37, 3], [13, 1.5], [27, 22.5], [13, 22.5], [27, 1.5]];
export const BASE = [[3, 12], [37, 12]];
export const teamSpawn = (team, i) => { const y = 12 + [-3.6, -1.3, 1.3, 3.6][i % 4]; return team ? [38, 24 - y] : [2, y]; };
export const solid = v => v === T.WALL || v === T.CRATE;
