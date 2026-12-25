import * as THREE from 'three';
import { props, tex } from './assets.js';
import { glowMap } from './world.js';

// Der Schacht zwischen zwei Sohlen: steht weit abseits der Karte, Wand und Einbauten ziehen nach oben vorbei.
export const SHAFT = { x: -300, y: 40, z: 0, r: 2.5 };
const SPAN = 30, TOP = 7;

export class Shaft {
  constructor(scene) {
    const g = this.group = new THREE.Group();
    g.position.set(SHAFT.x, SHAFT.y, SHAFT.z);
    g.visible = false;
    this.map = tex.wall.clone();
    this.map.repeat.set(4, 13); this.map.needsUpdate = true;
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(SHAFT.r, SHAFT.r, 56, 20, 1, true), new THREE.MeshLambertMaterial({ map: this.map, side: THREE.BackSide }));
    wall.position.y = TOP + 3 - 28;
    g.add(wall);
    this.items = [];
    const wood = new THREE.MeshLambertMaterial({ map: tex.top, color: 0xc09070 });
    const hoop = new THREE.TorusGeometry(SHAFT.r - 0.04, 0.15, 6, 20).rotateX(Math.PI / 2);
    for (let i = 0; i < 5; i++) this.add(new THREE.Mesh(hoop, wood), i * (SPAN / 5));
    for (let i = 0; i < 11; i++) {
      const m = new THREE.Mesh(props.shroom.geometry, props.shroom.material), a = i * 2.4, s = (0.7 + (i % 3) * 0.25) / props.shroom.size.y;
      m.scale.setScalar(s);
      m.position.set(Math.cos(a) * (SHAFT.r - 0.05), 0, Math.sin(a) * (SHAFT.r - 0.05));
      m.rotation.set(Math.sin(a) * -0.8, 0, Math.cos(a) * 0.8);
      this.add(m, i * (SPAN / 11) + 1);
    }
    this.glow = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 5.6), new THREE.MeshBasicMaterial({ map: glowMap(), color: 0x1fae9c, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    this.glow.rotation.x = -Math.PI / 2;
    g.add(this.glow);
    scene.add(g);
  }
  add(m, off) { this.items.push({ m, off }); this.group.add(m); }
  // way: gefallene Strecke in Metern, k: Fortschritt 0..1
  set(way, k) {
    this.map.offset.y = -way * (13 / 56);
    for (const { m, off } of this.items) m.position.y = ((((off + way) % SPAN) + SPAN) % SPAN) - SPAN + TOP;
    this.glow.position.y = -24 + k * k * 15;
    this.glow.material.color.setHex(0x1fae9c).multiplyScalar(0.2 + k * 0.6);
  }
}
