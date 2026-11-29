"use client";

/**
 * La piste disco de l'accueil (et de l'accueil de la Scène) en vraie 3D : les persos GLB
 * dansent chacun leur chorégraphie, répartis en quinconce sur la piste (deux rangs, ceux de
 * devant plus grands par la perspective), avec une ombre de contact sous les pieds, un liseré
 * de lumière à leur couleur et la lumière des dalles par-dessous. Ils se déplacent un peu
 * sur la piste en rythme. Canevas transparent : le fond (faisceaux) reste en DOM derrière.
 */
import { ContactShadows } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Suspense, useMemo, useRef } from "react";
import * as THREE from "three";
import { CharacterDancer } from "@/components/characters/CharacterDancer";
import { createCharacterFx } from "@/components/characters/characterFx";
import { CHARACTERS, type CharacterId } from "@/components/characters/registry";
import { danceLife, STILL } from "@/lib/danceLife";
import { danceOffset } from "@/lib/danceMoves";
import { beatNow } from "@/lib/usePhase";
import {
  Beams,
  ClubBackdrop,
  ClubLights,
  Haze,
  LedFloor,
  MirrorBall,
  type ClubLive,
} from "./ClubFloor";

/** Placements en quinconce : (x, z), de gauche à droite. */
function troupeLayout(n: number, narrow: boolean): [number, number][] {
  if (n === 1) return [[0, 0]];
  if (narrow) {
    // portrait : trois derrière, deux devant
    const pts: [number, number][] = [
      [-1.25, -1.9],
      [-0.65, 0.9],
      [0, -2.8],
      [0.7, 1.0],
      [1.3, -1.6],
    ];
    return pts.slice(0, n);
  }
  const pts: [number, number][] = [
    [-3.7, -1.3],
    [-1.5, 0.9],
    [0.2, -2.4],
    [1.9, 0.8],
    [3.8, -1.5],
  ];
  return pts.slice(0, n);
}

let blobTex: THREE.Texture | null = null;
/** Dégradé radial (noir au centre, transparent au bord) : l'ombre douce sous les pieds. */
function blobTexture(): THREE.Texture {
  if (blobTex) return blobTex;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.55, "rgba(255,255,255,0.55)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  blobTex = new THREE.CanvasTexture(c);
  return blobTex;
}

function Dancer({
  id,
  x,
  z,
  index,
  reduced,
}: {
  id: CharacterId;
  x: number;
  z: number;
  index: number;
  reduced: boolean;
}) {
  const def = CHARACTERS.find((c) => c.id === id) ?? CHARACTERS[0]!;
  const mover = useRef<THREE.Group>(null);
  const blob = useRef<THREE.Mesh>(null);
  const fx = useMemo(() => createCharacterFx(), []);
  const glow = useMemo(
    () => new THREE.Color(def.color).lerp(new THREE.Color("#ffffff"), 0.35),
    [def.color],
  );
  const floor = useMemo(() => new THREE.Color("#ff7ad9"), []);
  // chacun un peu décalé : la troupe ne bouge pas comme un seul bloc
  const offset = (index * 0.37) % 1;
  useFrame(() => {
    const b = reduced ? 0 : beatNow().beats;
    const o = reduced
      ? { x: 0, y: 0, z: 0, ry: 0, rz: 0 }
      : danceOffset(b + offset, index, false, 0.55);
    const life = reduced ? STILL : danceLife(b + offset, index, false, 0.6);
    const g = mover.current;
    if (g) {
      g.position.set(o.x * 0.6, o.y + life.lift, o.z * 0.5);
      g.rotation.set(life.leanX, o.ry * 0.5 + -x * 0.06, o.rz + life.leanZ);
      g.scale.set(life.sx, life.sy, life.sx);
    }
    const sh = blob.current;
    if (sh) {
      // ombre au sol : plus petite et plus claire quand le perso saute
      const h = o.y + life.lift;
      sh.position.set(o.x * 0.6, 0.012, o.z * 0.5);
      sh.scale.setScalar(1 - Math.min(0.35, h * 1.2));
      (sh.material as THREE.MeshBasicMaterial).opacity = 0.75 - Math.min(0.4, h * 1.5);
    }
    const pulse = reduced ? 0.3 : Math.exp(-(b % 1) * 4);
    fx.uniforms.uFxRim.value.copy(glow).multiplyScalar(0.35 + 0.7 * pulse);
    fx.uniforms.uFxFloor.value.copy(floor).multiplyScalar(0.35 + 0.4 * pulse);
  });
  return (
    <group position={[x, 0, z]}>
      <mesh ref={blob} rotation={[-Math.PI / 2, 0, 0]} renderOrder={1}>
        <circleGeometry args={[0.62, 32]} />
        <meshBasicMaterial map={blobTexture()} transparent depthWrite={false} color="#000000" />
      </mesh>
      <group ref={mover}>
        <CharacterDancer
          def={def}
          getBeats={() => (reduced ? 0 : beatNow().beats + offset * 0.5)}
          getWeight={() => 0.9}
          rotationY={-x * 0.07}
          fx={fx}
        />
      </group>
    </group>
  );
}

