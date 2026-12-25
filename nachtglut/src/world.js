import * as THREE from 'three';
import { TILE, isFloor, cellToWorld, isFinalDepth } from './dungeon.js';
import { tex, props } from './assets.js';

const HIGH = 3.1, LOW = 0.45;
const h2 = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return (s - Math.floor(s)) * 2 - 1; };

class Builder {
  constructor() { this.p = []; this.uv = []; this.c = []; this.i = []; }
  quad(v, uv, col) {
    const n = this.p.length / 3;
    for (let k = 0; k < 4; k++) { this.p.push(...v[k]); this.uv.push(...uv[k]); this.c.push(col[k], col[k], col[k]); }
    this.i.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
  mesh(mat) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.i);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat);
    m.receiveShadow = true;
    return m;
  }
}

let mats;
function materials() {
  if (mats) return mats;
  const L = (map, color) => new THREE.MeshLambertMaterial({ map, color, vertexColors: true });
  mats = { floor: L(tex.floor, 0xffffff), wall: L(tex.wall, 0xd8dcd8), top: L(tex.top, 0x9aa4a4) };
  return mats;
}

export function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.35, 'rgba(255,255,255,.42)');
  r.addColorStop(0.7, 'rgba(255,255,255,.1)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}
let glow;
export const glowMap = () => (glow ??= glowTexture());

// Jede Sohle hat ihre eigene Farbstimmung.
export const THEMES = [
  { name: 'Die alten Stollen', floor: 0xffffff, wall: 0xd8dcd8, sky: 0x7fb4bc },
  { name: 'Wo die Wurzeln wachsen', floor: 0xdcf0b8, wall: 0xb8d49a, sky: 0x86c486 },
  { name: 'Kupfergrund', floor: 0xffd2ac, wall: 0xeeb487, sky: 0xc89a78 },
  { name: 'Das Pilzgewölbe', floor: 0xd8c8ff, wall: 0xb8a6ee, sky: 0x9c88dc },
  { name: 'Der stille Schacht', floor: 0xb4d4f4, wall: 0x9cbce0, sky: 0x6c9cd4 },
];
const BOSS_THEME = { name: 'Etwas läutet in der Tiefe', floor: 0xc4ece6, wall: 0xa8d0cc, sky: 0x6cc0bc };
const FINAL_THEME = { name: 'Die Gießerei der Nacht', floor: 0xaeb0c4, wall: 0xb8a4a8, sky: 0x8088a8 };
export const themeOf = (depth, boss) => (isFinalDepth(depth) ? FINAL_THEME : boss ? BOSS_THEME : THEMES[(depth * 7) % 5]);

// Dauerhaft geteilte Formen (werden beim Sohlenwechsel nicht freigegeben)
let shared;
function shapes() {
  if (shared) return shared;
  const bell = [[0, 1.78], [0.1, 1.76], [0.13, 1.66], [0.07, 1.58], [0.1, 1.5], [0.3, 1.46], [0.42, 1.34], [0.46, 1.2], [0.53, 1.18], [0.53, 1.1], [0.48, 1.08], [0.52, 0.72], [0.6, 0.48], [0.69, 0.46], [0.7, 0.36], [0.68, 0.34], [0.84, 0.12], [0.88, 0], [0.76, 0.02], [0.5, 0.4], [0.38, 0.9]].map(([x, y]) => new THREE.Vector2(x, y));
  return (shared = {
    bell: new THREE.LatheGeometry(bell, 22),
    ventHole: new THREE.CircleGeometry(0.62, 20).rotateX(-Math.PI / 2),
    ventRim: new THREE.TorusGeometry(0.68, 0.13, 5, 14).rotateX(-Math.PI / 2),
    ventHoleMat: new THREE.MeshBasicMaterial({ color: 0x1a0720 }),
    ventRimMat: new THREE.MeshLambertMaterial({ map: tex.wall, color: 0xb08cc0 }),
  });
}

export function buildWorld(level) {
  const group = new THREE.Group();
  const { w, h } = level;
  const F = (x, y) => isFloor(level, x, y);
  const height = (x, y) => {
    if (F(x, y)) return 0;
    // Wände, die südlich von Boden liegen, würden die Sicht verdecken: niedrig halten
    for (let d = 1; d <= 2; d++) for (let dx = -1; dx <= 1; dx++) if (F(x + dx, y - d)) return LOW;
    return HIGH;
  };
  const near = (x, y) => { for (let dy = -4; dy <= 3; dy++) for (let dx = -4; dx <= 4; dx++) if (F(x + dx, y + dy)) return true; return false; };
  const wob = (x, y, z) => { const k = y < 0.05 ? 0.1 : 0.3; return [x + h2(x, y, z) * k, y < 0.05 ? 0 : y + h2(z, x, y) * 0.22, z + h2(y, z, x) * k]; };

  const floor = new Builder(), wall = new Builder(), top = new Builder();
  const shade = (cx, cy) => { let n = 0; for (const [a, b] of [[0, 0], [-1, 0], [0, -1], [-1, -1]]) if (!F(cx + a, cy + b)) n++; return 1 - n * 0.2; };
  const RX = TILE / 2;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const X = x * TILE, Z = y * TILE;
    if (F(x, y)) {
      const v = [[X, 0, Z], [X, 0, Z + TILE], [X + TILE, 0, Z + TILE], [X + TILE, 0, Z]];
      floor.quad(v, v.map((p) => [p[0] / 6, -p[2] / 6]), [shade(x, y), shade(x, y + 1), shade(x + 1, y + 1), shade(x + 1, y)]);
      continue;
    }
    if (!near(x, y)) continue;
    const H = height(x, y);
    for (let sy = 0; sy < 2; sy++) for (let sx = 0; sx < 2; sx++) {
      const a = X + sx * RX, b = Z + sy * RX;
      const v = [[a, H, b], [a, H, b + RX], [a + RX, H, b + RX], [a + RX, H, b]];
      top.quad(v.map((p) => wob(...p)), v.map((p) => [p[0] / 5, -p[2] / 5]), [0.9, 0.9, 0.9, 0.9]);
    }
    // Seitenflächen zu niedrigeren Nachbarn
    const sides = [[0, 1, (t) => [X + t, Z + TILE]], [0, -1, (t) => [X + TILE - t, Z]], [1, 0, (t) => [X + TILE, Z + TILE - t]], [-1, 0, (t) => [X, Z + t]]];
    for (const [dx, dy, at] of sides) {
      const nx = x + dx, ny = y + dy;
      const base = nx < 0 || ny < 0 || nx >= w || ny >= h ? H : height(nx, ny);
      if (base >= H) continue;
      const rows = H > 1 ? 3 : 1;
      for (let r = 0; r < rows; r++) for (let c = 0; c < 2; c++) {
        const y0 = base + ((H - base) * r) / rows, y1 = base + ((H - base) * (r + 1)) / rows;
        const [ax, az] = at(c * RX), [bx, bz] = at((c + 1) * RX);
        const s = (yy) => Math.min(1, 0.42 + (yy / HIGH) * 1.1) * (yy > HIGH * 0.85 ? 0.75 : 1);
        const u = (px, pz) => (dx ? pz : px) / 4.2;
        wall.quad([wob(ax, y0, az), wob(bx, y0, bz), wob(bx, y1, bz), wob(ax, y1, az)],
          [[u(ax, az), y0 / 4.2], [u(bx, bz), y0 / 4.2], [u(bx, bz), y1 / 4.2], [u(ax, az), y1 / 4.2]], [s(y0), s(y0), s(y1), s(y1)]);
      }
    }
  }
  const M = materials(), T = themeOf(level.depth, level.boss);
  M.floor.color.set(T.floor); M.wall.color.set(T.wall);
  const wm = wall.mesh(M.wall);
  wm.castShadow = true;
  group.add(floor.mesh(M.floor), wm, top.mesh(M.top));

  // Requisiten je Sorte als Instanzen
  const emitters = [];
  const byType = {};
  for (const p of level.props) (byType[p.type] ??= []).push(p);
  const HEIGHT = { shroom: 1.7, brazier: 1.15, chest: 1.0, barrel: 1.15, pillar: 3.4 };
  const mat4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  // Kleine Pilze am Wandfuß als Streuung
  const small = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!F(x, y) || F(x, y - 1) || h2(x, 5, y) < 0.35) continue;
    small.push({ x: X2(x, 0.5 + h2(x, 1, y) * 0.35), y: y * TILE + 0.35, rot: h2(x, 2, y) * 3, s: 0.45 + h2(x, 3, y) * 0.2 });
  }
  if (level.final) small.length = 0;
  if (byType.shroom || small.length) byType.shroom = [...(byType.shroom || []), ...small.map((s) => ({ ...s, type: 'shroom', small: true }))];
  const glows = [];
  const G = shapes();
  for (const p of byType.bell || []) {
    p.node = new THREE.Mesh(G.bell, new THREE.MeshPhongMaterial({ map: tex.wall, color: 0xa87c48, emissive: 0x04201c, specular: 0x5a4020, shininess: 26, side: THREE.DoubleSide }));
    p.node.position.set(p.x, 0.1, p.y); p.node.scale.setScalar(1.15); p.node.rotation.set(0.12, p.rot, 0.1); p.node.castShadow = true; p.node.keep = true;
    group.add(p.node);
    glows.push([p.x, p.y, 4.6, 0x35e0c8, 0.5]);
    emitters.push(p.light = { x: p.x, y: p.y, h: 3.2, color: 0x45f0d8, power: 9, dist: 9 });
  }
  for (const p of byType.shrine || []) {
    p.node = new THREE.Mesh(new THREE.OctahedronGeometry(0.3), new THREE.MeshBasicMaterial({ color: 0xd9a0ff }));
    p.node.position.set(p.x, 2.05, p.y);
    group.add(p.node);
    glows.push([p.x, p.y, 4.2, 0x8a40e0, 0.55]);
    emitters.push(p.light = { x: p.x, y: p.y, h: 2.1, color: 0xb070ff, power: 18, dist: 9 });
  }
  for (const f of level.forges || []) { glows.push([f.x, f.y, 4.4, 0xff5a14, 0.5], [f.x, f.y, 1.6, 0xffa040, 0.6]); emitters.push({ x: f.x, y: f.y, h: 1.4, color: 0xff7a28, power: 17, dist: 9, flicker: true, brazier: f }); }
  if (level.vents?.length) {
    const m = new THREE.Matrix4();
    for (const [geo, mat, y] of [[G.ventHole, G.ventHoleMat, 0.05], [G.ventRim, G.ventRimMat, 0.07]]) {
      const im = new THREE.InstancedMesh(geo, mat, level.vents.length);
      level.vents.forEach((v, i) => im.setMatrixAt(i, m.makeTranslation(v.x, y, v.y)));
      im.computeBoundingSphere(); group.add(im);
    }
    for (const v of level.vents) glows.push([v.x, v.y, 2.2, 0xa040c0, 0.4]);
  }
  delete byType.bell;
  // Runenstein: ein Säulenstumpf mit schwebendem Kristall
  if (byType.shrine) { byType.pillar = [...(byType.pillar || []), ...byType.shrine.map((p) => ({ ...p, s: 0.42 }))]; delete byType.shrine; }
  for (const [type, list] of Object.entries(byType)) {
    const src = props[type];
    const im = new THREE.InstancedMesh(src.geometry, src.material, list.length);
    im.castShadow = type !== 'shroom';
    im.receiveShadow = true;
    list.forEach((p, i) => {
      const s = (HEIGHT[type] / src.size.y) * (p.s || 1) * (type === 'shroom' ? 1 + h2(p.x, 7, p.y) * 0.2 : 1);
      mat4.compose(new THREE.Vector3(p.x, 0, p.y), q.setFromAxisAngle(up, type === 'chest' ? 0 : p.rot), new THREE.Vector3(s, s, s));
      im.setMatrixAt(i, mat4);
      p.inst = { im, i, m: mat4.clone() };
      if (type === 'shroom') { glows.push([p.x, p.y, p.small ? 1.6 : 4.2, 0x1fae9c, p.small ? 0.3 : 0.5]); if (!p.small) emitters.push({ x: p.x, y: p.y, h: 1.5, color: 0x35e0c8, power: 9, dist: 8 }); }
      if (type === 'brazier') { glows.push([p.x, p.y, 6, 0xff7a24, 0.6]); emitters.push({ x: p.x, y: p.y, h: 1.7, color: 0xff8a3a, power: 26, dist: 11, flicker: true, brazier: p }); }
      if (type === 'chest') glows.push([p.x, p.y, 3.2, 0xffa040, 0.35]);
    });
    im.computeBoundingSphere();
    group.add(im);
  }
  group.add(glowDecals(glows));

  // Schacht nach unten
  const ex = cellToWorld(level.exit.x), ey = cellToWorld(level.exit.y);
  const exit = new THREE.Group();
  exit.position.set(ex, 0, ey);
  const pit = new THREE.Mesh(new THREE.CircleGeometry(1.25, 28), new THREE.MeshBasicMaterial({ color: 0x010203 }));
  pit.rotation.x = -Math.PI / 2; pit.position.y = 0.03;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(1.32, 0.17, 6, 18), new THREE.MeshLambertMaterial({ map: tex.wall, color: 0xb0a090 }));
  rim.rotation.x = -Math.PI / 2; rim.position.y = 0.08;
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 5, 24, 1, true), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { c: { value: new THREE.Color(0xff9a4a) }, k: { value: 0 }, t: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'varying vec2 vUv; uniform vec3 c; uniform float k,t; void main(){ float s=.7+.3*sin(vUv.x*44.+t*1.7)*sin(vUv.x*19.-t); gl_FragColor=vec4(c, pow(clamp(1.-vUv.y,0.,1.),2.2)*.42*k*s); }',
  }));
  beam.position.y = 2.5;
  exit.add(pit, rim, beam);
  group.add(exit);
  // Vor dem Boss führt ein kalter Lichtschacht zurück nach oben
  if (level.boss) {
    const up = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.95, 7, 20, 1, true), beam.material.clone());
    up.material.uniforms.c.value.set(0x58c8e8); up.material.uniforms.k.value = 1.1;
    up.position.set(cellToWorld(level.start.x), 3.5, cellToWorld(level.start.y));
    const disc = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 4.4), new THREE.MeshBasicMaterial({ map: glowMap(), color: 0x2a7c96, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    disc.rotation.x = -Math.PI / 2; disc.position.set(up.position.x, 0.065, up.position.z);
    group.add(up, disc);
  }
  const exitEmitter = { x: ex, y: ey, h: 1.6, color: 0xff9a4a, power: 0, dist: 9 };
  emitters.push(exitEmitter);

  return {
    group, emitters, exit: { x: ex, y: ey, open: false, beam: beam.material.uniforms, emitter: exitEmitter },
    removeProp(p) {
      p.gone = true;
      p.inst.im.setMatrixAt(p.inst.i, new THREE.Matrix4().makeScale(0, 0, 0));
      p.inst.im.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      group.removeFromParent();
      group.traverse((o) => { if (o.isInstancedMesh) o.dispose(); else if (o.isMesh) { if (!o.keep) o.geometry.dispose(); if (!Object.values(M).includes(o.material)) o.material.dispose(); } });
    },
  };
}
const X2 = (x, f) => (x + f) * TILE;

// Lichtflecken am Boden: billiger Ersatz für dutzende echte Lichtquellen.
function glowDecals(list) {
  const p = [], uv = [], c = [], idx = [];
  const col = new THREE.Color();
  list.forEach(([x, y, r, color, a], n) => {
    col.set(color).multiplyScalar(a);
    for (const [dx, dy] of [[-1, -1], [-1, 1], [1, 1], [1, -1]]) { p.push(x + dx * r, 0.045 + n * 0.0002, y + dy * r); uv.push((dx + 1) / 2, (dy + 1) / 2); c.push(col.r, col.g, col.b); }
    const b = n * 4; idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  g.setIndex(idx);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: glowMap(), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  m.renderOrder = 1;
  return m;
}
