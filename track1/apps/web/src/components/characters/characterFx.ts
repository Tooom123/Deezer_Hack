/**
 * Shader d'intégration des persos dans la Scène : ils sont éclairés par ce qui les entoure.
 *
 * Le matériau du GLB est gardé (textures, éclairage standard) et reçoit en plus :
 *  - un liseré de lumière sur la silhouette, à la couleur du perso, qui bat sur le temps ;
 *  - la lumière de la piste par-dessous : ses dalles éclairent les chaussures et le bas du
 *    corps, de moins en moins en montant ;
 *  - les projecteurs qui parcourent la piste : quand une tache passe sous un perso, il prend
 *    sa couleur (mêmes positions que le shader de la piste) ;
 *  - l'extinction du perso qui décroche (désaturé, assombri).
 */
import * as THREE from "three";

/** Taches des projecteurs sur la piste (x, z, rayon), écrites par `DanceFloor` à chaque image. */
export const stageBeams = Array.from({ length: 4 }, () => new THREE.Vector3(0, 0, 1.6));
export const stageBeamColors = Array.from({ length: 4 }, () => new THREE.Color("#ffffff"));

const shared = {
  uFxBeams: { value: stageBeams },
  uFxBeamCol: { value: stageBeamColors },
  uFxBeamGain: { value: 0.5 },
};

/** Intensité des projecteurs sur les persos (0..1), réglée par la Scène à chaque image. */
export function setBeamGain(v: number): void {
  shared.uFxBeamGain.value = v;
}

/** État d'un perso, écrit par la Scène à chaque image et lu par son shader et son squelette. */
export interface CharacterFx {
  uniforms: {
    uFxRim: { value: THREE.Color };
    uFxFloor: { value: THREE.Color };
    uFxDim: { value: number };
  };
  headNod: number;
  headYaw: number;
  headTilt: number;
  twist: number;
}

export function createCharacterFx(): CharacterFx {
  return {
    uniforms: {
      uFxRim: { value: new THREE.Color(0, 0, 0) },
      uFxFloor: { value: new THREE.Color(0, 0, 0) },
      uFxDim: { value: 0 },
    },
    headNod: 0,
    headYaw: 0,
    headTilt: 0,
    twist: 0,
  };
}

const VERT_DECL = /* glsl */ `
varying vec3 vFxW;
`;
const VERT_BODY = /* glsl */ `
{
  vec4 fxW = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    fxW = instanceMatrix * fxW;
  #endif
  vFxW = (modelMatrix * fxW).xyz;
}
`;
const FRAG_DECL = /* glsl */ `
varying vec3 vFxW;
uniform vec3 uFxRim;
uniform vec3 uFxFloor;
uniform float uFxDim;
uniform vec3 uFxBeams[4];
uniform vec3 uFxBeamCol[4];
uniform float uFxBeamGain;
`;
const FRAG_BODY = /* glsl */ `
{
  vec3 fxN = normalize(normal);
  vec3 fxV = normalize(vViewPosition);
  vec3 fxWN = inverseTransformDirection(fxN, viewMatrix);
  float fxUp = saturate(fxWN.y * 0.5 + 0.6);
  // liseré : la silhouette accroche la lumière, surtout par le haut
  float fxFres = pow(1.0 - saturate(dot(fxN, fxV)), 2.4);
  vec3 fx = uFxRim * fxFres * (0.3 + 0.7 * fxUp);
  // la piste éclaire par-dessous, de moins en moins en montant
  float fxUnder = saturate(0.5 - fxWN.y * 0.6);
  float fxLow = exp(-max(vFxW.y, 0.0) * 1.5);
  fx += (diffuseColor.rgb * 1.5 + 0.1) * uFxFloor * fxUnder * fxLow;
  // les projecteurs qui passent sur la piste
  for (int i = 0; i < 4; i++) {
    float fxR = length(vFxW.xz - uFxBeams[i].xy) / uFxBeams[i].z;
    fx += (diffuseColor.rgb + 0.06) * uFxBeamCol[i] * smoothstep(1.35, 0.15, fxR) * fxUp * uFxBeamGain;
  }
  outgoingLight += fx;
  float fxL = dot(outgoingLight, vec3(0.299, 0.587, 0.114));
  outgoingLight = mix(outgoingLight, vec3(fxL) * 0.4, uFxDim);
}
`;

/**
 * Donne à chaque maillage du modèle sa copie du matériau, branchée sur l'état du perso.
 * Renvoie la fonction de nettoyage (les textures, partagées, ne sont pas libérées).
 */
export function applyCharacterFx(model: THREE.Object3D, fx: CharacterFx): () => void {
  const made: THREE.Material[] = [];
  const patch = (src: THREE.Material): THREE.Material => {
    const m = src.clone();
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, fx.uniforms, shared);
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", `#include <common>\n${VERT_DECL}`)
        .replace("#include <project_vertex>", `#include <project_vertex>\n${VERT_BODY}`);
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", `#include <common>\n${FRAG_DECL}`)
        .replace("#include <opaque_fragment>", `${FRAG_BODY}\n#include <opaque_fragment>`);
    };
    // même programme pour tous les persos : seuls les uniforms diffèrent
    m.customProgramCacheKey = () => "deezy-character-fx";
    made.push(m);
    return m;
  };
  model.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    o.material = Array.isArray(o.material) ? o.material.map(patch) : patch(o.material);
  });
  return () => made.forEach((m) => m.dispose());
}

/** Nœuds articulés utiles au mouvement secondaire (mêmes noms dans les cinq fichiers). */
export function findJoints(model: THREE.Object3D): {
  head: THREE.Object3D | null;
  chest: THREE.Object3D | null;
} {
  let head: THREE.Object3D | null = null;
  let chest: THREE.Object3D | null = null;
  model.traverse((o) => {
    // les noms passent par le nettoyage de three : « Tete nuage » devient « Tete_nuage »
    if (!head && /^Tete/i.test(o.name)) head = o;
    if (!chest && /^Buste$/i.test(o.name)) chest = o;
  });
  return { head, chest };
}
