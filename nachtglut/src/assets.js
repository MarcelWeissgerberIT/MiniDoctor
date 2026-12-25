import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { stylize } from './stylize.js';

export const BASE = new URL('./nachtglut/', document.baseURI.replace(/nachtglut\/(index\.html)?([?#].*)?$/, '')).href;
export const url = (p) => BASE + p;

const LOOK = {
  hero: { glow: [0.72, 0.92], glowI: 1.5, rim: 0xffb070, rimI: 0.3, fill: 0.3 },
  husk: { glow: [0.6, 0.85], glowI: 2.2, rim: 0x59d8c8, rimI: 0.3, fill: 0.32 },
  spore: { glow: [0.7, 0.92], glowI: 2.4, rim: 0xd070e0, rimI: 0.3, fill: 0.4 },
  runner: { glow: [0.9, 1.1], glowI: 0, rim: 0x90d0ff, rimI: 0.3, fill: 0.12 },
  brute: { glow: [0.62, 0.88], glowI: 1.6, rim: 0x59d8a8, rimI: 0.28, fill: 0.32 },
  boss: { glow: [0.62, 0.85], glowI: 2.2, rim: 0x40e8e0, rimI: 0.35, fill: 0.42 },
  final: { glow: [0.72, 0.9], glowI: 2.6, rim: 0xff8a40, rimI: 0.35, fill: 0.5 },
  axe: { glow: [0.75, 0.92], glowI: 3.2, rim: 0xffa050, rimI: 0.35 },
  shroom: { glow: [0.35, 0.62], glowI: 2.0, rim: 0x40ffe0, rimI: 0.25 },
  brazier: { glow: [0.78, 0.93], glowI: 3.0, rim: 0xff9040, rimI: 0.15 },
  chest: { glow: [0.85, 0.96], glowI: 2, rim: 0xffc080, rimI: 0.25 },
  barrel: { glow: [2, 3], glowI: 0, rim: 0x608080, rimI: 0.1 },
  pillar: { glow: [2, 3], glowI: 0, rim: 0x608080, rimI: 0.1 },
};
const CHARACTERS = ['hero', 'husk', 'spore', 'runner', 'brute', 'boss'];
const PROPS = ['axe', 'shroom', 'brazier', 'chest', 'barrel', 'pillar'];
const TEXTURES = ['floor', 'wall', 'top', 'items', 'skills'];

export const models = {};
export const props = {};
export const tex = {};

// Der Endboss kommt erst nach, wenn das Spiel schon läuft: Er würde den Start sonst für alle verlängern.
let late;
export const loadFinal = () => (late ??= (async () => {
  try { models.final ||= await loadCharacter('final'); } catch (e) { late = null; console.warn('Endboss nicht geladen', e.message); }
})());

const loader = new GLTFLoader();
// <img> statt fetch(blob:): läuft auch unter strenger Content-Security-Policy.
loader.register((parser) => { parser.textureLoader = new THREE.TextureLoader(parser.options.manager); return { name: 'img-textures' }; });
async function glb(n) {
  // Manche Hoster liefern .glb nicht aus: VITE_MODELS=json lädt dieselben Dateien als Base64 in JSON.
  const json = import.meta.env.VITE_MODELS === 'json';
  const res = await fetch(url(`models/${n}.${json ? 'json' : 'glb'}`));
  if (!res.ok) throw new Error(`${n}: HTTP ${res.status}`);
  const data = json ? Uint8Array.from(atob((await res.json()).glb), (c) => c.charCodeAt(0)).buffer : await res.arrayBuffer();
  return loader.parseAsync(data, '');
}
async function loadCharacter(n) {
  const g = await glb(n);
  let mesh;
  g.scene.traverse((o) => { if (o.isSkinnedMesh) mesh = o; });
  mesh.material = stylize(mesh.material, LOOK[n]);
  mesh.castShadow = true;
  mesh.frustumCulled = false;
  g.scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(mesh, true);
  return { scene: g.scene, clips: Object.fromEntries(g.animations.map((c) => [c.name, c])), height: box.max.y - box.min.y, minY: box.min.y };
}

export async function loadAll(onProgress) {
  const total = CHARACTERS.length + PROPS.length + TEXTURES.length;
  let done = 0;
  const tick = (v) => { onProgress(++done / total); return v; };
  const tl = new THREE.TextureLoader();
  await Promise.all([
    ...CHARACTERS.map(async (n) => { models[n] = await loadCharacter(n); tick(); }),
    ...PROPS.map(async (n) => {
      const g = await glb(n);
      let mesh;
      g.scene.updateMatrixWorld(true);
      g.scene.traverse((o) => { if (o.isMesh) mesh = o; });
      const geo = dequantize(mesh.geometry).applyMatrix4(mesh.matrixWorld);
      geo.computeBoundingBox();
      const b = geo.boundingBox;
      if (n !== 'axe') geo.translate(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2);
      geo.computeBoundingBox();
      props[n] = { geometry: geo, material: stylize(mesh.material, LOOK[n]), size: geo.boundingBox.getSize(new THREE.Vector3()) };
      tick();
    }),
    ...TEXTURES.map(async (n) => {
      const t = await tl.loadAsync(url(`img/${n}.webp`));
      t.colorSpace = THREE.SRGBColorSpace;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = 4;
      tex[n] = t;
      tick();
    }),
  ]);
}

// Ganzzahlige Attribute zu Float wandeln, damit applyMatrix4 nichts rundet.
function dequantize(geo) {
  const out = new THREE.BufferGeometry();
  for (const [k, a] of Object.entries(geo.attributes)) {
    const arr = new Float32Array(a.count * a.itemSize);
    for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) arr[i * a.itemSize + c] = a.getComponent(i, c);
    out.setAttribute(k, new THREE.BufferAttribute(arr, a.itemSize));
  }
  out.setIndex(geo.index);
  return out;
}

export function instantiate(name) {
  const m = models[name];
  const scene = cloneSkinned(m.scene);
  let mesh;
  scene.traverse((o) => { if (o.isSkinnedMesh) mesh = o; });
  mesh.material = mesh.material.userData.fork();
  return { scene, mesh, clips: m.clips, height: m.height, minY: m.minY };
}
