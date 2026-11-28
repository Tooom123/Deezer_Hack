"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Bloom, EffectComposer, Vignette } from "@react-three/postprocessing";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { BrumeDancer } from "@/components/deezy3d/BrumeDancer";
import { Deezy3D } from "@/components/deezy3d/Deezy3D";
import { brand, purple, tertiary } from "@/design/tokens";
import { stagePlayer } from "@/lib/audio/useStagePlayer";
import { choreograph, phaseOffset, UNISON_THRESHOLD } from "@/lib/choreo";
import { beatNow } from "@/lib/usePhase";
import type { GuestPublic } from "@/protocol/messages";
import { usePartyStore } from "@/store/party";

interface Props {
  guests: GuestPublic[];
  online?: GuestPublic[];
  reduced: boolean;
  onFallback: (reason: string) => void;
}

/** Valeurs partagées par image (lues une fois par frame, pas de rendu React). */
const live = { u: 0, together: 0, beat: { beats: 0, phase: 0, bar: 0, pulse: 0 }, level: 0 };

/** Personnage de la Scène : Brume (GLB) pour l'instant ; `?perso=deezy` pour les anciens Deezy. */
function useBrume(): boolean {
  return useMemo(
    () =>
      typeof window === "undefined" ||
      new URLSearchParams(window.location.search).get("perso") !== "deezy",
    [],
  );
}

/** Temps musicaux d'un danseur Brume : en phase à l'unisson, décalé selon sa synchro sinon. */
function brumeBeats(guestId: string, index: number, reduced: boolean): number {
  const s = usePartyStore.getState();
  const pg = s.tick?.perGuest?.[guestId];
  const b = reduced ? Math.floor(live.beat.beats / 4) * 4 : live.beat.beats;
  if (pg?.dropped) return b / 2; // décroché : au ralenti
  return live.together > 0.5 ? b : b + phaseOffset(pg?.sync, index);
}

/** Amplitude 0..1 : l'énergie de l'invité ; presque immobile quand il décroche. */
function brumeWeight(guestId: string): number {
  const pg = usePartyStore.getState().tick?.perGuest?.[guestId];
  if (pg?.dropped) return 0.2;
  return 0.55 + 0.45 * Math.max(0, Math.min(1, pg?.energy ?? 0.35));
}

function useLiveFrame(reduced: boolean) {
  useFrame((_, dt) => {
    const s = usePartyStore.getState();
    const u = s.tick?.u ?? 0;
    live.u += (u - live.u) * Math.min(1, dt * 2);
    const target = u >= UNISON_THRESHOLD ? 1 : 0;
    live.together += (target - live.together) * Math.min(1, dt * 1.6);
    const b = beatNow();
    live.beat = { beats: b.beats, phase: b.phase, bar: b.bar, pulse: reduced ? 0.3 : b.pulse };
    const lvl = stagePlayer()?.level() ?? 0;
    live.level += (lvl - live.level) * Math.min(1, dt * 12);
  });
}

/* ------------------------------------------------------------------ sol */
const floorVert = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const floorFrag = /* glsl */ `
  uniform float uBeats; uniform float uTogether; uniform float uLevel; uniform float uU;
  uniform vec3 uPurple; uniform vec3 uAcid; uniform vec3 uDeep;
  varying vec2 vUv;
  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    float r = length(p);
    if (r > 1.0) discard;
    // anneaux qui partent du centre à chaque temps
    float wave = fract(uBeats);
    float ring = smoothstep(0.06, 0.0, abs(r - wave * 1.05)) * (1.0 - wave);
    float ring2 = smoothstep(0.04, 0.0, abs(r - fract(uBeats - 0.5) * 1.05)) * 0.35 * uTogether;
    float glow = exp(-r * 2.2) * (0.35 + 0.5 * uU);
    vec3 col = uDeep * (1.0 - r) * 0.9 + uPurple * glow;
    col += mix(uPurple, uAcid, uTogether) * (ring * (0.35 + 0.9 * uLevel + 0.6 * uTogether) + ring2);
    // fines rainures concentriques (piste)
    float grooves = smoothstep(0.015, 0.0, abs(fract(r * 9.0) - 0.5) - 0.47) * 0.06;
    col += vec3(grooves);
    float edge = smoothstep(1.0, 0.92, r);
    gl_FragColor = vec4(col * edge, 1.0);
  }
`;

