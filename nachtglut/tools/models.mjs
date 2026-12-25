// Meshy-GLBs (assets-src/glb) -> ein kompaktes GLB je Figur mit allen Clips.
// <name>_<clip>.glb liefert je einen Clip auf demselben Skelett.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, resample, quantize, textureCompress, weld } from '@gltf-transform/functions';
import sharp from 'sharp';
import { existsSync, mkdirSync, statSync, readdirSync } from 'node:fs';

const S = 'nachtglut/assets-src/glb/', O = 'public/nachtglut/models/';
mkdirSync(O, { recursive: true });
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const TEX = { hero: 1024, boss: 1024, final: 1024, husk: 768, spore: 768, runner: 768, brute: 768 };
const only = process.argv.slice(2);

async function finish(doc, name, size) {
  for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) p.setAttribute('TANGENT', null);
  await doc.transform(resample({ tolerance: 5e-4 }), dedup(), weld(), prune(),
    textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [size, size], quality: 82 }),
    quantize({ quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 12 }));
  await io.write(O + name + '.glb', doc);
  console.log(name, Math.round(statSync(O + name + '.glb').size / 1024) + ' KB', doc.getRoot().listAnimations().map((a) => a.getName()).join(' '));
}

async function character(name) {
  const files = readdirSync(S).filter((f) => f.startsWith(name + '_') && f.endsWith('.glb')).sort((a) => (a.includes('_idle') ? -1 : 1));
  const doc = await io.read(S + files[0]);
  const root = doc.getRoot();
  const nodes = new Map(root.listNodes().map((n) => [n.getName(), n]));
  const buffer = root.listBuffers()[0];
  root.listAnimations().forEach((a) => a.dispose());
  for (const f of files) {
    const clip = f.slice(name.length + 1, -4);
    const src = (await io.read(S + f)).getRoot().listAnimations()[0];
    const anim = doc.createAnimation(clip);
    for (const ch of src.listChannels()) {
      const path = ch.getTargetPath(), node = nodes.get(ch.getTargetNode()?.getName());
      if (!node || path === 'scale' || (path === 'translation' && node.getName() !== 'Hips')) continue;
      const s = ch.getSampler();
      const out = s.getOutput().getArray().slice();
      // Bewegung über den Boden steuert das Spiel; im Clip bleibt nur das Auf und Ab.
      if (path === 'translation') { const [x0, , z0] = node.getTranslation(); for (let i = 0; i < out.length; i += 3) { out[i] = x0; out[i + 2] = z0; } }
      const acc = (arr, type) => doc.createAccessor().setArray(arr).setType(type).setBuffer(buffer);
      const sampler = doc.createAnimationSampler().setInterpolation(s.getInterpolation())
        .setInput(acc(s.getInput().getArray().slice(), 'SCALAR')).setOutput(acc(out, s.getOutput().getType()));
      anim.addSampler(sampler).addChannel(doc.createAnimationChannel().setTargetNode(node).setTargetPath(path).setSampler(sampler));
    }
  }
  await finish(doc, name, TEX[name]);
}
const todo = [
  ...Object.keys(TEX).filter((n) => existsSync(S + n + '_idle.glb')).map((n) => [n, () => character(n)]),
  ...['axe', 'shroom', 'brazier', 'chest', 'barrel', 'pillar'].map((n) => [n, async () => finish(await io.read(S + n + '.glb'), n, 512)]),
].filter(([n]) => !only.length || only.includes(n));
await Promise.all(todo.map(([, run]) => run()));
