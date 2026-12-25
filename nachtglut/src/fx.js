import * as THREE from 'three';
import { glowMap } from './world.js';

const MAX = 1000;
const rnd = (a, b) => a + Math.random() * (b - a);

export class Fx {
  constructor(scene) {
    this.scene = scene;
    this.time = 0;
    // Funken: ein einziges Points-Objekt mit Ringpuffer
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(MAX * 3); this.col = new Float32Array(MAX * 3); this.siz = new Float32Array(MAX);
    this.vel = new Float32Array(MAX * 3); this.life = new Float32Array(MAX); this.max = new Float32Array(MAX);
    this.base = new Float32Array(MAX * 4); this.grav = new Float32Array(MAX); this.drag = new Float32Array(MAX);
    this.head = 0;
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('size', new THREE.BufferAttribute(this.siz, 1).setUsage(THREE.DynamicDrawUsage));
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { map: { value: glowMap() }, scale: { value: 600 } },
      vertexShader: 'attribute float size; attribute vec3 color; varying vec3 vC; uniform float scale; void main(){ vC=color; vec4 m=modelViewMatrix*vec4(position,1.); gl_PointSize=size*scale/-m.z; gl_Position=projectionMatrix*m; }',
      fragmentShader: 'uniform sampler2D map; varying vec3 vC; void main(){ gl_FragColor=vec4(vC*texture2D(map,gl_PointCoord).a,1.); }',
    }));
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    scene.add(this.points);

    this.rings = this.pool(8, () => this.flat(new THREE.PlaneGeometry(2, 2), `
      float d=length(vUv-.5)*2.; float w=(1.-smoothstep(.93,1.,d))*smoothstep(.62,.95,d); gl_FragColor=vec4(c*w*(1.-k)*1.6,1.);`));
    this.warns = this.pool(30, () => this.flat(new THREE.PlaneGeometry(2, 2), `
      float d=length(vUv-.5)*2.; float edge=(1.-smoothstep(.97,1.,d))*smoothstep(.9,.95,d); float fill=step(d,k)*(.18+.25*d)*step(d,.97);
      gl_FragColor=vec4(c*(edge*.9+fill+.08*step(d,.97)),1.);`));
    // Schmelze: glühender Kern mit dunkler, wandernder Kruste
    this.lavas = this.pool(34, () => this.flat(new THREE.PlaneGeometry(2.3, 2.3), `
      vec2 q=(vUv-.5)*2.; float a=atan(q.y,q.x); float d=length(q)*(1.+.07*sin(a*3.+s)+.05*sin(a*7.-s*2.));
      vec2 u=q*2.6+s*7.; float n=vn(u+vec2(k*1.6,-k)); n=abs(n*2.-1.)*.6+abs(vn(u*2.1-k*2.)*2.-1.)*.4;
      float heat=smoothstep(.42,.04,n)*(1.-.45*d)+.22*(1.-d); float body=1.-smoothstep(.78,.9,d); float life=min(1.,k*9.)*(1.-smoothstep(.75,1.,k));
      heat*=1.-.55*smoothstep(.45,1.,k); float edge=smoothstep(.62,.8,d);
      vec3 col=mix(vec3(.13,.025,.012),vec3(1.25,.3,.03),smoothstep(0.,.55,heat)); col=mix(col,vec3(1.5,.85,.3),smoothstep(.6,1.,heat)); col+=vec3(.7,.16,.02)*edge;
      gl_FragColor=vec4(col,body*life*.96);`, { s: { value: 0 } }, true));
    this.slashes = this.pool(6, () => this.flat(new THREE.RingGeometry(0.42, 1, 40, 1, 0, Math.PI * 2), `
      vec2 q=vUv-.5; float a=atan(q.y,q.x); float t=mod(a*dir+3.14159-start+6.28318,6.28318)/span; float r=length(q)*2.;
      float headp=k*1.25; float tr=smoothstep(headp-.55,headp,t)*(1.-smoothstep(min(headp,1.)-.07,min(headp,1.),t)); float rad=pow(smoothstep(.45,.96,r),1.8)*(1.-smoothstep(.97,1.,r));
      float f=tr*rad*(1.-smoothstep(.65,1.,k)); gl_FragColor=vec4(mix(c,vec3(1.,.85,.6),pow(rad,5.)*tr*.7)*f*1.15,1.);`, { start: { value: 0 }, span: { value: 2.4 }, dir: { value: 1 } }));
    this.fires = [];
    this.fireGeo = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
  }

  flat(geo, body, extra = {}, solid = false) {
    const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: solid ? THREE.NormalBlending : THREE.AdditiveBlending,
      uniforms: { c: { value: new THREE.Color() }, k: { value: 0 }, ...extra },
      vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `varying vec2 vUv; uniform vec3 c; uniform float k; ${extra.span ? 'uniform float start,span,dir;' : ''}${extra.s ? 'uniform float s; float h21(vec2 p){ p=fract(p*vec2(234.34,435.345)); p+=dot(p,p+34.23); return fract(p.x*p.y); } float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }' : ''} void main(){ ${body} }`,
    }));
    m.rotation.x = -Math.PI / 2;
    m.renderOrder = 3;
    return m;
  }

  pool(n, make) {
    return Array.from({ length: n }, () => { const m = make(); m.visible = false; this.scene.add(m); return { m, t: 0, d: 0 }; });
  }
  take(pool) { return pool.find((e) => !e.m.visible) || pool.reduce((a, b) => (a.t / a.d > b.t / b.d ? a : b)); }

  spark(x, y, z, vx, vy, vz, size, life, r, g, b, grav = 0, drag = 1) {
    const i = this.head = (this.head + 1) % MAX;
    this.pos.set([x, y, z], i * 3); this.vel.set([vx, vy, vz], i * 3); this.base.set([r, g, b, size], i * 4);
    this.life[i] = this.max[i] = life; this.grav[i] = grav; this.drag[i] = drag;
  }
  burst(x, y, z, color, n = 14, speed = 5, size = 0.26, life = 0.5) {
    const c = new THREE.Color(color);
    for (let i = 0; i < n; i++) {
      const a = rnd(0, 6.28), e = rnd(-0.2, 1), s = rnd(0.3, 1) * speed, k = rnd(0.6, 1.4);
      this.spark(x, y, z, Math.cos(a) * s, e * s, Math.sin(a) * s, rnd(0.5, 1) * size, life * rnd(0.6, 1.3), c.r * k, c.g * k, c.b * k, -9, 2.2);
    }
  }
  ember(x, y, z, spread = 0.3) {
    this.spark(x + rnd(-spread, spread), y, z + rnd(-spread, spread), rnd(-0.4, 0.4), rnd(0.8, 2.1), rnd(-0.4, 0.4), rnd(0.06, 0.17), rnd(0.5, 1.2), 1.4, rnd(0.35, 0.65), 0.1, 0.4, 0.6);
  }
  mote(x, z) { // schwebende Sporen
    this.spark(x + rnd(-11, 11), rnd(0.3, 3), z + rnd(-9, 8), rnd(-0.2, 0.2), rnd(0.02, 0.2), rnd(-0.2, 0.2), rnd(0.05, 0.12), rnd(2.5, 5), 0.12, 0.75, 0.65, 0, 0);
  }
  slash(x, z, angle, radius, span, dir, dur, color = 0xff8a30) {
    const e = this.take(this.slashes), u = e.m.material.uniforms;
    e.m.position.set(x, 1.0, z); e.m.scale.setScalar(radius); e.m.visible = true;
    // angle = Blickrichtung (Welt, atan2(z,x)); Ebene ist gekippt, daher gespiegelt
    u.c.value.set(color); u.dir.value = dir; u.span.value = span;
    u.start.value = ((-angle) * dir + Math.PI - span / 2 + Math.PI * 4) % (Math.PI * 2);
    e.t = 0; e.d = dur;
  }
  ring(x, z, r, dur, color) {
    const e = this.take(this.rings);
    e.m.position.set(x, 0.12, z); e.m.visible = true; e.r = r; e.t = 0; e.d = dur; e.m.material.uniforms.c.value.set(color); e.m.scale.setScalar(0.01);
  }
  warn(x, z, r, dur, color = 0xff3b1f) {
    const e = this.take(this.warns);
    e.m.position.set(x, 0.09, z); e.m.visible = true; e.t = 0; e.d = dur; e.m.material.uniforms.c.value.set(color); e.m.scale.setScalar(r);
    return e;
  }
  lava(x, z, r, dur) {
    const e = this.take(this.lavas);
    e.m.position.set(x, 0.055 + Math.random() * 0.02, z); e.m.visible = true; e.m.renderOrder = 2; e.t = 0; e.d = dur; e.m.material.uniforms.s.value = Math.random() * 6; e.m.scale.setScalar(r);
  }
  cancelWarn(e) { if (e) e.m.visible = false; }

  fire(x, z, r, dur) {
    const m = new THREE.Mesh(this.fireGeo, new THREE.MeshBasicMaterial({ map: glowMap(), color: 0xff6a18, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    m.position.set(x, 0.07, z); m.scale.setScalar(r * 1.5); m.renderOrder = 2;
    this.scene.add(m);
    this.fires.push({ m, x, z, r, t: 0, d: dur });
  }

  update(dt, camera) {
    this.time += dt;
    const { pos, vel, life, max, base, col, siz } = this;
    for (let i = 0; i < MAX; i++) {
      if (life[i] <= 0) { siz[i] = 0; continue; }
      life[i] -= dt;
      const j = i * 3, k = Math.max(0, life[i] / max[i]), dr = Math.exp(-this.drag[i] * dt);
      vel[j] *= dr; vel[j + 2] *= dr; vel[j + 1] = vel[j + 1] * dr + this.grav[i] * dt;
      pos[j] += vel[j] * dt; pos[j + 1] += vel[j + 1] * dt; pos[j + 2] += vel[j + 2] * dt;
      if (pos[j + 1] < 0.05) { pos[j + 1] = 0.05; vel[j + 1] *= -0.3; }
      const f = Math.min(1, k * 2.2) * Math.min(1, (max[i] - life[i]) * 12);
      col[j] = base[i * 4] * f; col[j + 1] = base[i * 4 + 1] * f; col[j + 2] = base[i * 4 + 2] * f;
      siz[i] = base[i * 4 + 3] * (0.5 + 0.5 * k);
    }
    const a = this.points.geometry.attributes;
    a.position.needsUpdate = a.color.needsUpdate = a.size.needsUpdate = true;
    for (const e of this.rings) if (e.m.visible) { e.t += dt; const k = e.t / e.d; e.m.scale.setScalar(e.r * (1 - Math.pow(1 - Math.min(k, 1), 2)) + 0.01); e.m.material.uniforms.k.value = k; if (k >= 1) e.m.visible = false; }
    for (const p of [this.warns, this.slashes, this.lavas]) for (const e of p) if (e.m.visible) { e.t += dt; e.m.material.uniforms.k.value = e.t / e.d; if (e.t >= e.d) e.m.visible = false; }
    for (let i = this.fires.length - 1; i >= 0; i--) {
      const f = this.fires[i];
      f.t += dt;
      f.m.material.opacity = Math.min(1, (f.d - f.t) * 2) * (0.6 + 0.25 * Math.sin(this.time * 17 + f.x * 5));
      if (Math.random() < dt * 26) this.ember(f.x, 0.15, f.z, f.r * 0.8);
      if (f.t >= f.d) { f.m.removeFromParent(); f.m.material.dispose(); this.fires.splice(i, 1); }
    }
  }
  clear() {
    this.life.fill(0);
    for (const p of [this.rings, this.warns, this.slashes, this.lavas]) for (const e of p) e.m.visible = false;
    for (const f of this.fires) { f.m.removeFromParent(); f.m.material.dispose(); }
    this.fires.length = 0;
  }
}