function Floor() {
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: floorVert,
        fragmentShader: floorFrag,
        uniforms: {
          uBeats: { value: 0 },
          uTogether: { value: 0 },
          uLevel: { value: 0 },
          uU: { value: 0 },
          uPurple: { value: new THREE.Color(brand.purple) },
          uAcid: { value: new THREE.Color(brand.acid) },
          uDeep: { value: new THREE.Color(purple[950]) },
        },
      }),
    [],
  );
  useFrame(() => {
    mat.uniforms.uBeats!.value = live.beat.beats;
    mat.uniforms.uTogether!.value = live.together;
    mat.uniforms.uLevel!.value = live.level;
    mat.uniforms.uU!.value = live.u / 100;
  });
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} material={mat}>
      <circleGeometry args={[7, 96]} />
    </mesh>
  );
}

/* ------------------------------------------------------- égaliseur en arc */
const EQ_COLORS = [
  brand.purple,
  brand.purple,
  purple[200],
  brand.purple,
  brand.teal,
  brand.purple,
  tertiary.pink,
  brand.purple,
  brand.acid,
];

function EqualizerRing({ count = 56, radius = 7.4 }: { count?: number; radius?: number }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const color = useMemo(() => new THREE.Color(), []);
  const spread = Math.PI * 1.15;
  const freq = useMemo(() => new Uint8Array(256), []);
  useEffect(() => {
    const m = ref.current;
    if (!m) return;
    for (let i = 0; i < count; i++) m.setColorAt(i, color.set(EQ_COLORS[i % EQ_COLORS.length]!));
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }, [count, color]);
  useFrame(() => {
    const m = ref.current;
    if (!m) return;
    const p = stagePlayer();
    if (p?.analyser) p.analyser.getByteFrequencyData(freq);
    const s = usePartyStore.getState();
    const per = Object.values(s.tick?.perGuest ?? {});
    for (let i = 0; i < count; i++) {
      const a = -spread / 2 + (spread * i) / (count - 1);
      const x = Math.sin(a) * radius;
      const z = -Math.cos(a) * radius;
      // phase : commune à l'unisson, décalée sinon
      const g = per.length ? per[i % per.length] : undefined;
      const off = live.together > 0.5 ? 0 : phaseOffset(g?.sync, i);
      const ph = (((live.beat.phase + off) % 1) + 1) % 1;
      const pulse = Math.exp(-ph * 5);
      const bin = freq[2 + ((i * 3) % 60)] ?? 0;
      const audio = p?.ready ? bin / 255 : 0.25 + 0.2 * Math.sin(i * 1.7 + live.beat.beats * 0.5);
      const energy = g?.energy ?? 0.3;
      const h =
        0.4 + 2.1 * (0.4 * audio + 0.32 * energy + 0.45 * pulse * (0.35 + 0.9 * live.together));
      dummy.position.set(x, h * 0.52, z);
      dummy.scale.set(0.17, h * 0.52, 0.17);
      dummy.rotation.set(0, -a, 0);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, count]} frustumCulled={false}>
      <sphereGeometry args={[1, 16, 12]} />
      <meshStandardMaterial
        roughness={0.35}
        emissive={brand.purple}
        emissiveIntensity={0.55}
        toneMapped={false}
      />
    </instancedMesh>
  );
}

/* ----------------------------------------------------------- projecteurs */
const coneVert = /* glsl */ `
  varying float vH; varying vec3 vN; varying vec3 vV;
  void main() {
    vH = uv.y;
    vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
    vN = normalize(normalMatrix * mat3(instanceMatrix) * normal);
    vV = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;
const coneFrag = /* glsl */ `
  uniform float uIntensity; varying float vH; varying vec3 vN; varying vec3 vV; varying vec3 vColor;
  void main() {
    float rim = pow(1.0 - abs(dot(vN, vV)), 1.2);
    float fade = smoothstep(0.0, 0.25, vH) * (0.28 + 0.72 * vH);
    float a = fade * (0.18 + 0.36 * (1.0 - rim)) * uIntensity;
    gl_FragColor = vec4(vColor * 1.35, a);
  }