function Rig({ framing }: { framing: "troupe" | "solo" }) {
  const { camera, size, scene } = useThree();
  const narrowView = size.width / Math.max(1, size.height) < 0.8;
  // en portrait, on vise plus haut : la piste descend et remplit le bas de l'écran
  const target = useMemo(
    () =>
      framing === "solo"
        ? new THREE.Vector3(0, 0.95, 0)
        : new THREE.Vector3(0, narrowView ? 1.7 : 0.9, -0.4),
    [framing, narrowView],
  );
  useFrame(({ clock }) => {
    const aspect = size.width / Math.max(1, size.height);
    // assez de recul pour que toute la troupe tienne dans la largeur
    const narrow = aspect < 0.8;
    const base = framing === "solo" ? 5.2 : narrow ? 7.4 : 8.4;
    const dist =
      framing === "solo"
        ? base / Math.min(1, aspect / 0.7)
        : base / Math.min(1, aspect / (narrow ? 0.78 : 1.5));
    if (scene.fog instanceof THREE.Fog) {
      scene.fog.near = dist + 1;
      scene.fog.far = dist + 16;
    }
    // la caméra tourne doucement autour de la piste et respire : on sent la profondeur
    const t = clock.elapsedTime;
    const a = Math.sin(t * 0.11) * (framing === "solo" ? 0.32 : 0.2);
    const y = (framing === "solo" ? 1.7 : 2.5) + Math.sin(t * 0.17) * 0.22;
    const d = dist * (1 + Math.sin(t * 0.07) * 0.05);
    camera.position.set(Math.sin(a) * d, y, Math.cos(a) * d);
    camera.lookAt(target);
  });
  return null;
}

function Scene({
  ids,
  framing,
  reduced,
  ball,
}: {
  ids: CharacterId[];
  framing: "troupe" | "solo";
  reduced: boolean;
  ball: boolean;
}) {
  const live = useRef<ClubLive>({ beats: 0, heat: 0.5 }).current;
  const size = useThree((s) => s.size);
  useFrame(() => {
    live.beats = reduced ? 0.5 : beatNow().beats;
    // accueil : l'humeur passe lentement du calme au feu et revient, pour montrer la palette
    live.heat = 0.5 + 0.35 * Math.sin(performance.now() / 9000);
  });
  const layout = troupeLayout(ids.length, size.width / Math.max(1, size.height) < 0.8);
  return (
    <>
      <fog attach="fog" args={["#0a0612", 9, 24]} />
      <ClubLights live={live} />
      <pointLight position={[-3, 2.5, 3]} intensity={3} color="#C04DFF" distance={10} />
      <pointLight position={[3, 2.5, 3]} intensity={3} color="#22C3FF" distance={10} />
      <ClubBackdrop
        live={live}
        z={framing === "solo" ? -8 : -11}
        width={framing === "solo" ? 24 : 40}
      />
      <LedFloor live={live} z0={framing === "solo" ? -6 : -7.5} />
      <Beams
        live={live}
        count={framing === "solo" ? 3 : 6}
        width={framing === "solo" ? 5 : 13}
        z={-4}
      />
      <Haze
        live={live}
        count={framing === "solo" ? 14 : 26}
        spread={framing === "solo" ? 4.5 : 9}
      />
      {ball && <MirrorBall live={live} position={[4.3, 2.85, -5]} radius={0.58} />}
      <ContactShadows
        position={[0, 0.01, 0]}
        scale={framing === "solo" ? 6 : 14}
        far={3}
        blur={2}
        opacity={1}
        resolution={512}
        color="#000000"
      />
      <Suspense fallback={null}>
        {ids.map((id, i) => (
          <Dancer
            key={id}
            id={id}
            x={layout[i]![0]}
            z={layout[i]![1]}
            index={i}
            reduced={reduced}
          />
        ))}
      </Suspense>
      <Rig framing={framing} />
    </>
  );
}

export default function ClubScene3D({
  ids = CHARACTERS.map((c) => c.id),
  framing = "troupe",
  reduced = false,
  ball = true,
  className = "",
}: {
  ids?: CharacterId[];
  framing?: "troupe" | "solo";
  reduced?: boolean;
  ball?: boolean;
  className?: string;
}) {
  return (
    <Canvas
      className={className}
      dpr={[1, 1.75]}
      gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
      camera={{ position: [0, 3, 10], fov: 34, near: 0.1, far: 60 }}
      onCreated={({ gl }) => {
        gl.setClearColor(0x000000, 0);
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.15;
      }}
      aria-hidden
    >
      <Scene ids={ids} framing={framing} reduced={reduced} ball={ball} />
    </Canvas>
  );
}
