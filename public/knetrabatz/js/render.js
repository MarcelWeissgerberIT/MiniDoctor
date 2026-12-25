import * as THREE from '../vendor/three.min.js';
import { W, H, T, BASE } from './maps.js';
import { R } from './sim.js';

const TEAM = ['#1f8f88', '#cf4530'], ME = '#efb02e', SZ = 2.35;
// Je Tisch: Bodenton, Licht, Bauklötze, Kisten, Verstecke, Pfützen
const TABLES = [
  { ground: 0, tint: '#ffffff', sky: '#5b3a22', sun: '#ffe2b0', sunI: 2.5, amb: '#c9b8a0', ambI: 1.5, wall: 'tin', walls: ['#b8432f', '#2c7f86', '#e6b13c', '#efe3c8', '#5c7f3f'], crate: ['#caa06a', '#b98a52'], hide: ['#e9c27c', '#d9a552', '#f0d49a'], hideForm: 'curl', puddle: '#4a78a8', sprite: '#ffffff', light: '255,214,140', scat: ['#e8d3a0', '#c98f4c', '#2c7f86', '#b8432f'], vig: '40,18,8' },
  { ground: 1, tint: '#ffffff', sky: '#2c3a22', sun: '#fff0cc', sunI: 2.6, amb: '#b7c0a4', ambI: 1.5, wall: 'pot', walls: ['#c86a42', '#b7583a', '#d17c50', '#a94c33'], crate: ['#8d9c4a', '#a08a4e'], hide: ['#5f9a3c', '#77b14a', '#4a8233'], hideForm: 'blade', puddle: '#4f97b8', sprite: '#ffffff', light: '255,226,150', scat: ['#8d7a66', '#b9a88f', '#6f9a45', '#5b4636'], vig: '20,16,4' },
  { ground: 2, tint: '#ffffff', sky: '#70423a', sun: '#fff3dc', sunI: 2.4, amb: '#cfc4b6', ambI: 1.5, wall: 'cube', walls: ['#f6f1e6', '#f3cdb8', '#fbf8f0', '#c3dfd0', '#f2dc9c'], crate: ['#c98a45', '#b87838'], hide: ['#3f8a46', '#56a454', '#2f7340'], hideForm: 'blade', puddle: '#a81f3c', sprite: '#ffffff', light: '255,240,190', scat: ['#c9853e', '#efe3c8', '#8a2f3a', '#e0b05a'], vig: '60,24,16' },
  { ground: 3, tint: '#ffffff', sky: '#3a2338', sun: '#ffe6cf', sunI: 2.3, amb: '#c8b2c0', ambI: 1.5, wall: 'spool', walls: ['#2c8f8a', '#e0a93a', '#d9573f', '#f0e4d0', '#4d6fb0'], crate: ['#e9dcc2', '#cfa66a'], hide: ['#f1ead9', '#e2d5c0', '#fffaf0'], hideForm: 'fluff', puddle: '#6f9fd0', sprite: '#ffffff', light: '255,214,170', scat: ['#2c8f8a', '#f0e4d0', '#e0a93a', '#d9573f'], vig: '36,10,30' },
  { ground: 4, tint: '#aebbd8', sky: '#1a2036', sun: '#d3dcf6', sunI: 1.9, amb: '#7f8bb0', ambI: 1.5, wall: 'stone', walls: ['#c3bfc4', '#a9adb8', '#d6d0c8', '#94a79c'], crate: ['#f0e2b8', '#e8d49c'], hide: ['#4f7a4a', '#6a9460', '#3f6a48'], hideForm: 'blade', puddle: '#6fa8d8', sprite: '#c9d4f4', light: '255,190,100', scat: ['#8f98ae', '#5f7a66', '#c9c2b4', '#4a5570'], vig: '6,8,28' },
];
const V = (x, y, z) => new THREE.Vector3(x, y, z), C = c => new THREE.Color(c);
const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };

// Knete-Geometrie: Punkte leicht verbeulen
function lumpy(g, amp = .035, f = 5) {
  const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), n = Math.sin(x * f + y * 2.1) * Math.sin(y * f + z * 1.7) * Math.sin(z * f + x * 2.9), l = Math.hypot(x, y, z) || 1; p.setXYZ(i, x + x / l * n * amp, y + y / l * n * amp, z + z / l * n * amp); }
  if (g.index) g.computeVertexNormals(); else { const n = g.attributes.normal, v = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).normalize(); n.setXYZ(i, v.x, v.y, v.z); } }
  return g;
}
function roundBox(w, h, d, r) {
  const g = new THREE.BoxGeometry(w, h, d, 9, 6, 6), p = g.attributes.position, v = V(0, 0, 0), q = V(0, 0, 0);
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); q.set(Math.max(-w / 2 + r, Math.min(w / 2 - r, v.x)), Math.max(-h / 2 + r, Math.min(h / 2 - r, v.y)), Math.max(-d / 2 + r, Math.min(d / 2 - r, v.z))); v.sub(q); if (v.lengthSq() > 0) v.setLength(r); v.add(q); p.setXYZ(i, v.x, v.y, v.z); }
  return g;
}
const lathe = (pts, n = 18) => new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), n);
// Unten dunkler, oben heller: gibt jeder Knetform Bodenhaftung
function shade(g, lo = .5, band) {
  const p = g.attributes.position, c = new Float32Array(p.count * 3); g.computeBoundingBox(); const h = g.boundingBox.max.y || 1;
  for (let i = 0; i < p.count; i++) { const q = Math.max(0, Math.min(1, p.getY(i) / h)); let k = lo + (1.06 - lo) * Math.min(1, q * 1.7); if (band && Math.abs(p.getX(i)) < .13) k *= 1.45; c[i * 3] = c[i * 3 + 1] = c[i * 3 + 2] = k; }
  return g.setAttribute('color', new (p.constructor)(c, 3)), g;
}
const lit = m => { m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb*=mix(.66,1.05,smoothstep(0.,.36,vMapUv.y));'); }; return m; };
const FORMS = {
  tin: () => lathe([[0, 0], [.47, 0], [.49, .06], [.45, .1], [.45, .86], [.49, .9], [.49, .98], [.42, 1], [.4, .93], [0, .93]]),
  pot: () => lathe([[0, 0], [.34, 0], [.37, .04], [.45, .68], [.5, .7], [.5, .94], [.46, .98], [.4, .95], [.38, .82], [0, .82]]),
  cube: () => roundBox(.98, .98, .98, .12).translate(0, .49, 0),
  spool: () => lathe([[0, 0], [.48, 0], [.5, .06], [.48, .15], [.36, .18], [.42, .3], [.43, .5], [.42, .7], [.36, .82], [.48, .85], [.5, .94], [.46, 1], [.12, 1], [.1, .9], [0, .9]]),
  stone: () => roundBox(.99, .92, .99, .17).translate(0, .46, 0),
  crate: () => roundBox(.9, .74, .9, .16).translate(0, .37, 0),
  blade: () => { const g = new THREE.ConeGeometry(.1, .95, 5, 4), p = g.attributes.position; g.translate(0, .47, 0); for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setX(i, p.getX(i) + y * y * .32); } return g; },
  curl: () => { const g = new THREE.TorusGeometry(.24, .085, 6, 14, 4.9); g.translate(0, .3, 0); return g; },
  fluff: () => lumpy(new THREE.IcosahedronGeometry(.34, 2), .09, 12).translate(0, .3, 0),
};

