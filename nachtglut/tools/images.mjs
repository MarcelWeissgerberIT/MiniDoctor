// Higgsfield-Bilder (assets-src/img) -> WebP für das Spiel.
import sharp from 'sharp';
import { mkdirSync } from 'node:fs';
const S = 'nachtglut/assets-src/img/', O = 'public/nachtglut/img/';
mkdirSync(O, { recursive: true });
const webp = (img, name, quality = 80) => img.webp({ quality }).toFile(O + name + '.webp');

// Bogen in gleich große Zellen schneiden, Ränder entfernen, als dichten Atlas ablegen.
async function atlas(name, cols, rows, inset, cell) {
  const src = sharp(S + name + '.png');
  const { width, height } = await src.metadata();
  const cw = width / cols, ch = height / rows;
  const parts = [];
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const input = await sharp(S + name + '.png').extract({
      left: Math.round(x * cw + cw * inset), top: Math.round(y * ch + ch * inset),
      width: Math.round(cw * (1 - 2 * inset)), height: Math.round(ch * (1 - 2 * inset)),
    }).resize(cell, cell).png().toBuffer();
    parts.push({ input, left: x * cell, top: y * cell });
  }
  await webp(sharp({ create: { width: cols * cell, height: rows * cell, channels: 3, background: '#000' } }).composite(parts), name, 84);
}
await Promise.all([
  webp(sharp(S + 'floor.png').resize(1024, 1024), 'floor', 78),
  webp(sharp(S + 'wall.png').resize(1024, 1024), 'wall', 78),
  webp(sharp(S + 'top.png').resize(512, 512), 'top', 74),
  webp(sharp(S + 'key_p.png').resize({ width: 1080 }), 'key_p', 78),
  webp(sharp(S + 'key_l.png').resize({ width: 1920 }), 'key_l', 78),
  ...[['end_feuer2', 'end_feuer'], ['end_morgen'], ['end_tiefe']].map(([f, n = f]) => webp(sharp(S + f + '.png').resize(1440, 1440), n, 78)),
  atlas('items', 4, 4, 0.055, 128),
  atlas('skills', 3, 3, 0.09, 160),
  sharp(S + 'skills.png').extract({ left: 1420, top: 60, width: 560, height: 560 }).resize(192, 192).png().toFile(O + 'icon.png').catch(() => {}),
]);
