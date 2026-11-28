"use client";

/**
 * Ce qui pose un perso sur la piste : une ombre de contact sous ses pieds, qui se resserre
 * quand il saute, et des éclats de lumière qui partent de ses appuis à chaque temps (plus
 * nombreux sur le premier temps de la mesure).
 */
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";

/** État au sol d'un danseur, écrit par la Scène à chaque image. */
export interface GroundState {
  x: number;
  z: number;
  /** hauteur des pieds au-dessus de la piste */
  height: number;
  /** 0..1 depuis le dernier appui, force de l'appui, numéro du temps */
  step: number;
  impact: number;
  beat: number;
  energy: number;
  /** 0..1 : présence (arrivée, décrochage) */
  presence: number;
}

export function createGroundState(): GroundState {
  return { x: 0, z: 0, height: 0, step: 1, impact: 0, beat: 0, energy: 0.4, presence: 1 };
}

const shadowVert = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const shadowFrag = /* glsl */ `
  uniform float uAlpha; varying vec2 vUv;
  void main() {
    float r = length(vUv - 0.5) * 2.0;
    float a = smoothstep(1.0, 0.0, r);
    gl_FragColor = vec4(0.0, 0.0, 0.0, a * a * uAlpha);
  }
`;

const SPARKS = 9;

export function DancerGround({
  state,
  color,
  reduced,
}: {
  state: GroundState;
  color: string;
  reduced: boolean;
}) {
  const shadow = useRef<THREE.Mesh>(null);
  const sparks = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const shadowMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: shadowVert,
        fragmentShader: shadowFrag,
        uniforms: { uAlpha: { value: 0.6 } },
        transparent: true,
        depthWrite: false,
      }),
    [],
  );
  const sparkColor = useMemo(
    () => new THREE.Color(color).lerp(new THREE.Color("#ffffff"), 0.45),
    [color],
  );
  useEffect(() => () => shadowMat.dispose(), [shadowMat]);

  useFrame(() => {
    const s = shadow.current;
    if (s) {
      const k = Math.max(0.45, 1 - state.height * 1.3);
      s.position.set(state.x, 0.02, state.z);
      s.scale.setScalar(k);
      shadowMat.uniforms.uAlpha!.value = 0.62 * k * state.presence;
    }
    const m = sparks.current;
    if (!m) return;
    const t = state.step;
    const force = state.impact * (0.5 + 0.5 * state.energy) * state.presence;
    for (let i = 0; i < SPARKS; i++) {
      // sur un temps faible, un éclat sur deux seulement
      const lit = state.impact > 0.8 || i % 2 === 0;
      const a = (i / SPARKS) * Math.PI * 2 + state.beat * 1.7;
      const reach = 0.28 + 0.75 * Math.sqrt(t) * (0.6 + 0.4 * ((i * 0.618) % 1));
      const size = lit && !reduced ? 0.075 * force * Math.pow(1 - t, 1.6) : 0;
      dummy.position.set(
        state.x + Math.sin(a) * reach,
        0.06 + 0.5 * force * 4 * t * (1 - t) * (0.5 + ((i * 0.37) % 1)),
        state.z + Math.cos(a) * reach,
      );
      dummy.scale.set(size * 0.6, size * 1.7, size * 0.6);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
  });

  return (
    <>
      <mesh ref={shadow} rotation={[-Math.PI / 2, 0, 0]} material={shadowMat} renderOrder={1}>
        <planeGeometry args={[1.5, 1.15]} />
      </mesh>
      <instancedMesh ref={sparks} args={[undefined, undefined, SPARKS]} frustumCulled={false}>
        <sphereGeometry args={[1, 8, 6]} />
        <meshBasicMaterial
          color={sparkColor}
          transparent
          opacity={0.9}
          toneMapped={false}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </instancedMesh>
    </>
  );
}
