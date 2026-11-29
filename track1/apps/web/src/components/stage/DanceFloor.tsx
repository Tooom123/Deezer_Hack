"use client";

/**
 * La piste de danse en lumière (shader) : des dalles LED dont le motif change à chaque
 * mesure (damier qui alterne à chaque temps, anneau qui part du centre, paillettes, balayage),
 * des taches de projecteurs qui parcourent la piste, et un halo de la couleur de chaque perso
 * sous ses pieds. Tout bat sur le temps ; plus la salle danse, plus la piste s'allume.
 * Lumière ajoutée sans toucher à l'alpha du canevas : le décor DOM reste visible dessous.
 */
import { useFrame } from "@react-three/fiber";
import { useMemo } from "react";
import * as THREE from "three";
import { stageBeamColors, stageBeams } from "@/components/characters/characterFx";
import { brand } from "@/design/tokens";

export const MAX_SPOTS = 12;

/** Positions et couleurs des persos sur la piste, écrites par chaque danseur à chaque image. */
export const floorSpots = Array.from({ length: MAX_SPOTS }, () => ({
  x: 0,
  z: 0,
  on: 0,
  color: new THREE.Color(brand.purple),
}));

export interface FloorLive {
  beats: number;
  together: number;
  level: number;
  u: number;
}

const vert = /* glsl */ `
  varying vec3 vW;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

const frag = /* glsl */ `
  #define SPOTS ${MAX_SPOTS}
  uniform float uBeats; uniform float uTogether; uniform float uLevel; uniform float uU; uniform float uTiles;
  uniform vec3 uPal[4];
  uniform vec4 uSpots[SPOTS];
  uniform vec3 uSpotCol[SPOTS];
  uniform vec3 uBeams[4];
  uniform vec3 uBeamCol[4];
  varying vec3 vW;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

  void main() {
    vec2 p = vW.xz;
    float tile = 0.8;
    vec2 cell = floor(p / tile);
    vec2 f = fract(p / tile);
    // joints entre les dalles
    float edge = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y));
    float inside = smoothstep(0.02, 0.09, edge);
    float beat = floor(uBeats);
    float ph = fract(uBeats);
    float pulse = exp(-ph * 4.0);
    float mode = mod(floor(uBeats / 4.0), 4.0);
    vec2 c = (cell + 0.5) * tile;
    float d = length(c);
    float on;
    if (mode < 0.5) on = mod(cell.x + cell.y + beat, 2.0);                  // damier
    else if (mode < 1.5) on = smoothstep(0.9, 0.0, abs(d - ph * 8.0));       // anneau
    else if (mode < 2.5) on = step(0.7, hash(cell + beat * 0.37));           // paillettes
    else on = smoothstep(1.2, 0.0, abs(c.x - (ph * 2.0 - 1.0) * 9.0));      // balayage
    float pick = hash(cell * 1.7);
    vec3 tileCol = pick < 0.25 ? uPal[0] : pick < 0.5 ? uPal[1] : pick < 0.75 ? uPal[2] : uPal[3];
    float bright = 0.3 + 0.45 * uU + 0.35 * uTogether + 0.25 * uLevel;
    vec3 col = tileCol * on * (0.35 + 0.65 * pulse) * bright * inside * uTiles;
    // dalle éteinte : un léger reflet blanc, pour voir la piste même au calme
    col += vec3(0.035) * inside * uTiles;
    // taches des projecteurs qui parcourent la piste
    for (int i = 0; i < 4; i++) {
      float r = length(p - uBeams[i].xy) / uBeams[i].z;
      col += uBeamCol[i] * smoothstep(1.0, 0.2, r) * (0.22 + 0.18 * pulse) * (0.6 + uTogether);
    }
    // halo de couleur sous chaque perso, qui bat sur le temps
    for (int i = 0; i < SPOTS; i++) {
      if (uSpots[i].w < 0.5) continue;
      float r = length(p - uSpots[i].xy) / uSpots[i].z;
      col += uSpotCol[i] * exp(-r * r * 2.6) * (0.35 + 0.65 * pulse);
      // anneau qui s'ouvre sous ses pieds à chaque temps
      col += uSpotCol[i] * smoothstep(0.08, 0.0, abs(r - ph * 1.4)) * (1.0 - ph) * 0.6;
    }
    float fade = smoothstep(10.0, 4.5, length(p * vec2(0.75, 1.15)));
    gl_FragColor = vec4(col * fade, 1.0);
  }
`;

/**
 * `tiles={false}` : seulement les taches des projecteurs et les halos sous les persos, par-dessus
 * la piste en dalles 3D (components/club/ClubFloor.tsx).
 */
export function DanceFloor({ live, tiles = true }: { live: FloorLive; tiles?: boolean }) {
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: vert,
        fragmentShader: frag,
        uniforms: {
          uBeats: { value: 0 },
          uTogether: { value: 0 },
          uLevel: { value: 0 },
          uU: { value: 0 },
          uTiles: { value: tiles ? 1 : 0 },
          uPal: {
            // dalles disco : rouge, jaune, vert, bleu (comme une vraie piste des années 70)
            value: ["#FF3D5A", "#FFD21F", "#2FD47A", "#22C3FF"].map((c) => new THREE.Color(c)),
          },
          uSpots: {
            value: Array.from({ length: MAX_SPOTS }, () => new THREE.Vector4(0, 0, 0.9, 0)),
          },
          uSpotCol: { value: floorSpots.map((s) => s.color) },
          // taches partagées avec le shader des persos : ils prennent la couleur du projecteur
          uBeams: { value: stageBeams },
          uBeamCol: {
            // palette disco, partagée avec le shader des persos (ils prennent la couleur du projecteur)
            value: ["#FF4FB8", "#22C3FF", "#FF8A00", "#C04DFF"].map((c, i) =>
              stageBeamColors[i]!.set(c),
            ),
          },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.CustomBlending,
        blendEquation: THREE.AddEquation,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneFactor,
        blendSrcAlpha: THREE.ZeroFactor,
        blendDstAlpha: THREE.OneFactor,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  useFrame(({ clock }) => {
    const u = mat.uniforms;
    u.uTiles!.value = tiles ? 1 : 0;
    u.uBeats!.value = live.beats;
    u.uTogether!.value = live.together;
    u.uLevel!.value = live.level;
    u.uU!.value = live.u / 100;
    const spots = u.uSpots!.value as THREE.Vector4[];
    floorSpots.forEach((s, i) => spots[i]!.set(s.x, s.z, 0.85, s.on));
    // projecteurs : trajectoires en huit, plus rapides quand la salle danse
    const t = clock.elapsedTime * (0.35 + 0.4 * live.together);
    const beams = u.uBeams!.value as THREE.Vector3[];
    beams.forEach((b, i) => {
      const k = i * 1.7;
      b.set(
        Math.sin(t + k) * 5.2,
        Math.sin(2 * (t + k)) * 1.8 + 0.6,
        1.4 + 0.3 * Math.sin(t * 2 + k),
      );
    });
  });
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.005, 0.5]} material={mat}>
      <planeGeometry args={[22, 14]} />
    </mesh>
  );
}
