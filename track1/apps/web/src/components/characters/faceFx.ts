/**
 * Shader du visage : les yeux et la bouche des persos sont peints dans la texture du visage
 * (aucun os, aucune forme animable). On les anime dans le shader du matériau « Visage… » :
 *  - œil : une paupière couleur de peau descend dans l'ellipse de l'œil, avec un trait de cils ;
 *  - bouche (et yeux en croissant de Nuit) : la zone est étirée verticalement autour de son
 *    centre, la peau comble ce qui sort du dessin d'origine.
 * Les zones sont mesurées dans les textures (UV, origine en haut à gauche) : `registry.ts`.
 */
import * as THREE from "three";
import type { FaceDef } from "./registry";

export const MAX_FEATURES = 3;

export interface FaceUniforms {
  uBlink: { value: number };
  uMouth: { value: number };
  uSquint: { value: number };
}

export function createFaceUniforms(): FaceUniforms {
  return { uBlink: { value: 0 }, uMouth: { value: 1 }, uSquint: { value: 1 } };
}

const FRAG_DECL = /* glsl */ `
uniform float uBlink;
uniform float uMouth;
uniform float uSquint;
uniform vec2 uSkinUv;
uniform vec4 uFeatC[${MAX_FEATURES}];
uniform vec4 uFeatK[${MAX_FEATURES}];
uniform vec4 uFlat;
`;

// remplace <map_fragment> : même lecture de la texture, avec les UV du visage animé
const MAP_FRAGMENT = /* glsl */ `
#ifdef USE_MAP
{
  vec2 fUv = vMapUv;
  vec2 fSrc = fUv;
  float fSkin = 0.0;
  float fLash = 0.0;
  for (int i = 0; i < ${MAX_FEATURES}; i++) {
    vec4 C = uFeatC[i];
    vec4 K = uFeatK[i];
    if (K.x < 0.5) continue;
    vec2 d = fUv - C.xy;
    d.x -= floor(d.x + 0.5); // couture du visage (u = 0 / 1)
    vec2 a = vec2(cos(K.y), sin(K.y));
    vec2 b = vec2(-a.y, a.x); // « vers le bas » de l'œil
    vec2 l = vec2(dot(d, a), dot(d, b));
    if (K.x < 1.5) {
      vec2 q = l / C.zw;
      if (dot(q, q) < 1.0) {
        float t = (q.y + 1.0) * 0.5;
        float lid = uBlink * 1.05;
        if (t < lid) fSkin = 1.0;
        else if (uBlink > 0.08 && t < lid + 0.08) fLash = 1.0;
      }
    } else {
      float s = K.z > 1.5 ? uMouth : uSquint;
      vec2 q = vec2(l.x / C.z, l.y / (C.w * max(s, 1.0)));
      if (dot(q, q) < 1.0) {
        vec2 src = vec2(l.x, l.y / s);
        vec2 qs = src / C.zw;
        if (dot(qs, qs) > 1.0) fSkin = 1.0;
        else fSrc = C.xy + a * src.x + b * src.y;
      }
    }
  }
  // dérivées des UV d'origine : sinon le saut d'UV au bord des zones animées fait choisir un
  // mauvais niveau de mipmap et dessine un liseré pointillé autour des yeux et de la bouche
  vec4 sampledDiffuseColor = textureGrad(map, fSkin > 0.5 ? uSkinUv : fSrc, dFdx(vMapUv), dFdy(vMapUv));
  if (uFlat.a > 0.5) {
    // peau unie : seuls les traits clairs (yeux, bouche) gardent la texture
    float lum = dot(sampledDiffuseColor.rgb, vec3(0.3, 0.59, 0.11));
    float ink = fSkin > 0.5 ? 0.0 : smoothstep(0.5, 0.72, lum);
    sampledDiffuseColor.rgb = mix(uFlat.rgb, sampledDiffuseColor.rgb, ink);
  }
  if (fLash > 0.5) sampledDiffuseColor.rgb *= 0.3;
  diffuseColor *= sampledDiffuseColor;
}
#endif
`;

/**
 * Branche le visage animé sur le matériau du visage du modèle (copie propre à ce perso).
 * Renvoie la fonction de nettoyage, ou `null` si le modèle n'a pas de visage reconnu.
 */
export function applyFaceFx(
  model: THREE.Object3D,
  face: FaceDef,
  uniforms: FaceUniforms,
  key: string,
): (() => void) | null {
  const featC = Array.from({ length: MAX_FEATURES }, () => new THREE.Vector4());
  const featK = Array.from({ length: MAX_FEATURES }, () => new THREE.Vector4());
  face.features.slice(0, MAX_FEATURES).forEach((f, i) => {
    featC[i]!.set(f.c[0], f.c[1], f.r[0], f.r[1]);
    featK[i]!.set(f.kind === "eye" ? 1 : 2, f.angle ?? 0, f.drive === "squint" ? 1 : 2, 0);
  });
  const statics = {
    uSkinUv: { value: new THREE.Vector2(face.skin[0], face.skin[1]) },
    uFeatC: { value: featC },
    uFeatK: { value: featK },
    uFlat: {
      value: face.flat
        ? (() => {
            const c = new THREE.Color(face.flat);
            return new THREE.Vector4(c.r, c.g, c.b, 1);
          })()
        : new THREE.Vector4(0, 0, 0, 0),
    },
  };
  const made: THREE.Material[] = [];
  model.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || Array.isArray(o.material)) return;
    if (!/^Visage/i.test(o.material.name)) return;
    const m = (o.material as THREE.Material).clone();
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms, statics);
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", `#include <common>\n${FRAG_DECL}`)
        .replace("#include <map_fragment>", MAP_FRAGMENT);
    };
    m.customProgramCacheKey = () => `deezy-face-${key}`;
    o.material = m;
    made.push(m);
  });
  return made.length ? () => made.forEach((m) => m.dispose()) : null;
}