`;

function LightCones({ count = 6 }: { count?: number }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const geo = useMemo(() => {
    const g = new THREE.ConeGeometry(1.1, 7, 32, 1, true);
    g.translate(0, -3.5, 0); // sommet en haut, ouverture vers le sol
    return g;
  }, []);
  const mat = useMemo(() => {
    const m = new THREE.ShaderMaterial({
      vertexShader: coneVert.replace(
        "void main() {",
        "varying vec3 vColor;\nvoid main() {\n#ifdef USE_INSTANCING_COLOR\n  vColor = instanceColor;\n#else\n  vColor = vec3(1.0);\n#endif\n",
      ),
      fragmentShader: coneFrag,
      uniforms: { uIntensity: { value: 0.6 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    return m;
  }, []);
  const palette = [brand.purple, brand.teal, brand.acid, tertiary.pink, brand.orange, brand.purple];
  useEffect(() => {
    const m = ref.current;
    if (!m) return;
    const c = new THREE.Color();
    for (let i = 0; i < count; i++) m.setColorAt(i, c.set(palette[i % palette.length]!));
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count]);
  useFrame(({ clock }) => {
    const m = ref.current;
    if (!m) return;
    const t = clock.elapsedTime;
    for (let i = 0; i < count; i++) {
      const x = -6 + (12 * i) / (count - 1);
      // libres : balayage lent ; à l'unisson : tous visent le centre de la piste
      const free = Math.sin(t * 0.5 + i * 1.3) * 0.45;
      const aim = Math.atan2(x, 6.5) * 0.85;
      const tilt = free * (1 - live.together) + aim * live.together;
      dummy.position.set(x, 6.8, -2.2);
      dummy.rotation.set(0.32, 0, tilt);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
    mat.uniforms.uIntensity!.value =
      0.55 + 0.65 * live.beat.pulse * (0.5 + live.together) + 0.5 * live.level;
  });
  return <instancedMesh ref={ref} args={[geo, mat, count]} frustumCulled={false} />;
}

/* ----------------------------------------------------- particules « beat » */
function BeatSparks({ count = 28, reduced }: { count?: number; reduced: boolean }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const seeds = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => ({
        angle: (i / count) * Math.PI * 2 + (i % 3) * 0.17,
        radius: 3.4 + ((i * 1.618) % 1) * 3.4,
        speed: 0.28 + ((i * 0.73) % 1) * 0.38,
        phase: (i * 0.37) % 1,
      })),
    [count],
  );
  useEffect(() => {
    const m = ref.current;
    if (!m) return;
    const c = new THREE.Color();
    const cols = [brand.purple, brand.acid, brand.teal, purple[200]];
    for (let i = 0; i < count; i++) m.setColorAt(i, c.set(cols[i % cols.length]!));
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }, [count]);
  useFrame(({ clock }) => {
    const m = ref.current;
    if (!m) return;
    const t = reduced ? 0 : clock.elapsedTime;
    const boost = 0.35 + 0.9 * live.together;
    for (let i = 0; i < count; i++) {
      const s = seeds[i]!;
      const progress = (t * s.speed + s.phase) % 1;
      const y = 0.25 + progress * 4.4;
      const a = s.angle + t * 0.08;
      const fade = Math.sin(Math.PI * progress);
      const sc = (0.045 + 0.045 * live.beat.pulse) * fade * boost;
      dummy.position.set(Math.sin(a) * s.radius, y, Math.cos(a) * s.radius - 0.8);
      dummy.scale.set(sc * 0.55, sc * 1.5, sc * 0.55);
      dummy.rotation.set(0, a, 0);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, count]} frustumCulled={false}>
      <sphereGeometry args={[1, 10, 8]} />
      <meshBasicMaterial transparent opacity={0.8} toneMapped={false} />
    </instancedMesh>
  );
}

/* ----------------------------------------------------- étiquette prénom 3D */
function Nameplate({ name, dropped }: { name: string; dropped: boolean }) {
  const tex = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 128;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const label = name.slice(0, 14);
      ctx.font = "800 58px system-ui, -apple-system, sans-serif";
      const w = Math.min(460, Math.max(140, ctx.measureText(label).width + 64));
      const x = (canvas.width - w) / 2;
      const y = 18;
      const h = 88;
      const r = h / 2;
      ctx.fillStyle = dropped ? "rgba(255, 103, 61, 0.24)" : "rgba(10, 5, 18, 0.72)";
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, r);
      ctx.fill();
      if (dropped) {
        ctx.strokeStyle = brand.orange;
        ctx.lineWidth = 4;
        ctx.stroke();
      }
      ctx.fillStyle = dropped ? brand.orange : "#FFFFFF";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(label, canvas.width / 2, y + h / 2 + 2);
    }
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  }, [name, dropped]);
  useEffect(() => () => tex.dispose(), [tex]);
  return (
    <sprite position={[0, -0.3, 0.55]} scale={[1.65, 0.42, 1]}>
      <spriteMaterial map={tex} transparent depthTest={false} depthWrite={false} />
    </sprite>
  );
}

/* ------------------------------------------------------------- danseurs */
function arcLayout(n: number): { x: number; z: number; ry: number }[] {
  if (n === 0) return [];
  const R = 3.2 + 0.32 * n;
  const span = Math.min(Math.PI * 0.62, 0.32 * (n - 1));
  return Array.from({ length: n }, (_, i) => {
    const a = n === 1 ? 0 : -span / 2 + (span * i) / (n - 1);
    return { x: Math.sin(a) * R, z: -Math.cos(a) * R + R - 0.4, ry: -a * 0.7 };
  });
}

function Dancer({
  guest,
  index,
  x,
  z,
  ry,
  lod,
  reduced,
}: {
  guest: GuestPublic;
  index: number;
  x: number;
  z: number;
  ry: number;
  lod: "high" | "low";
  reduced: boolean;
}) {
  const dimRef = useRef(0);
  const brume = useBrume();
  const dropped = usePartyStore((s) => !!s.tick?.perGuest?.[guest.id]?.dropped);
  const pose = useCallback(() => {
    const s = usePartyStore.getState();
    const pg = s.tick?.perGuest?.[guest.id];
    const st = live.beat;
    const beats = reduced ? Math.floor(st.beats / 4) * 4 : st.beats;
    return choreograph({
      beats,
      bar: st.bar,
      u: s.tick?.u ?? 0,
      sync: pg?.sync,
      energy: pg?.energy ?? 0.35,
      dropped: !!pg?.dropped,
      moves: s.guests[guest.id]?.deezy?.moves,
      salt: index,
    }).pose;
  }, [guest.id, index, reduced]);
  const dim = useCallback(() => {
    const isDropped = !!usePartyStore.getState().tick?.perGuest?.[guest.id]?.dropped;
    dimRef.current += ((isDropped ? 1 : 0) - dimRef.current) * 0.03;
    return dimRef.current;
  }, [guest.id]);
  return (
    <group position={[x, 0, z]}>
      {brume ? (
        <Suspense
          fallback={<Deezy3D dna={guest.deezy} pose={pose} dim={dim} lod={lod} rotationY={ry} />}
        >
          <BrumeDancer
            getBeats={() => brumeBeats(guest.id, index, reduced)}
            getWeight={() => brumeWeight(guest.id)}
            rotationY={ry}
          />
        </Suspense>
      ) : (
        <Deezy3D dna={guest.deezy} pose={pose} dim={dim} lod={lod} rotationY={ry} />
      )}
      <Nameplate name={guest.name} dropped={dropped} />
    </group>
  );
}

function Crowd({
  guests,
  lod,
  reduced,
}: {
  guests: GuestPublic[];
  lod: "high" | "low";
  reduced: boolean;
}) {
  const layout = arcLayout(guests.length);
  return (
    <>
      {guests.map((g, i) => (
        <Dancer
          key={g.id}
          guest={g}
          index={i}
          x={layout[i]!.x}
          z={layout[i]!.z}
          ry={layout[i]!.ry}
          lod={lod}
          reduced={reduced}
        />
      ))}
    </>
  );
}

/** Le cercle « en ligne » : les auditeurs de la Radio Deezy, au fond, en petit. */
function OnlineCircle({ guests, lod }: { guests: GuestPublic[]; lod: "high" | "low" }) {
  const R = 5.6;
  const brume = useBrume();
  return (
    <>
      {guests.slice(0, 12).map((g, i, arr) => {
        const a = Math.PI + ((i + 0.5) / arr.length - 0.5) * Math.PI * 0.6;
        const pose = () =>
          choreograph({
            beats: live.beat.beats,
            bar: live.beat.bar,
            u: live.u,
            sync: 0.6,
            energy: 0.4,
            dropped: false,
            moves: g.deezy?.moves,
            salt: i + 20,
          }).pose;
        return (
          <group key={g.id} position={[Math.sin(a) * R, 0.4, Math.cos(a) * R]} scale={0.5}>
            {brume ? (
              <Suspense
                fallback={
                  <Deezy3D dna={g.deezy} pose={pose} dim={() => 0} lod={lod} rotationY={0} />
                }
              >
                <BrumeDancer
                  getBeats={() => live.beat.beats + phaseOffset(0.6, i + 20)}
                  getWeight={() => 0.6}
                />
              </Suspense>
            ) : (
              <Deezy3D dna={g.deezy} pose={pose} dim={() => 0} lod={lod} rotationY={0} />
            )}
          </group>
        );
      })}
    </>
  );
}

/* --------------------------------------------------------------- caméra */
function CameraRig({ reduced, n }: { reduced: boolean; n: number }) {
  const { camera } = useThree();
  const target = useMemo(() => new THREE.Vector3(0, 1.0, 0.8), []);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const dist = 8.8 + Math.max(0, n - 4) * 0.48 - live.together * 0.55;
    const a = reduced ? 0 : Math.sin(t * 0.07) * 0.22;
    const y = 2.5 + (reduced ? 0 : Math.sin(t * 0.11) * 0.15);
    camera.position.lerp(new THREE.Vector3(Math.sin(a) * dist, y, Math.cos(a) * dist + 0.8), 0.04);
    camera.lookAt(target);
  });
  return null;
}

/* ------------------------------------------------------- surveillance FPS */
function FpsGuard({ onLow, onFatal }: { onLow: () => void; onFatal: () => void }) {
  const acc = useRef({ t: 0, frames: 0, lowFor: 0, fatalFor: 0, lowered: false });
  useFrame((_, dt) => {
    const a = acc.current;
    a.t += dt;
    a.frames += 1;
    if (a.t >= 1) {
      const fps = a.frames / a.t;
      a.lowFor = fps < 40 ? a.lowFor + a.t : 0;
      a.fatalFor = fps < 22 ? a.fatalFor + a.t : 0;
      if (a.lowFor > 3 && !a.lowered) {
        a.lowered = true;
        onLow();
      }
      if (a.fatalFor > 6) onFatal();
      a.t = 0;
      a.frames = 0;
    }
  });
  return null;
}

function Scene({
  guests,
  online,
  reduced,
  lod,
  onLow,
  onFatal,
}: Props & { online: GuestPublic[]; lod: "high" | "low"; onLow: () => void; onFatal: () => void }) {
  useLiveFrame(reduced);
  return (
    <>
      <color attach="background" args={["#000000"]} />
      <fog attach="fog" args={[purple[950], 9, 22]} />
      <hemisphereLight args={["#ffffff", purple[900], 0.8]} />
      <directionalLight position={[3, 6, 5]} intensity={1.6} />
      <pointLight position={[0, 3, 2.5]} intensity={8} color={brand.purple} distance={12} />
      <Floor />
      <EqualizerRing count={lod === "high" ? 64 : 36} />
      <LightCones count={lod === "high" ? 7 : 4} />
      <BeatSparks count={lod === "high" ? 32 : 14} reduced={reduced} />
      <Crowd guests={guests} lod={lod} reduced={reduced} />
      {online.length > 0 && <OnlineCircle guests={online} lod="low" />}
      <CameraRig reduced={reduced} n={guests.length} />
      <FpsGuard onLow={onLow} onFatal={onFatal} />
      {lod === "high" && (
        <EffectComposer multisampling={0}>
          <Bloom mipmapBlur intensity={0.9} luminanceThreshold={0.55} luminanceSmoothing={0.2} />
          <Vignette eskil={false} offset={0.25} darkness={0.75} />
        </EffectComposer>
      )}
    </>
  );
}

export function webglAvailable(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

export default function Stage3D({ guests, online = [], reduced, onFallback }: Props) {
  const [lod, setLod] = useState<"high" | "low">(() =>
    typeof window !== "undefined" &&
    (window.innerWidth < 768 || (navigator.hardwareConcurrency ?? 8) <= 4)
      ? "low"
      : "high",
  );
  return (
    <Canvas
      dpr={lod === "high" ? [1, 1.75] : [1, 1.25]}
      gl={{ antialias: lod === "high", powerPreference: "high-performance", alpha: false }}
      camera={{ position: [0, 2.6, 8.4], fov: 36, near: 0.1, far: 60 }}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.1;
      }}
      aria-label="La Scène : les Deezy des invités dansent sur la piste"
      role="img"
    >
      <Scene
        guests={guests}
        online={online}
        reduced={reduced}
        lod={lod}
        onFallback={onFallback}
        onLow={() => setLod("low")}
        onFatal={() => onFallback("images par seconde trop basses")}
      />
    </Canvas>
  );
}