function wobble(g, a) { const p = g.attributes.position; for (let i = 1; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), w = Math.atan2(y, x), k = 1 + a * (Math.sin(w * 5 + 1) * .6 + Math.sin(w * 8) * .5 + Math.sin(w * 13 + 2) * .3); p.setXY(i, x * k, y * k); } return g; }
// Flacher, glänzender Klecks
function dome(a = .07) { const g = new THREE.SphereGeometry(1, 40, 8, 0, Math.PI * 2, 0, Math.PI / 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), w = Math.atan2(z, x), k = 1 + a * (Math.sin(w * 5) + Math.sin(w * 3 + 1) * .7); p.setXYZ(i, x * k, Math.sqrt(p.getY(i)) * .11, z * k); } g.computeVertexNormals(); return g; }
function glowTex() { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, '#fff'); g.addColorStop(.35, '#ffffff99'); g.addColorStop(1, '#fff0'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); const t = new THREE.Texture(c); t.needsUpdate = true; return t; }

export class Renderer {
  constructor(canvas, overlay) {
    this.r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.r.shadowMap.enabled = true; this.r.shadowMap.type = THREE.PCFShadowMap; this.r.toneMapping = THREE.NoToneMapping;
    this.cam = new THREE.PerspectiveCamera(33, 1, 1, 120); this.o = overlay; this.c = overlay.getContext('2d');
    this.tl = new THREE.TextureLoader(); this.tex = {}; this.cx = 20; this.cy = 12; this.shake = 0; this.mats = {}; this.q = 1;
    this.tilt = 53 * Math.PI / 180; this.stretch = 1 / Math.cos(this.tilt) * .97;
    this.resize();
  }
  texture(u, wrap) { return this.tex[u] ||= new Promise(res => this.tl.load(u, t => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; if (wrap) t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping; res(t); }, undefined, () => res(new THREE.Texture()))); }
  resize() {
    const w = innerWidth, h = innerHeight, d = Math.min(devicePixelRatio || 1, 2) * this.q; this.w = w; this.h = h;
    this.r.setPixelRatio(d); this.r.setSize(w, h, false); this.cam.aspect = w / h; const a = w / h;
    this.dist = a > 1.2 ? 21.5 : a > .8 ? 24 : 28; this.cam.updateProjectionMatrix();
    const od = Math.min(devicePixelRatio || 1, 2); this.o.width = w * od; this.o.height = h * od; this.c.setTransform(od, 0, 0, od, 0, 0);
  }
  clay(col, o = {}) { const k = col + JSON.stringify(o); return this.mats[k] ||= new THREE.MeshStandardMaterial({ color: col, roughness: .78, metalness: 0, ...o }); }
  async load(g) {
    const t = TABLES[g.mapDef.table]; this.t = t; this.g = g; this.mats = {};
    this.scene?.traverse(o => { if (o.isMesh && !o.userData.keep) o.geometry.dispose(); });
    const s = this.scene = new THREE.Scene(); s.background = C(t.sky); s.fog = new THREE.Fog(t.sky, this.dist + 12, this.dist + 34);
    const names = [...new Set(g.heroes.map(h => h.def.id))];
    const [gt, clayT, ...ht] = await Promise.all([this.texture(`assets/t/${t.ground}.webp`, true), this.texture('assets/t/5.webp', true), ...names.flatMap(n => [this.texture(`assets/h/${n}_f.webp`), this.texture(`assets/h/${n}_b.webp`)])]);
    const [duck, basket, flag, tuft, pa, pb, kissen] = await Promise.all(['duck', 'basket', 'flag', 'p/h' + t.ground, 'p/a' + t.ground, 'p/b' + t.ground, 'p/kissen'].map(n => this.texture(`assets/${n}.webp`)));
    this.clayT = clayT; this.prop = { duck, basket, flag, tuft, pa, pb, kissen }; this.o.style.background = `radial-gradient(ellipse 75% 75% at 50% 48%, transparent 55%, rgba(${t.vig},.55) 125%)`;
    s.add(new THREE.HemisphereLight(t.amb, t.sky, t.ambI));
    const sun = this.sun = new THREE.DirectionalLight(t.sun, t.sunI); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); const sc = sun.shadow.camera; sc.left = -21; sc.right = 21; sc.top = 17; sc.bottom = -17; sc.near = 1; sc.far = 60; sun.shadow.bias = -.0006; sun.shadow.normalBias = .03; s.add(sun, sun.target);
    // Boden
    const gm = new THREE.MeshStandardMaterial({ map: gt.clone(), color: t.tint, roughness: .9 }); gm.map.repeat.set(9, 7); gm.map.needsUpdate = true;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(90, 70).rotateX(-Math.PI / 2), gm); floor.position.set(20, 0, 12); floor.receiveShadow = true; s.add(floor); this.paintGround(g, t);
    this.buildTiles(g, t, clayT);
    // Helden
    this.hv = g.heroes.map(h => this.heroView(h, ht[names.indexOf(h.def.id) * 2], ht[names.indexOf(h.def.id) * 2 + 1]));
    this.shotV = new Map(); this.lobV = new Map(); this.clumpV = new Map(); this.bugV = new Map(); this.turV = new Map(); this.fx = []; this.nums = [];
    this.geo = { ball: lumpy(new THREE.IcosahedronGeometry(1, 2), .12, 4), needle: new THREE.ConeGeometry(.45, 4.6, 6).rotateZ(-Math.PI / 2), disc: lathe([[0, -.28], [.9, -.28], [1.05, 0], [.9, .28], [.3, .2], [0, .2]], 16), box: roundBox(1.5, 1.5, 1.5, .25), bolt: new THREE.CylinderGeometry(.7, .7, 1.3, 6), drop: new THREE.SphereGeometry(1, 10, 8), circle: new THREE.CircleGeometry(1, 36).rotateX(-Math.PI / 2), splat: wobble(new THREE.CircleGeometry(1, 60), .15).rotateX(-Math.PI / 2), dome: dome(), ringG: new THREE.RingGeometry(.9, 1, 48).rotateX(-Math.PI / 2) };
    // Krümel-Partikel
    this.bits = []; this.bitMesh = new THREE.InstancedMesh(lumpy(new THREE.IcosahedronGeometry(.1, 1), .03, 20), new THREE.MeshStandardMaterial({ roughness: .8 }), 420); this.bitMesh.castShadow = true; this.bitMesh.frustumCulled = false; this.bitMesh.count = 0; this.bitMesh.setColorAt(0, C('#fff')); s.add(this.bitMesh);
    this.poolV = new Map(); this.buildMode(g, t);
    this.cx = g.heroes[this.meI ?? 0].x; this.cy = g.heroes[this.meI ?? 0].y;
  }
  inst(geo, mat, list, shadow = true) {
    const m = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length)), o = new THREE.Object3D(); m.count = list.length;
    list.forEach((e, i) => { o.position.set(e.x, e.y || 0, e.z); o.rotation.set(e.rx || 0, e.ry || 0, e.rz || 0); o.scale.set(e.sx || e.s || 1, e.sy || e.s || 1, e.sz || e.s || 1); o.updateMatrix(); m.setMatrixAt(i, o.matrix); m.setColorAt(i, C(e.c)); });
    m.castShadow = shadow; m.receiveShadow = true; m.frustumCulled = false; this.scene.add(m); return m;
  }
  // Eckenschatten, Fensterlicht, Unterwuchs: weich in eine Bodenfolie gemalt
  paintGround(g, t) {
    const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }, M = 4, w = W + M * 2, h = H + M * 2, k = 6;
    const [out, o] = mk(w * 20, h * 20); o.imageSmoothingQuality = 'high';
    const soft = (draw, small, alpha) => { const [a, x] = mk(w * k, h * k); x.scale(k, k); x.translate(M, M); draw(x); const [b, y] = mk(w * small, h * small); y.imageSmoothingQuality = 'high'; y.drawImage(a, 0, 0, b.width, b.height); o.globalAlpha = alpha; for (const d of [-7, 0, 7]) o.drawImage(b, d, d * .6, out.width, out.height); o.globalAlpha = 1; };
    const each = f => { for (let y = -1; y <= H; y++) for (let x = -1; x <= W; x++) f(x < 0 || y < 0 || x >= W || y >= H ? T.WALL : g.at(x + .5, y + .5), x, y); };
    // schräges Licht durchs Sprossenfenster
    soft(x => { x.fillStyle = `rgb(${t.light})`; x.transform(1, .16, -.55, 1, 6, -2); for (const [a, b] of [[6, 1], [27, 5]]) for (let i = 0; i < 2; i++) for (let j = 0; j < 3; j++) x.fillRect(a + i * 5.4, b + j * 6, 4.6, 5.2); }, 2, t.ground === 4 ? .07 : .1);
    soft(x => { x.fillStyle = `rgb(${C(t.hide[2] || t.hide[0]).multiplyScalar(255 * .45).toArray().map(Math.round)})`; each((v, a, b) => v === T.HIDE && x.fillRect(a - .1, b - .1, 1.2, 1.2)); }, 2, .22);
    soft(x => { x.fillStyle = `rgb(${t.vig})`; each((v, a, b) => (v === T.WALL || v === T.CRATE) && x.fillRect(a - .22, b - .18, 1.44, 1.5)); }, 2, .24);
    const tx = new THREE.Texture(out); tx.colorSpace = THREE.SRGBColorSpace; tx.needsUpdate = true;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: tx, transparent: true, depthWrite: false })); m.position.set(W / 2, .006, H / 2); m.renderOrder = -2; this.scene.add(m);
    // Krümel, die nur Zierde sind
    const sc = []; for (let i = 0; i < 260; i++) { const a = hash(i, 11) * W, b = hash(i, 12) * H, s = .035 + hash(i, 13) ** 4 * .1; if (g.at(a, b) === T.FREE) sc.push({ x: a, z: b, y: s * .5, sx: s * 1.3, sy: s * .8, sz: s, ry: i, c: t.scat[i % 4] }); }
    this.inst(lumpy(new THREE.IcosahedronGeometry(1, 1), .2, 4), new THREE.MeshStandardMaterial({ roughness: .8 }), sc);
  }
  buildTiles(g, t, clayT) {
    const walls = [], hide = [], pud = [], tramp = [], crates = []; this.crateI = {};
    const wm = (o = {}) => { const m = new THREE.MeshStandardMaterial({ roughness: .74, map: clayT, ...o }); m.color.setScalar(1.35); return m; };
    const wall = (x, y) => { const r = hash(x, y), r2 = hash(y, x + 3); walls.push({ x: x + .5, z: y + .5, ry: ['tin', 'pot', 'spool'].includes(t.wall) ? r * 6 : (r - .5) * .16 + Math.round(r2 * 3) * Math.PI / 2, sy: 1.02 + r2 * .34, sx: 1, sz: 1, c: C(t.walls[(r * t.walls.length) | 0]).multiplyScalar(.93 + r2 * .12) }); };
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const v = g.at(x + .5, y + .5), r = hash(x, y);
      if (v === T.WALL) wall(x, y);
      if (v === T.CRATE) { this.crateI[y * W + x] = crates.length; crates.push({ x: x + .5, z: y + .5, ry: (r - .5) * .4, s: 1, c: t.crate[(r * 2) | 0] }); }
      if (v === T.PUDDLE) pud.push({ x: x + .5, y: .02, z: y + .5, s: .74 + r * .16, sy: 1, c: t.puddle });
      if (v === T.TRAMP) tramp.push({ x: x + .5, z: y + .5, s: 1, c: '#e0502f' });
      if (v === T.HIDE) for (let i = 0; i < 3; i++) { const a = hash(x + i * 9, y), b = hash(x + 5, y + i * 7), z = 1.45 + b * .5; hide.push({ x: x + .5 + (a - .5) * .5, z: y + .3 + i * .3 + (b - .5) * .16, sx: z * (a > .5 ? 1 : -1), sy: z * this.stretch * (.95 + a * .3), sz: 1, c: C('#fff').multiplyScalar(.86 + hash(y + i, x) * .2) }); }
    }
    for (let x = -1; x <= W; x++) { wall(x, -1); wall(x, H); } for (let y = 0; y < H; y++) { wall(-1, y); wall(W, y); }
    this.inst(shade(t.wall === 'cube' || t.wall === 'stone' ? lumpy(FORMS[t.wall](), .03) : FORMS[t.wall]()), wm({ vertexColors: true }), walls);
    this.crateM = this.inst(shade(lumpy(FORMS.crate(), .05), .55, true), wm({ vertexColors: true, ...(t.ground === 4 ? { emissive: '#e8a040', emissiveIntensity: .3 } : {}) }), crates);
    // Verstecke: Büschel-Aufsteller, die sich zur Bildmitte neigen und leicht wiegen
    const hm = new THREE.MeshBasicMaterial({ map: this.prop.tuft, alphaTest: .4, alphaToCoverage: true, side: THREE.DoubleSide, color: t.ground === 4 ? '#dfe6ff' : '#fff' }); this.wind = { value: 0 }; this.uCx = { value: 20 };
    const kx = (Math.sin(this.tilt) / this.dist * .92 * this.stretch).toFixed(5);
    hm.onBeforeCompile = s => { s.uniforms.uT = this.wind; s.uniforms.uCx = this.uCx; s.vertexShader = 'uniform float uT,uCx;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\nfloat sg=sign(instanceMatrix[0].x),ph=instanceMatrix[3].x*1.3+instanceMatrix[3].z; transformed.x+=sg*(sin(uT*1.7+ph)*.07-(instanceMatrix[3].x-uCx)*${kx})*position.y;`); s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb*=mix(.62,1.08,smoothstep(0.,.34,vMapUv.y));'); };
    const tg = new THREE.PlaneGeometry(1, .56, 1, 4).translate(0, .27, 0), uv = tg.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * .56); this.inst(tg, hm, hide).receiveShadow = false;
    this.inst(new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ roughness: .5 }), pud.map(p => ({ ...p, y: .012, s: p.s + .1, c: C(t.puddle).multiplyScalar(.5) })), false);
    this.inst(dome(.04), new THREE.MeshStandardMaterial({ roughness: .12, metalness: .1 }), pud, false);
    const holes = tramp.flatMap(b => [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, c]) => ({ x: b.x + a * .13, z: b.z + c * .13, y: .2, s: 1, c: '#5a1c12' })));
    this.inst(lathe([[0, 0], [.44, 0], [.5, .08], [.48, .2], [.4, .2], [.36, .13], [0, .13]], 24), wm(), tramp); this.inst(new THREE.CylinderGeometry(.06, .06, .02, 10).translate(0, -.055, 0), new THREE.MeshStandardMaterial(), holes, false);
    // Tischrand: verstreute Knetkugeln
    const deco = []; for (let i = 0; i < 90; i++) { const a = hash(i, 1), b = hash(i, 2), s = .3 + hash(i, 3) * 1.1, x = -12 + a * 64, z = -9 + b * 42; if (x > -2.5 - s && x < W + 2.5 + s && z > -4.5 - s && z < H + 2.5 + s) continue; deco.push({ x, z, y: s * .8, s, ry: a * 6, c: t.walls[(b * 37 | 0) % t.walls.length] }); }
    this.inst(shade(lumpy(new THREE.IcosahedronGeometry(1, 3), .16, 3.2), .8), wm({ vertexColors: true }), deco);
    // Große Requisiten am Tischrand
    this.props = []; const put = (x, z, h, i) => { const p = this.sprite(i % 2 ? this.prop.pb : this.prop.pa, h); p.position.set(x, 0, z); if (hash(i, 7) > .5) p.s.scale.x *= -1; this.scene.add(p); this.props.push(p); };
    for (let i = 0; i < 7; i++) put(1.5 + i * 6.2 + hash(i, 21) * 1.6, -1.9 - hash(i, 22) * .5, 3.6 + hash(i, 23) * 1.2, i); for (let i = 0; i < 4; i++) { put(-3.6 - hash(i, 24), 4 + i * 6, 4.2, i); put(W + 3.6 + hash(i, 25), 3 + i * 6, 4.2, i + 1); }
  }
  sprite(tex, h, o = {}) {
    // Aufrechte Figur, in der Höhe gestreckt, damit sie trotz Schrägblick unverzerrt wirkt und die Tiefe stimmt
    const m = lit(new THREE.MeshBasicMaterial({ map: tex, alphaTest: .4, alphaToCoverage: true, color: this.t.sprite, side: THREE.DoubleSide, ...o }));
    const g = new THREE.PlaneGeometry(1, 1).translate(0, .5, 0), s = new THREE.Mesh(g, m), out = new THREE.Group(); s.scale.set(h, h, 1); s.castShadow = true; out.scale.y = this.stretch; out.add(s); out.s = s; return out;
  }
  // Gegen das Kippen am Bildrand: Figur zur Bildmitte neigen
  lean(o, x) { o.rotation.z = Math.atan((x - this.cx) * Math.sin(this.tilt) / this.dist) * .92; }
  heroView(h, f, b) {
    const root = new THREE.Group(), out = this.sprite(f, SZ), sp = out.s, me = h.i === this.meI, col = me ? ME : this.g.mode.team ? TEAM[h.team === this.myTeam ? 0 : 1] : TEAM[1];
    const ring = new THREE.Mesh(new THREE.TorusGeometry(.62, .065, 8, 28).rotateX(Math.PI / 2).scale(1, .5, 1), this.clay(col, { emissive: col, emissiveIntensity: .35 })); ring.position.y = .04; ring.receiveShadow = true;
    const nose = new THREE.Mesh(new THREE.ConeGeometry(.15, .3, 3).rotateX(Math.PI / 2).scale(1, .35, 1), ring.material); out.position.z = .3; const cs = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 1.5).rotateX(-Math.PI / 2), this.shM ||= new THREE.MeshBasicMaterial({ map: this.glow ||= glowTex(), color: '#1a0c08', transparent: true, opacity: .55, depthWrite: false })); cs.position.set(0, .02, .1); root.add(cs, ring, out, nose);
    const sh = new THREE.Mesh(new THREE.SphereGeometry(1.02, 20, 14), new THREE.MeshStandardMaterial({ color: '#cfe6ee', transparent: true, opacity: .32, roughness: .1, depthWrite: false })); sh.position.y = .8; sh.visible = false; root.add(sh);
    this.scene.add(root); return { root, out, sp, f, b, ring, nose, sh, ph: hash(h.i, 5) * 6, flash: 0, sq: 0, col, flip: 1, dead: 0, hpv: h.hp, seen: true };
  }
  buildMode(g) {
    const m = g.mode.id, s = this.scene, disc = (x, y, r, col, op = .5) => { const d = new THREE.Mesh(this.geo.circle, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: op, depthWrite: false })); d.position.set(x, .03, y); d.scale.setScalar(r); s.add(d); return d; };
    const tc = t => TEAM[t === this.myTeam ? 0 : 1]; this.md = {};
    if (['faehnchen', 'gluehwurm', 'ente'].includes(m)) BASE.forEach(([x, y], t) => { disc(x, y, 1.9, tc(t), .55); const r = new THREE.Mesh(this.geo.ringG, new THREE.MeshBasicMaterial({ color: '#fff6df' })); r.position.set(x, .04, y); r.scale.setScalar(1.9); s.add(r); });
    if (m === 'faehnchen') this.md.flags = g.flags.map(f => { const p = this.sprite(this.prop.flag, 1.9, { color: C(tc(f.team)).lerp(C('#fff'), .2).multiplyScalar(1.9) }); s.add(p); return p; });
    if (m === 'gluehwurm') BASE.forEach(([x, y]) => { const p = this.sprite(this.prop.basket, 1.9); p.position.set(x, 0, y); s.add(p); });
    if (m === 'ente') { this.md.duck = this.sprite(this.prop.duck, 2.9); s.add(this.md.duck); this.md.disc = disc(20, 12, 2.6, '#fff', .28); const pts = g.duck.pts.filter((_, i) => i % 1 === 0).map(p => ({ x: p[0], z: p[1], y: .02, s: 1, c: '#fff1c9' })); this.inst(new THREE.CylinderGeometry(.12, .12, .05, 8), new THREE.MeshBasicMaterial({ transparent: true, opacity: .75 }), pts, false); }
    if (m === 'kissen') { this.md.disc = disc(20, 12, 2, '#fff', .3); const e = new THREE.Mesh(this.geo.ringG, new THREE.MeshBasicMaterial({ color: '#fff6df' })); this.md.disc.add(e); this.md.edge = e;
      const q = new THREE.PlaneGeometry(4, 4, 24, 24).rotateX(-Math.PI / 2), p = q.attributes.position; for (let i = 0; i < p.count; i++) { const x = Math.abs(p.getX(i)) / 1.6, z = Math.abs(p.getZ(i)) / 1.6; p.setY(i, .06 + .55 * Math.max(0, 1 - x ** 4) * Math.max(0, 1 - z ** 4) - .3 * Math.exp(-(x * x + z * z) * 14)); } q.computeVertexNormals();
      const k = new THREE.Mesh(q, new THREE.MeshStandardMaterial({ map: this.prop.kissen, alphaTest: .4, alphaToCoverage: true, roughness: .85, emissive: '#ffffff', emissiveMap: this.prop.kissen, emissiveIntensity: .32 })); k.rotation.y = .2; k.receiveShadow = true; s.add(k); this.md.cushion = k; }
    if (m === 'klumpen') { // glühende Herdplatte außerhalb der Zone
      this.md.u = { r: { value: 18 }, t: { value: 0 } };
      const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: this.md.u, vertexShader: 'varying vec2 p;void main(){vec4 w=modelMatrix*vec4(position,1.);p=w.xz;gl_Position=projectionMatrix*viewMatrix*w;}', fragmentShader: 'uniform float r,t;varying vec2 p;void main(){float d=length(vec2((p.x-20.)/1.45,p.y-12.));float e=d-r;if(e<0.)discard;float c=.5+.5*sin(d*7.);vec3 k=mix(vec3(.72,.12,.05),vec3(1.,.45,.12),c*(.7+.3*sin(t*3.)));float a=mix(.5,.62,c);if(e<.14){k=vec3(1.,.85,.5);a=.95;}gl_FragColor=vec4(k,a);\n#include <colorspace_fragment>\n}' });
      const p = new THREE.Mesh(new THREE.PlaneGeometry(W, H).rotateX(-Math.PI / 2), mat); p.position.set(20, .05, 12); s.add(p);
    }
  }
  puff(x, y, col, n = 8, v = 4, up = 4, size = 1) { for (let i = 0; i < n && this.bits.length < 420; i++) { const a = Math.random() * 6.28, s = v * (.3 + Math.random() * .8); this.bits.push({ x, y: .7, z: y, vx: Math.cos(a) * s, vy: up * (.4 + Math.random()), vz: Math.sin(a) * s, t: 0, T: .7 + Math.random() * .6, s: size * (.6 + Math.random() * .9), c: C(col) }); } }
  flat(x, y, r, col, T0 = .35, o = {}) {
    const g = o.arc ? new THREE.CircleGeometry(1, 26, -o.arc / 2, o.arc).rotateX(-Math.PI / 2) : o.ring ? this.geo.ringG : o.hold ? this.geo.splat : this.geo.circle;
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: o.op ?? .75, depthWrite: false, side: 2 })); m.position.set(x, .09, y); if (o.ang !== undefined) m.rotation.y = -o.ang; this.scene.add(m); this.fx.push({ m, t: 0, T: T0, r, op: o.op ?? .75, inward: o.inward, own: !!o.arc, hold: o.hold });
  }
  num(h, n, col) { const l = this.nums.find(q => q.h === h && q.col === col && q.t < .25); if (l) { l.n += n; l.t = 0; return; } this.nums.push({ h, x: h.x, y: h.y, n, col, t: 0, dx: (Math.random() - .5) * 26 }); }
  events(list, me) {
    const vis = h => !h.def || h.turret || this.g.sees(me, h);
    for (const e of list) switch (e.k) {
      case 'hit': { const v = e.h.turret ? null : this.hv[e.h.i]; if (v) { v.flash = .1; v.sq = -.22; } if (!vis(e.h)) break; this.puff(e.x, e.y, e.col, Math.min(9, 3 + e.n / 5), 3.2, 3.6); if (e.src === me || e.h === me) this.num(e.h, e.n, e.h === me ? '#ff7a5c' : '#fff3d6'); if (e.h === me && e.n > 5) this.shake = Math.min(.5, .1 + e.n / 90); break; }
      case 'heal': if (vis(e.h) && (e.h === me || e.h.team === me.team)) this.num(e.h, e.n, '#9be07a'); break;
      case 'ko': this.puff(e.h.x, e.h.y, e.h.def.col, 34, 5.5, 6.5, 1.7); this.flat(e.h.x, e.h.y, 1.3, e.h.def.col, 2.6, { op: .85, hold: true }); if (e.h === me || e.by === me) this.shake = .45; break;
      case 'splat': this.puff(e.x, e.y, e.col || '#fff', e.soft ? 2 : 5, 2, 2, .8); break;
      case 'smash': { const i = this.crateI[e.y * W + e.x], o = new THREE.Matrix4().makeScale(0, 0, 0); this.crateM.setMatrixAt(i, o); this.crateM.instanceMatrix.needsUpdate = true; this.puff(e.x + .5, e.y + .5, this.t.crate[0], 16, 3.6, 4.5, 1.6); break; }
      case 'crate': this.puff(e.x + .5, e.y + .5, this.t.crate[0], 4, 2, 3); break;
      case 'boom': this.flat(e.x, e.y, e.r, e.col || '#fff', .4); this.puff(e.x, e.y, e.col || '#fff', 10 + e.r * 4, 2 + e.r * 1.6, 4.5, 1.2); if (Math.hypot(e.x - me.x, e.y - me.y) < 5) this.shake = Math.max(this.shake, .1 * e.r); break;
      case 'ring': this.flat(e.x, e.y, e.a.radius, e.a.col || e.h.def.col, .45, { inward: e.a.inward }); this.flat(e.x, e.y, e.a.radius, '#fff6df', .45, { ring: true, inward: e.a.inward }); break;
      case 'healwave': this.flat(e.h.x, e.h.y, e.r, e.col || '#9be07a', .6, { op: .5 }); break;
      case 'cone': if (!vis(e.h)) break; this.flat(e.x, e.y, e.a.range, e.a.col || e.h.def.col, .22, { arc: e.a.arc * Math.PI / 180, ang: e.ang, op: .7 }); if (e.a.kind !== 'swing') for (let i = 0; i < 7; i++) { const a = e.ang + (Math.random() - .5) * e.a.arc * Math.PI / 180, s = e.a.range * 2.6; this.bits.push({ x: e.x, y: .8, z: e.y, vx: Math.cos(a) * s, vy: 1, vz: Math.sin(a) * s, t: 0, T: .35, s: 1.7, c: C(e.a.col), g: 0 }); } break;
      case 'poof': this.puff(e.x, e.y, e.col, e.big ? 18 : 12, 3, 3.5, 1.4); break;
      case 'attack': case 'special': { const v = this.hv[e.h.i]; v.sq = e.k === 'special' ? .4 : .2; if (e.k === 'special' && vis(e.h)) this.flat(e.h.x, e.h.y, 1.5, '#ffd763', .4, { ring: true }); break; }
      case 'land': case 'spawn': this.hv[e.h.i].sq = -.4; this.puff(e.h.x, e.h.y, e.h.def.col, 6, 2.4, 2); break;
      case 'tramp': this.hv[e.h.i].sq = .5; break;
      case 'pick': if (vis(e.h)) this.puff(e.x, e.y, e.col, 3, 1.4, 3, .8); break;
      case 'deliver': case 'capture': this.puff(e.h.x, e.h.y, '#ffe08a', 30, 4, 7, 1.3); break;
    }
  }
  project(x, y, z = 0) { const v = this._v ||= V(0, 0, 0); v.set(x, z, y).project(this.cam); return [(v.x * .5 + .5) * this.w, (-v.y * .5 + .5) * this.h]; }
  ground(sx, sy) { const r = this._r ||= new THREE.Raycaster(); r.setFromCamera({ x: sx / this.w * 2 - 1, y: 1 - sy / this.h * 2 }, this.cam); const o = r.ray.origin, d = r.ray.direction, k = (.7 - o.y) / d.y; return [o.x + d.x * k, o.z + d.z * k]; }
  sync(map, list, make, upd) { for (const e of list) { let v = map.get(e); if (!v) { v = make(e); map.set(e, v); } if (v) { v.live = this.fr; upd(v, e); } } for (const [k, v] of map) if (v.live !== this.fr) { this.scene.remove(v.o || v); map.delete(k); } }
  draw(g, me, dt, aim) {
    this.fr = (this.fr || 0) + 1; const time = this.time = (this.time || 0) + dt, st = Math.floor(time * 12) / 12; // Figuren bewegen sich in 12 Bildern pro Sekunde
    this.wind.value = st; this.uCx.value = this.cx; for (const p of this.props) this.lean(p, p.position.x); const cam = this.cam, k = 1 - Math.exp(-dt * 7), halfW = this.dist * Math.tan(cam.fov * Math.PI / 360) * cam.aspect;
    const tx = halfW > 19 ? 20 : Math.max(halfW - 3, Math.min(W - halfW + 3, me.x + (aim?.lx || 0))), ty = Math.max(4.9, Math.min(H - 4.5, me.y + (aim?.ly || 0) + .4)); this.cx += (tx - this.cx) * k; this.cy += (ty - this.cy) * k;
    this.shake *= Math.exp(-dt * 9); const sx = Math.sin(time * 61) * this.shake * .5, sy = Math.cos(time * 53) * this.shake * .5;
    cam.position.set(this.cx + sx, Math.sin(this.tilt) * this.dist, this.cy + Math.cos(this.tilt) * this.dist + sy); cam.lookAt(this.cx + sx, 0, this.cy + sy);
    this.sun.position.set(this.cx - 11, 22, this.cy + 9); this.sun.target.position.set(this.cx, 0, this.cy);
    for (const h of g.heroes) {
      const v = this.hv[h.i], see = h === me || g.sees(me, h); v.seen = see && h.alive; v.root.visible = v.seen; if (!v.seen) continue;
      v.root.position.set(h.x, h.z, h.y); this.lean(v.out, h.x); const sp = Math.hypot(h.vx, h.vy), mv = sp > .6 && !h.air, back = h.fy < -.45, dir = h.fx > .12 ? -1 : h.fx < -.12 ? 1 : v.flip; v.flip = dir; const tex = back ? v.b : v.f; if (v.sp.material.map !== tex) v.sp.material.map = tex;
      const bob = mv ? Math.abs(Math.sin(st * 11 + v.ph)) : 0, br = Math.sin(st * 3 + v.ph) * .018; v.sq += (0 - v.sq) * Math.min(1, dt * 10); const q = v.sq + br + (mv ? (bob - .5) * .1 : 0), z = SZ * h.size * (h.def.cls === 'Dickhaut' ? 1.14 : h.def.cls === 'Flitzer' ? .95 : 1);
      if (h.roll > 0) { v.sp.scale.set(z * dir * .8, z * .66, 1); v.sp.rotation.z = -dir * (1 - h.roll / .3) * -6.28; v.sp.position.y = .5; } else { v.sp.rotation.z = (mv ? Math.sin(st * 11 + v.ph) * .09 : 0) + (h.stun > 0 ? Math.sin(st * 22) * .12 : 0); v.sp.scale.set(z * dir * (1 - q * .7), z * (1 + q), 1); v.sp.position.y = bob * .16; }
      const m = v.sp.material; v.flash = Math.max(0, v.flash - dt); m.color.set(v.flash > 0 ? '#ff9c8a' : h.burn > 0 && (st * 12 & 1) ? '#ffb070' : h.stun > 0 ? '#c9c2ff' : h.slow > 0 ? '#bfe0ff' : this.t.sprite); if (v.flash > 0 && h !== me) m.color.set('#ffffff').multiplyScalar(1.7);
      const ghost = h.stealth > 0 || (g.at(h.x, h.y) === T.HIDE && h.team === me.team) || (h.inv > 0 && (st * 12 & 1)); m.transparent = ghost; m.opacity = ghost ? .7 : 1; 
      v.ring.visible = v.nose.visible = !h.air; v.nose.position.set(h.fx * .88, .05, h.fy * .88); v.nose.rotation.y = Math.atan2(h.fx, h.fy); v.sh.visible = h.shield > 0 || h.thorns > 0; if (v.sh.visible) v.sh.material.color.set(h.thorns > 0 ? '#c98a52' : '#cfe6ee');
    }
    const cl = (geo, col, o) => { const m = new THREE.Mesh(geo, this.clay(col, o)); m.castShadow = true; m.userData.keep = true; this.scene.add(m); return m; };
    const kindGeo = { ball: 'ball', needle: 'needle', disc: 'disc', box: 'box', bolt: 'bolt', drop: 'drop', glow: 'drop', bubble: 'drop', glass: 'drop', fluff: 'ball' }, kindMat = { glow: { emissive: '#ffc85a', emissiveIntensity: 1.2 }, bubble: { transparent: true, opacity: .6, roughness: .05 }, glass: { roughness: .05, transparent: true, opacity: .88 }, drop: { roughness: .15 } };
    this.sync(this.shotV, g.shots, s => cl(this.geo[kindGeo[s.a.kind] || 'ball'], s.a.col || '#eee', kindMat[s.a.kind]), (v, s) => { v.position.set(s.x, .75, s.y); const z = Math.max(.13, s.a.size) * (s.a.kind === 'needle' ? .8 : 1.15); v.scale.setScalar(z); if (s.a.kind === 'needle') v.rotation.y = -Math.atan2(s.vy, s.vx); else if (s.a.kind === 'disc') v.rotation.y = st * 14; else v.rotation.set(st * 9, st * 7, 0); });
    this.sync(this.lobV, g.lobs, l => { const o = new THREE.Group(), b = new THREE.Mesh(this.geo[kindGeo[l.a.kind] || 'ball'], this.clay(l.a.col || '#eee', kindMat[l.a.kind])); b.castShadow = true; b.visible = l.a.kind !== 'none'; const foe = l.team !== me.team, r = new THREE.Mesh(this.geo.circle, new THREE.MeshBasicMaterial({ color: foe ? '#e04a30' : '#fff3d0', transparent: true, opacity: .2, depthWrite: false })); r.add(new THREE.Mesh(this.geo.ringG, new THREE.MeshBasicMaterial({ color: foe ? '#ff5a3c' : '#fff3d0', transparent: true, opacity: .9, depthWrite: false }))); r.position.set(l.x1, .06, l.y1); o.add(b, r); o.b = b; o.r = r; this.scene.add(o); return o; }, (v, l) => { const q = l.t / l.T; v.b.position.set(l.x, .7 + 4 * 2.4 * q * (1 - q), l.y); v.b.scale.setScalar(l.a.size || .3); v.b.rotation.set(st * 8, st * 5, 0); v.r.scale.setScalar(l.a.radius * (.35 + .65 * q)); });
    this.sync(this.clumpV, g.clumps, c => cl(this.geo.ball, c.col), (v, c) => { const q = Math.min(1, c.t / .4), s = (c.big ? .34 : .2) * (c.life - c.t < 2 && (st * 12 & 2) ? .7 : 1); v.position.set(c.x0 + (c.x - c.x0) * q, s * .8 + 1.4 * q * (1 - q) * 4 * .6 + (c.big ? Math.abs(Math.sin(st * 3)) * .2 : 0), c.y0 + (c.y - c.y0) * q); v.scale.set(s * 1.15, s, s * 1.15); v.rotation.y = c.id; });
    this.sync(this.poolV, g.pools, p => { const m = new THREE.Mesh(this.geo.dome, new THREE.MeshStandardMaterial({ color: p.col, transparent: true, opacity: .85, roughness: .12, depthWrite: false, emissive: p.col, emissiveIntensity: .18 })); if (p.team !== me.team && (p.dps || p.slow)) m.add(new THREE.Mesh(this.geo.ringG, this.rim ||= new THREE.MeshBasicMaterial({ color: '#ff5a3c' }))); m.position.set(p.x, .03, p.y); m.rotation.y = p.x * 7; this.scene.add(m); return m; }, (v, p) => { v.scale.setScalar(p.r * Math.min(1, (p.T - p.t) * 6 + .2)); v.material.opacity = .84 * Math.min(1, p.t * 2); });
    this.sync(this.turV, g.turrets, t => { const o = new THREE.Group(), heal = t.a.heal, b = new THREE.Mesh(heal ? FORMS.crate() : FORMS.tin(), this.clay(t.a.col)); b.castShadow = true; const n = new THREE.Mesh(heal ? new THREE.ConeGeometry(.3, .7, 6) : new THREE.CylinderGeometry(.1, .14, .7, 8).rotateX(Math.PI / 2).translate(0, 0, .3), this.clay(heal ? '#7fbf4a' : '#5f6d75')); n.position.y = 1; o.add(b, n); o.n = n; o.scale.setScalar(.9); this.scene.add(o); return o; }, (v, t) => { v.position.set(t.x, 0, t.y); if (t.ang !== undefined) v.n.rotation.y = Math.PI / 2 - t.ang; });
    if (g.bugs) this.sync(this.bugV, g.bugs, () => { const m = cl(this.geo.drop, '#d8ff7a', { emissive: '#b6ff3c', emissiveIntensity: 1.3 }), q = new THREE.Mesh(this.haloG ||= new THREE.PlaneGeometry(11, 11).rotateX(-.9), this.haloM ||= new THREE.MeshBasicMaterial({ map: this.glow, color: '#9fd030', transparent: true, opacity: .55, depthWrite: false, blending: 2 })); q.userData.keep = true; m.add(q); return m; }, (v, b) => { v.position.set(b.x + Math.sin(st * 2 + b.id) * .12, .55 + Math.sin(st * 3 + b.id) * .14, b.y); v.scale.setScalar(.17 + .03 * Math.sin(st * 9 + b.id)); });
    const md = this.md; if (md.flags) g.flags.forEach((f, i) => { md.flags[i].position.set(f.x + (f.by ? .6 : 0), f.by ? 1 : 0, f.y - (f.by ? .1 : 0)); this.lean(md.flags[i], f.x); });
    if (md.duck) { const d = g.duck; md.duck.position.set(d.x, 0, d.y); md.duck.s.scale.x = -2.9 * d.dir; this.lean(md.duck, d.x); md.duck.s.rotation.z = d.mv ? Math.sin(st * 14) * .06 : 0; md.disc.position.set(d.x, .03, d.y); md.disc.material.color.set(!d.mv ? '#fff' : TEAM[(d.mv > 0 ? 0 : 1) === me.team ? 0 : 1]); }
    if (md.cushion) { const c = g.cushion; md.cushion.position.set(c.x, 0, c.y); md.disc.position.set(c.x, .03, c.y); md.disc.scale.setScalar(2.45); md.disc.material.color.set(c.own < 0 ? '#fff6df' : c.own === 2 ? '#7a5a70' : TEAM[c.own === me.team ? 0 : 1]); md.disc.material.opacity = c.own < 0 ? .3 : .6; md.edge.material.color.set(c.own < 0 ? '#fff6df' : md.disc.material.color); }
    if (md.u) { md.u.r.value = g.zone.r; md.u.t.value = st; }
    // Effekte
    this.fx = this.fx.filter(f => { f.t += dt; const q = f.t / f.T; if (q >= 1) { this.scene.remove(f.m); f.m.material.dispose(); if (f.own) f.m.geometry.dispose(); return false; } const e = f.hold ? Math.min(1, q * 9) : 1 - (1 - q) ** 3; f.m.scale.setScalar(Math.max(.01, f.r * (f.inward ? 1 - e : .35 + .65 * e))); f.m.material.opacity = f.op * (f.hold ? Math.min(1, (1 - q) * 3) : 1 - q); return true; });
    const o = this._o ||= new THREE.Object3D(); this.bits = this.bits.filter(b => (b.t += dt) < b.T); this.bits.forEach((b, i) => { b.vy -= (b.g ?? 17) * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; if (b.y < .08) { b.y = .08; b.vy *= -.3; b.vx *= .6; b.vz *= .6; } o.position.set(b.x, b.y, b.z); o.rotation.set(b.t * 6, i, 0); o.scale.setScalar(b.s * Math.min(1, (b.T - b.t) * 4)); o.updateMatrix(); this.bitMesh.setMatrixAt(i, o.matrix); this.bitMesh.setColorAt(i, b.c); }); this.bitMesh.count = this.bits.length; this.bitMesh.instanceMatrix.needsUpdate = true; this.bitMesh.instanceColor.needsUpdate = true;
    this.r.render(this.scene, cam); this.hud(g, me, dt, aim);
  }
  hud(g, me, dt, aim) {
    const c = this.c; c.clearRect(0, 0, this.w, this.h); const u = Math.max(.72, Math.min(1.15, this.h / 760));
    if (aim?.show && me.alive) this.aim(c, g, me, aim);
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
    for (const h of g.heroes) {
      const v = this.hv[h.i]; if (!v.seen) continue; const [x, y] = this.project(h.x, h.y, h.z + SZ * h.size * this.stretch * .97), w = 58 * u, hh = 9 * u, x0 = x - w / 2, y0 = y - 8 * u; v.hpv += (h.hp - v.hpv) * Math.min(1, dt * 6);
      c.fillStyle = '#2a1820'; rr(c, x0 - 2, y0 - 2, w + 4, hh + 4, 5); c.fill(); c.fillStyle = '#fff1d2'; rr(c, x0, y0, w * Math.max(0, v.hpv / h.max), hh, 3); c.fill(); c.fillStyle = v.col; rr(c, x0, y0, w * Math.max(0, h.hp / h.max), hh, 3); c.fill();
      if (h.shield > 0) { c.fillStyle = '#d6eef5cc'; rr(c, x0, y0, w * Math.min(1, h.shield / h.max), hh * .45, 2); c.fill(); }
      if (h === me) { c.fillStyle = '#2a1820'; rr(c, x0 - 2, y0 + hh + 2, w + 4, 6 * u, 3); c.fill(); c.fillStyle = h.en >= 1 / 3 ? '#ffe39a' : '#a08a6a'; rr(c, x0, y0 + hh + 3, w * h.en, 4 * u, 2); c.fill(); }
      c.font = `700 ${12 * u}px Grandstander, sans-serif`; label(c, h.def.name, x, y0 - 9 * u, h === me ? '#ffd763' : '#fff6e4');
      if (h.carry) { c.font = `800 ${15 * u}px Grandstander, sans-serif`; label(c, '✦ ' + h.carry, x, y0 - 25 * u, '#d0ff6e'); }
      if (h.stun > 0) { c.font = `800 ${14 * u}px Grandstander, sans-serif`; label(c, 'benommen', x, y0 - 25 * u, '#d9d0ff'); } else if (h.root > 0) { c.font = `800 ${14 * u}px Grandstander, sans-serif`; label(c, 'fest', x, y0 - 25 * u, '#9fe8df'); }
    }
    for (const t of g.turrets) { const [x, y] = this.project(t.x, t.y, 1.9), w = 34 * u; c.fillStyle = '#2a1820'; c.fillRect(x - w / 2 - 1, y - 1, w + 2, 6); c.fillStyle = TEAM[t.team === me.team ? 0 : 1]; c.fillRect(x - w / 2, y, w * t.hp / t.max, 4); }
    this.nums = this.nums.filter(n => { n.t += dt; if (n.t > .85) return false; const [x, y] = this.project(n.h.x, n.h.y, 2.2), r = Math.round(n.n); if (!r) return true; c.globalAlpha = Math.min(1, (.85 - n.t) * 4); c.font = `800 ${(17 + Math.min(16, n.n * .35)) * u}px Grandstander, sans-serif`; label(c, (n.col === '#9be07a' ? '+' : '') + r, x + n.dx, y - 20 * u - n.t * 46, n.col); c.globalAlpha = 1; return true; });
  }
  aim(c, g, me, aim) {
    const P = (x, y) => this.project(x, y, .06), a = aim.sp ? me.def.sp.acts[0] : me.def.atk.acts[0], an = Math.atan2(me.fy, me.fx); const o0 = P(me.x, me.y), rg = c.createRadialGradient(...o0, 10, ...o0, Math.max(60, Math.min(this.w * .6, (a.range || a.dist || a.radius || 4) * 62))), tone = aim.sp ? '255,215,99' : '255,246,224'; rg.addColorStop(0, `rgba(${tone},.06)`); rg.addColorStop(1, `rgba(${tone},.42)`); c.fillStyle = rg; c.strokeStyle = `rgba(${tone},.8)`; c.lineWidth = 2.5; c.lineJoin = 'round'; c.beginPath();
    const poly = pts => pts.forEach(([x, y], i) => { const p = P(x, y); i ? c.lineTo(...p) : c.moveTo(...p); }), arc = (x, y, r, a0, a1, n = 26) => Array.from({ length: n + 1 }, (_, i) => { const t = a0 + (a1 - a0) * i / n; return [x + Math.cos(t) * r, y + Math.sin(t) * r]; });
    if (a.t === 'lob') { const d = Math.min(a.range, Math.max(.8, me.in.d)); poly(arc(me.x + me.fx * d, me.y + me.fy * d, a.radius + (a.scatter || 0) * .6, 0, 6.29)); }
    else if (a.t === 'cone') { const w = a.arc * Math.PI / 360; poly([[me.x, me.y], ...arc(me.x, me.y, a.range, an - w, an + w)]); }
    else if (a.t === 'shot' && a.spread < 360 && a.n > 1) { const w = a.spread * Math.PI / 360 + .04; poly([[me.x, me.y], ...arc(me.x, me.y, a.range, an - w, an + w)]); }
    else if (a.radius || a.spread >= 360) poly(arc(me.x, me.y, a.radius || a.range, 0, 6.29));
    else { const r = a.range || a.dist || 2; let d = r; if (a.t === 'shot' && !a.bounce) for (d = .4; d < r; d += .2) if (g.solidAt(me.x + me.fx * d, me.y + me.fy * d)) break; const w = (a.size || .3) + .05, nx = -me.fy * w, ny = me.fx * w; poly([[me.x + nx, me.y + ny], [me.x + me.fx * d + nx, me.y + me.fy * d + ny], [me.x + me.fx * d - nx, me.y + me.fy * d - ny], [me.x - nx, me.y - ny]]); }
    c.closePath(); c.fill(); c.stroke();
  }
}
function rr(c, x, y, w, h, r) { c.beginPath(); c.roundRect(x, y, Math.max(0, w), h, Math.min(r, Math.max(0, w) / 2, h / 2)); }
function label(c, t, x, y, col) { c.lineWidth = 4; c.strokeStyle = '#2a1820'; c.strokeText(t, x, y); c.fillStyle = col; c.fillText(t, x, y); }
