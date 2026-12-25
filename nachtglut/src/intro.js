// Bebildertes Intro: vier gemalte Szenen mit Kamerafahrt, Glut, Funken und Nebel auf einer 2D-Leinwand.
import { url } from './assets.js';

const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const INTRO = [[0, 'In jener Nacht schlug tief unter der alten Gießerei eine Glocke.'], [0.27, 'Und im ganzen Tal erloschen die Feuer.'], [0.48, 'Nur eine Glut blieb übrig.'], [0.66, 'Nun trägt sie eine Köhlerin hinab in die Dunkelheit.']];

const SRC = { bell: `intro_bell`, tal: `intro_tal`, dark: `intro_tal_dunkel`, glut: `intro_glut`, frau: `intro_frau` };
let cache = null;
export function preloadIntro() {
  if (!cache) {
    cache = {};
    for (let e27 in SRC) {
      let t2 = new Image();
      t2.decoding = `async`, t2.src = url(`img/${SRC[e27]}.webp`), cache[e27] = t2;
    }
  }
  return cache;
}
export function introScene(host, audio) {
  const cv = document.createElement(`canvas`);
  host.prepend(cv);
  const c2 = cv.getContext(`2d`), oc2 = document.createElement(`canvas`), o2 = oc2.getContext(`2d`), I2 = preloadIntro(), rnd = (e27) => {
    let t2 = Math.sin(e27 * 127.1 + 311.7) * 43758.5453;
    return t2 - Math.floor(t2);
  }, ease = (e27) => e27 <= 0 ? 0 : e27 >= 1 ? 1 : e27 * e27 * (3 - 2 * e27), ok = (e27) => e27.complete && e27.naturalWidth > 0, t0 = performance.now(), cuts = INTRO.map((l) => l[0]);
  let W2 = 0, H2 = 0, D2 = 1, p2 = 0, dur = 15, raf = 0, dead = false, tolls = [0.2, 2.7], rung = 0;
  const cover = (g2, im2, fx, fy, z2, ox, at2) => {
    let iw = im2.naturalWidth, ih = im2.naturalHeight, s2 = Math.max(W2 / iw, H2 / ih) * z2, sw = W2 / s2, sh = H2 / s2, sx = Math.max(0, Math.min(iw - sw, fx * iw - sw / 2 - ox / s2)), sy = Math.max(0, Math.min(ih - sh, fy * ih - sh * at2));
    return g2.drawImage(im2, sx, sy, sw, sh, 0, 0, W2, H2), (e27, t2) => ({ x: (e27 * iw - sx) * s2, y: (t2 * ih - sy) * s2 });
  }, glow = (x2, y2, r2, col, a2) => {
    if (r2 <= 0 || a2 <= 0) return;
    let g2 = c2.createRadialGradient(x2, y2, 0, x2, y2, r2);
    g2.addColorStop(0, `rgba(${col},${Math.min(1, a2)})`), g2.addColorStop(1, `rgba(${col},0)`), c2.fillStyle = g2, c2.fillRect(x2 - r2, y2 - r2, r2 * 2, r2 * 2);
  }, sparks = (x2, y2, spread, rise, n2, T2, a2, drift) => {
    for (let i2 = 0; i2 < n2; i2++) {
      let life = 1.6 + rnd(i2) * 2.4, k2 = (T2 + rnd(i2 + 50) * 9) % life / life;
      glow(x2 + (rnd(i2 + 9) - 0.5) * spread + Math.sin(T2 * 1.3 + i2) * 12 * k2 + drift * k2, y2 - k2 * rise * (0.45 + rnd(i2 + 3) * 0.55), 2.2 + rnd(i2 + 7) * 3.2, `255,170,90`, (1 - k2) * a2);
    }
  }, fog = (T2, y2, a2, col) => {
    for (let i2 = 0; i2 < 6; i2++) {
      let r2 = Math.max(W2, H2) * (0.3 + rnd(i2 + 60) * 0.22), x2 = ((rnd(i2 + 70) + T2 * (0.012 + rnd(i2 + 80) * 0.014)) % 1.4 - 0.2) * W2;
      glow(x2, y2 + (rnd(i2 + 90) - 0.5) * H2 * 0.12, r2, col, a2 * (0.6 + 0.4 * Math.sin(T2 * 0.5 + i2)));
    }
  }, frame = () => {
    if (dead) return;
    raf = requestAnimationFrame(frame);
    let dpr = Math.min(devicePixelRatio || 1, 2), w2 = cv.clientWidth, h2 = cv.clientHeight;
    if (!w2 || !h2) return;
    (w2 !== W2 || h2 !== H2 || dpr !== D2) && (W2 = w2, H2 = h2, D2 = dpr, cv.width = oc2.width = Math.round(w2 * dpr), cv.height = oc2.height = Math.round(h2 * dpr)), c2.setTransform(dpr, 0, 0, dpr, 0, 0);
    let T2 = (performance.now() - t0) / 1e3, M2 = calm ? 0 : T2, s2 = 0;
    for (let e27 = 0; e27 < cuts.length; e27++) p2 >= cuts[e27] && (s2 = e27);
    let a0 = cuts[s2], a1 = s2 + 1 < cuts.length ? cuts[s2 + 1] : 1, u2 = Math.max(0, Math.min(1, (p2 - a0) / (a1 - a0))), since = (p2 - a0) * dur, left = (a1 - p2) * dur, m2 = Math.min(W2, H2), zb = H2 > W2 ? 1 : 1.04, L2 = `lighter`, N2 = `source-over`;
    c2.globalCompositeOperation = N2, c2.fillStyle = `#04090b`, c2.fillRect(0, 0, W2, H2);
    if (s2 === 0) {
      for (; rung < tolls.length && T2 >= tolls[rung]; ) rung++, audio.play(`bell`, { vol: 0.55, vary: 0, gap: 0.5 });
      let e27 = 0, t2 = 0;
      for (let n2 of tolls) {
        let r2 = T2 - n2;
        r2 > 0 && r2 < 2.6 && (t2 = Math.max(t2, (1 - r2 / 2.6) ** 2)), !calm && r2 > 0 && r2 < 1.2 && (e27 += Math.sin(r2 * 46) * (1 - r2 / 1.2) ** 2 * 6);
      }
      if (ok(I2.bell)) {
        let n2 = cover(c2, I2.bell, 0.47, 0.52, zb * (1 + 0.13 * ease(T2 / 8)), e27, 0.42), r2 = n2(0.44, 0.47), i2 = n2(0.47, 0.58);
        c2.globalCompositeOperation = L2, glow(r2.x, r2.y, m2 * (0.22 + 0.2 * t2), `69,217,196`, 0.16 + 0.1 * Math.sin(M2 * 3) + 0.5 * t2);
        let a2 = n2(0.19, 0.44), o3 = n2(0.8, 0.55);
        glow(a2.x, a2.y, m2 * 0.14, `255,138,60`, 0.16 + 0.08 * Math.sin(M2 * 11)), glow(o3.x, o3.y, m2 * 0.14, `255,138,60`, 0.16 + 0.08 * Math.sin(M2 * 9 + 2));
        if (!calm) {
          for (let e28 of tolls) {
            let t3 = T2 - e28;
            if (t3 > 0 && t3 < 2.4) {
              let e29 = t3 / 2.4, n3 = m2 * (0.12 + e29 * 0.75);
              c2.strokeStyle = `rgba(170,250,238,${(1 - e29) * 0.55})`, c2.lineWidth = 1.5 + (1 - e29) * 3.5, c2.beginPath(), c2.ellipse(i2.x, i2.y, n3, n3 * 0.34, -0.12, 0, 7), c2.stroke();
            }
          }
          for (let e28 = 0; e28 < 36; e28++) {
            let t3 = 2.2 + rnd(e28 + 300) * 2.6, n3 = (T2 + rnd(e28 + 310) * 7) % t3 / t3;
            glow(rnd(e28 + 320) * W2 + Math.sin(T2 + e28) * 6, n3 * H2 * 0.9, 1.6 + rnd(e28 + 330) * 2.4, `220,215,195`, (1 - n3) * 0.5 * Math.min(1, n3 * 6));
          }
          fog(M2, H2 * 0.82, 0.07, `150,215,205`);
        }
      }
    } else if (s2 === 1) {
      let e27 = ease((u2 - 0.1) / 0.72), t2 = I2.tal, n2 = I2.dark;
      if (ok(t2)) {
        let r2 = zb * (1 + 0.1 * u2), i2, a2 = Math.hypot(W2, H2) * 1.15;
        if (ok(n2)) {
          i2 = cover(c2, n2, 0.53, 0.52, r2, 0, 0.42);
          let s4 = i2(0.565, 0.61), l3 = a2 * (1 - e27);
          if (l3 > 2) {
            o2.setTransform(D2, 0, 0, D2, 0, 0), o2.globalCompositeOperation = N2, o2.clearRect(0, 0, W2, H2), cover(o2, t2, 0.53, 0.52, r2, 0, 0.42), o2.globalCompositeOperation = `destination-in`;
            let e28 = o2.createRadialGradient(s4.x, s4.y, l3 * 0.45, s4.x, s4.y, l3);
            e28.addColorStop(0, `rgba(0,0,0,1)`), e28.addColorStop(1, `rgba(0,0,0,0)`), o2.fillStyle = e28, o2.fillRect(0, 0, W2, H2), c2.setTransform(1, 0, 0, 1, 0, 0), c2.drawImage(oc2, 0, 0), c2.setTransform(D2, 0, 0, D2, 0, 0);
          }
        } else i2 = cover(c2, t2, 0.53, 0.52, r2, 0, 0.42), c2.fillStyle = `rgba(4,9,11,${0.6 * e27})`, c2.fillRect(0, 0, W2, H2);
        let s3 = i2(0.565, 0.61), l2 = i2(0.64, 0.41);
        c2.globalCompositeOperation = L2;
        let d3 = 1 - ease((u2 - 0.7) / 0.14);
        glow(s3.x, s3.y, m2 * 0.3, `255,138,60`, (0.16 + 0.07 * Math.sin(M2 * 12) + 0.04 * Math.sin(M2 * 29)) * d3), glow(l2.x, l2.y, m2 * 0.16, `255,138,60`, (0.12 + 0.05 * Math.sin(M2 * 9)) * (1 - ease((u2 - 0.3) / 0.2)));
        if (!calm) {
          calm || sparks(s3.x, s3.y, m2 * 0.03, m2 * 0.3, 10, M2, 0.7 * d3, m2 * 0.12);
          c2.globalCompositeOperation = N2;
          let t3 = ease((u2 - 0.12) / 0.15) * (1 - ease((u2 - 0.8) / 0.15));
          c2.strokeStyle = `rgba(190,215,215,${0.16 * t3})`, c2.lineWidth = 1;
          for (let e28 = 0; e28 < 22; e28++) {
            let t4 = ((T2 * (0.55 + rnd(e28 + 400) * 0.5) + rnd(e28 + 410)) % 1.3 - 0.15) * W2, n4 = rnd(e28 + 420) * H2 * 0.85, r3 = W2 * (0.08 + rnd(e28 + 430) * 0.1);
            c2.beginPath(), c2.moveTo(t4, n4), c2.lineTo(t4 + r3, n4 + r3 * 0.08), c2.stroke();
          }
          let n3 = (u2 - 0.78) / 0.22;
          if (n3 > 0) for (let e28 = 0; e28 < 4; e28++) {
            let t4 = Math.min(1, n3 * 1.2 + e28 * 0.06);
            c2.fillStyle = `rgba(165,185,185,${(1 - t4) * 0.2})`, c2.beginPath(), c2.arc(s3.x + Math.sin(t4 * 4 + e28) * m2 * 0.02 + t4 * m2 * 0.05, s3.y - t4 * m2 * 0.2, m2 * (0.02 + t4 * 0.05), 0, 7), c2.fill();
          }
        }
      }
    } else if (s2 === 2) {
      if (ok(I2.glut)) {
        let e27 = cover(c2, I2.glut, 0.49, 0.56, zb * (1 + 0.22 * ease(u2)), 0, 0.44)(0.49, 0.54), t2 = 0.5 + 0.5 * Math.sin(M2 * 2.2) + 0.12 * Math.sin(M2 * 7.1);
        c2.fillStyle = `rgba(4,9,11,${0.16 * (1 - t2)})`, c2.fillRect(0, 0, W2, H2), c2.globalCompositeOperation = L2, glow(e27.x, e27.y, m2 * 0.6, `255,110,30`, 0.07 + 0.09 * t2), glow(e27.x, e27.y, m2 * 0.2, `255,150,70`, 0.12 + 0.16 * t2), calm || sparks(e27.x, e27.y - m2 * 0.02, m2 * 0.1, m2 * 0.7, 26, M2, 0.95, m2 * 0.04);
      }
    } else if (ok(I2.frau)) {
      let e27 = ease(u2), t2 = cover(c2, I2.frau, 0.45 + 0.02 * e27, 0.66 - 0.17 * e27, zb * (1.42 - 0.4 * e27), 0, 0.46), n2 = t2(0.545, 0.72);
      c2.globalCompositeOperation = L2, glow(n2.x, n2.y, m2 * 0.26, `255,120,40`, 0.2 + 0.08 * Math.sin(M2 * 10) + 0.05 * Math.sin(M2 * 23));
      if (!calm) {
        sparks(n2.x, n2.y, m2 * 0.05, m2 * 0.45, 18, M2, 0.9, -m2 * 0.1);
        let e28 = [[0.08, 0.41], [0.85, 0.15], [0.87, 0.49], [0.2, 0.82], [0.84, 0.88], [0.31, 0.28], [0.67, 0.28]];
        e28.forEach((e29, n3) => {
          let r2 = t2(e29[0], e29[1]);
          glow(r2.x, r2.y, m2 * 0.11, `69,217,196`, 0.1 + 0.1 * Math.sin(M2 * 1.7 + n3 * 2.1));
        }), fog(M2, H2 * 0.5, 0.05, `130,200,195`);
      }
    }
    c2.globalCompositeOperation = N2;
    let d2 = c2.createLinearGradient(0, H2 * 0.5, 0, H2);
    d2.addColorStop(0, `rgba(4,9,11,0)`), d2.addColorStop(0.75, `rgba(4,9,11,.86)`), d2.addColorStop(1, `rgba(4,9,11,.94)`), c2.fillStyle = d2, c2.fillRect(0, H2 * 0.5, W2, H2 * 0.5);
    let f2 = c2.createLinearGradient(0, 0, 0, H2 * 0.2);
    f2.addColorStop(0, `rgba(4,9,11,.75)`), f2.addColorStop(1, `rgba(4,9,11,0)`), c2.fillStyle = f2, c2.fillRect(0, 0, W2, H2 * 0.2);
    let v2 = c2.createRadialGradient(W2 / 2, H2 * 0.42, m2 * 0.35, W2 / 2, H2 * 0.42, Math.max(W2, H2) * 0.78);
    v2.addColorStop(0, `rgba(1,5,7,0)`), v2.addColorStop(1, `rgba(1,5,7,.72)`), c2.fillStyle = v2, c2.fillRect(0, 0, W2, H2);
    let g2 = Math.max(s2 === 0 ? 1 - T2 / 1.1 : 1 - since / (s2 === 2 ? 1.1 : 0.5), 1 - left / (s2 === 3 ? 0.9 : 0.35));
    g2 > 0 && (c2.fillStyle = `rgba(4,9,11,${Math.min(1, g2)})`, c2.fillRect(0, 0, W2, H2));
  };
  return frame(), { set(e27, t2) {
    p2 = e27, dur = t2;
  }, stop() {
    dead = true, cancelAnimationFrame(raf), cv.remove();
  } };
}
