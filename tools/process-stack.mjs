// Post-processes the raw Higgsfield generations in assets-src/stack/ for the
// arcade game "Turmvisite": cuts the sprite sheets, traces every outline,
// decomposes it into convex physics parts and packs one atlas.
import sharp from 'sharp';
import decomp from 'poly-decomp-es';
import { mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const SRC = 'assets-src/stack';
const OUT = 'public/assets/stack';
mkdirSync(OUT, { recursive: true });

const SRC_PPU = 358; // source pixels per world unit
const PPU = 130; // atlas pixels per world unit
const TRACE = 24; // trace grid cells per world unit
const INSET = 0.02; // felt is soft: items may sink into each other a little

// [name, extra rotation in degrees] per grid cell; null = unused
const SHEETS = {
  s1: ['brain', 'heart', 'stomach', 'lungs', 'liver', 'tooth', 'bone', 'kidney', 'cell', null, 'gut', 'virus'],
  s2: ['aid', 'bottle', 'capsule', 'plaster', 'gauze', 'blood', 'book', 'soap', 'teddy', 'boot', ['warmer', 22], 'bag'],
};

async function trimmed(img) {
  const { data, info } = await img.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: W, height: H } = info;
  let x0 = W, y0 = H, x1 = 0, y1 = 0;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++)
      if (data[(y * W + x) * 4 + 3] > 60) {
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      }
  const box = { left: x0, top: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
  return { buf: await sharp(data, { raw: { width: W, height: H, channels: 4 } }).extract(box).png().toBuffer(), w: box.width, h: box.height };
}

/** Outer boundary of the solid pixels as a closed polyline (Moore tracing). */
function trace(solid, W, H) {
  const at = (x, y) => x >= 0 && y >= 0 && x < W && y < H && solid[y * W + x];
  let sx = -1, sy = -1;
  outer: for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (at(x, y)) { sx = x; sy = y; break outer; }
  const N = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
  const pts = [];
  let x = sx, y = sy, dir = 0;
  do {
    pts.push([x + 0.5, y + 0.5]);
    let i = 0;
    for (; i < 8; i++) {
      const d = (dir + 6 + i) % 8;
      if (at(x + N[d][0], y + N[d][1])) { x += N[d][0]; y += N[d][1]; dir = d; break; }
    }
    if (i === 8) break;
  } while ((x !== sx || y !== sy) && pts.length < 5000);
  return pts;
}

function simplify(pts, eps) {
  if (pts.length < 3) return pts;
  const [a, b] = [pts[0], pts[pts.length - 1]];
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-9;
  let best = 0, at = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const d = L < 1e-6 ? Math.hypot(pts[i][0] - a[0], pts[i][1] - a[1])
      : Math.abs((b[0] - a[0]) * (a[1] - pts[i][1]) - (a[0] - pts[i][0]) * (b[1] - a[1])) / L;
    if (d > best) { best = d; at = i; }
  }
  if (best <= eps) return [a, b];
  return [...simplify(pts.slice(0, at + 1), eps).slice(0, -1), ...simplify(pts.slice(at), eps)];
}

async function shapeOf(buf, w, h) {
  const uw = w / SRC_PPU, uh = h / SRC_PPU;
  const pad = 2, W = Math.round(uw * TRACE), H = Math.round(uh * TRACE);
  const alpha = await sharp(buf).resize(W, H, { fit: 'fill' }).extractChannel(3).raw().toBuffer();
  const GW = W + pad * 2, GH = H + pad * 2;
  const solid = new Uint8Array(GW * GH);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) solid[(y + pad) * GW + x + pad] = alpha[y * W + x] > 128 ? 1 : 0;
  const line = trace(solid, GW, GH);
  const half = line.length >> 1;
  const poly = [...simplify(line.slice(0, half + 1), 1).slice(0, -1), ...simplify([...line.slice(half), line[0]], 1).slice(0, -1)]
    // world units, centred on the sprite, y up
    .map(([x, y]) => [((x - pad) / TRACE - uw / 2) * (1 - (2 * INSET) / uw), -((y - pad) / TRACE - uh / 2) * (1 - (2 * INSET) / uh)]);
  decomp.makeCCW(poly);
  decomp.removeCollinearPoints(poly, 0.03);
  const area = (p) => Math.abs(p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2);
  const parts = [];
  for (const p of decomp.quickDecomp(poly)) {
    if (area(p) < 0.004) continue;
    // Box2D polygons hold at most 12 vertices; split larger ones as a fan
    for (let i = 1; i < p.length - 1; i += 10) parts.push([p[0], ...p.slice(i, i + 11)]);
  }
  const r = (n) => Math.round(n * 1000) / 1000;
  return { w: r(uw), h: r(uh), area: r(area(poly)), parts: parts.map((p) => p.map(([x, y]) => [r(x), r(y)])) };
}

