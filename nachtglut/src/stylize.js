import * as THREE from 'three';

// Lambert-Material mit drei Zutaten: gesättigte helle Texturstellen glühen von selbst,
// ein Kantenlicht hebt Figuren vom Dunkel ab, dazu Trefferblitz und Auflösen beim Tod.
export function stylize(src, look) {
  const make = () => {
    const m = new THREE.MeshLambertMaterial({ map: src.map, side: THREE.FrontSide });
    const u = {
      uGlow: { value: new THREE.Vector3(look.glow[0], look.glow[1], look.glowI) },
      uRim: { value: new THREE.Color(look.rim).multiplyScalar(look.rimI) },
      uFill: { value: look.fill || 0 },
      uFlash: { value: 0 },
      uFlashColor: { value: new THREE.Color(1, 0.75, 0.5) },
      uDissolve: { value: 0 },
      uTint: { value: new THREE.Color(0, 0, 0) },
    };
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, u);
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform vec3 uGlow, uRim, uFlashColor, uTint; uniform float uFlash, uDissolve, uFill;
          float h21(vec2 p){ p = fract(p*vec2(234.34,435.345)); p += dot(p,p+34.23); return fract(p.x*p.y); }
          float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }`)
        // Direktes Licht sanft begrenzen, damit weißes Haar neben der Glut nicht ausbrennt
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
          reflectedLight.directDiffuse /= 1.0 + 1.1 * max(reflectedLight.directDiffuse.r, max(reflectedLight.directDiffuse.g, reflectedLight.directDiffuse.b));`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          vec3 bc = diffuseColor.rgb;
          diffuseColor.rgb = min(bc, vec3(0.42) + bc * 0.12);
          float mx = max(bc.r, max(bc.g, bc.b)), mn = min(bc.r, min(bc.g, bc.b));
          float gl = smoothstep(uGlow.x, uGlow.y, (mx - mn) / (mx + 1e-4)) * smoothstep(0.12, 0.45, mx);
          totalEmissiveRadiance += diffuseColor.rgb * uFill + bc * gl * uGlow.z;
          float rim = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 2.6);
          totalEmissiveRadiance += (uRim + uTint) * rim * (0.35 + 0.65 * clamp(normal.y + 0.4, 0.0, 1.0));
          totalEmissiveRadiance += uTint * bc * 0.6 + uFlashColor * uFlash;
          if (uDissolve > 0.0) {
            float n = vn(vMapUv * 26.0) * 0.65 + vn(vMapUv * 70.0) * 0.35;
            if (n < uDissolve) discard;
            totalEmissiveRadiance += vec3(1.0, 0.42, 0.1) * (1.0 - smoothstep(0.0, 0.12, n - uDissolve)) * 2.5;
          }`);
    };
    m.customProgramCacheKey = () => 'nachtglut-stylized';
    m.userData = { u, fork: make };
    return m;
  };
  return make();
}
