import * as THREE from 'three';
import { instantiate } from './assets.js';

// Animierte Figur: Modell + Mixer + Überblendung zwischen Clips.
export class Actor {
  constructor(name, height) {
    const m = instantiate(name);
    this.name = name;
    this.mesh = m.mesh;
    this.u = m.mesh.material.userData.u;
    this.root = new THREE.Group();
    const s = height / m.height;
    m.scene.scale.setScalar(s);
    m.scene.position.y = -m.minY * s;
    this.root.add(m.scene);
    this.mixer = new THREE.AnimationMixer(m.scene);
    this.actions = {};
    for (const [k, clip] of Object.entries(m.clips)) this.actions[k] = this.mixer.clipAction(clip);
    this.bones = {};
    m.scene.traverse((o) => { if (o.isBone) this.bones[o.name] = o; });
    this.current = null;
    this.flash = 0;
  }

  // Schlag so abspielen, dass der Trefferpunkt des Clips genau nach t Sekunden kommt.
  // win = [Anfang, Treffer, Ende] als Anteile des Clips (an den Knochenbahnen ausgemessen)
  swing(name, t, [from, hit, to], fade = 0.07) {
    return this.play(name, { once: true, duration: (t * (to - from)) / (hit - from), from, to, fade });
  }

  // duration: gewünschte Spieldauer des Ausschnitts [from, to] (Anteile 0..1)
  play(name, { fade = 0.14, once = false, duration, speed = 1, from = 0, to = 1, restart = once } = {}) {
    const a = this.actions[name];
    if (!a) return;
    const len = a.getClip().duration;
    a.timeScale = duration ? (len * (to - from)) / duration : speed;
    if (this.current === a && !restart) return;
    a.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
    a.clampWhenFinished = once;
    a.enabled = true;
    a.reset();
    a.time = len * from;
    a.setEffectiveWeight(1);
    a.play();
    if (this.current && this.current !== a) this.current.crossFadeTo(a, fade, false);
    this.current = a;
  }

  hitFlash(v = 0.55, color = null) {
    this.flash = v;
    if (color) this.u.uFlashColor.value.set(color);
  }

  update(dt) {
    this.mixer.update(dt);
    if (this.flash > 0) { this.flash = Math.max(0, this.flash - dt * 5.5); this.u.uFlash.value = this.flash; }
  }

  dispose() {
    this.root.removeFromParent();
    this.mixer.stopAllAction();
    this.mesh.material.dispose();
    this.mesh.skeleton.dispose();
  }
}