const items = {};
const sprites = [];
for (const [sheet, cells] of Object.entries(SHEETS)) {
  const { width, height } = await sharp(`${SRC}/${sheet}.png`).metadata();
  const cw = Math.floor(width / 4), ch = Math.floor(height / 3);
  for (const [i, cell] of cells.entries()) {
    if (!cell) continue;
    const [name, rot] = [].concat(cell);
    let img = sharp(`${SRC}/${sheet}.png`).extract({ left: (i % 4) * cw, top: Math.floor(i / 4) * ch, width: cw, height: ch });
    if (rot) img = sharp(await img.png().toBuffer()).rotate(rot, { background: '#0000' });
    const { buf, w, h } = await trimmed(img);
    items[name] = await shapeOf(buf, w, h);
    const aw = Math.round((w / SRC_PPU) * PPU), ah = Math.round((h / SRC_PPU) * PPU);
    sprites.push({ name, w: aw, h: ah, input: await sharp(buf).resize(aw, ah, { fit: 'fill' }).png().toBuffer() });
  }
}

// shelf packing
const AW = 1600, GAP = 4;
let x = 0, y = 0, row = 0;
for (const s of sprites.sort((a, b) => b.h - a.h)) {
  if (x + s.w > AW) { x = 0; y += row + GAP; row = 0; }
  Object.assign(s, { left: x, top: y });
  items[s.name].atlas = [x, y, s.w, s.h];
  x += s.w + GAP;
  row = Math.max(row, s.h);
}
await sharp({ create: { width: AW, height: y + row, channels: 4, background: '#0000' } })
  .composite(sprites.map(({ input, left, top }) => ({ input, left, top })))
  .webp({ quality: 86, alphaQuality: 90 })
  .toFile(`${OUT}/items.webp`);
writeFileSync('src/stack/shapes.json', JSON.stringify(items));
console.log(Object.entries(items).map(([k, v]) => `${k}: ${v.w}×${v.h}, ${v.parts.length} parts`).join('\n'));

// single cut-outs
for (const [name, w] of [['heli', 620], ['bed', 900], ['logo', 900], ['sorry', 420], ['joy', 420]]) {
  const { buf } = await trimmed(sharp(`${SRC}/${name}.png`));
  const info = await sharp(buf).resize({ width: w }).webp({ quality: 86, alphaQuality: 90 }).toFile(`${OUT}/${name}.webp`);
  console.log(name, info.width, info.height);
}
for (const n of ['bg0', 'bg1', 'bg2', 'bg3', 'title'])
  await sharp(`${SRC}/${n}.png`).resize({ width: 1080 }).webp({ quality: 74 }).toFile(`${OUT}/${n}.webp`);

// home-screen icon: the brain on theatre-green felt
const brain = sprites.find((s) => s.name === 'brain');
await sharp(`${SRC}/bg0.png`).extract({ left: 400, top: 1000, width: 700, height: 700 }).resize(180, 180)
  .composite([{ input: await sharp(brain.input).resize({ width: 150 }).png().toBuffer() }])
  .png().toFile(`${OUT}/icon.png`);

// audio: loudness, loopable music (tail crossfaded into the head)
const ff = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a]);
for (const [n, gain] of [['land', 0], ['squeak', -8], ['fall', -9], ['level', 0], ['over', -4], ['drop', 0]])
  ff('-i', `${SRC}/${n}.wav`, '-af', `volume=${gain}dB`, '-ac', '1', '-b:a', '96k', `${OUT}/${n}.mp3`);
ff('-i', `${SRC}/music.mp3`, '-filter_complex',
  '[0]asplit[p][q];[p]atrim=2:58,asetpts=PTS-STARTPTS,afade=t=out:st=54:d=2[a];' +
  '[q]atrim=0:2,asetpts=PTS-STARTPTS,afade=t=in:d=2,adelay=54000:all=1[b];[a][b]amix=2:duration=first:normalize=0[o]',
  '-map', '[o]', '-b:a', '96k', `${OUT}/music.mp3`);
