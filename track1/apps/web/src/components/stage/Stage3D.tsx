"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { CharacterDancer } from "@/components/characters/CharacterDancer";
import { characterOf } from "@/components/characters/registry";
import { Deezy3D } from "@/components/deezy3d/Deezy3D";
import { createCharacterFx, setBeamGain } from "@/components/characters/characterFx";
import { danceLife, entrance, STILL } from "@/lib/danceLife";
import { danceOffset } from "@/lib/danceMoves";
import { DanceFloor, floorSpots, MAX_SPOTS } from "./DanceFloor";
import {
  ClubBackdrop,
  ClubLights,
  EnergyAura,
  Haze,
  LedFloor,
  MirrorBall,
  type ClubLive,
} from "@/components/club/ClubFloor";
import { createGroundState, DancerGround } from "./DancerGround";
import { brand } from "@/design/tokens";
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
  if (pg?.dropped) return 0.3;
  // pleine danse même sans accéléromètre (Safari sans HTTPS) : l'énergie ajoute un peu
  return 0.85 + 0.15 * Math.max(0, Math.min(1, pg?.energy ?? 0.35));
}

const floorLive = { beats: 0, together: 0, level: 0, u: 0 };
/** la piste en dalles 3D (la même que l'accueil) : temps et chaleur de la salle */
const clubLive: ClubLive = { beats: 0, heat: 0 };
/** démo et captures : `?aura=1` (aura de tous les persos), `?ambiance=0..100` (humeur forcée) */
const forced = (() => {
  if (typeof window === "undefined") return { aura: false, u: null as number | null };
  const q = new URLSearchParams(window.location.search);
  const a = q.get("ambiance");
  return { aura: q.get("aura") === "1", u: a != null && a !== "" ? Number(a) : null };
})();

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
    floorLive.beats = reduced ? 0.6 : live.beat.beats;
    floorLive.together = live.together;
    floorLive.level = live.level;
    floorLive.u = live.u;
    clubLive.beats = reduced ? 0.5 : live.beat.beats;
    const uMood = forced.u ?? live.u;
    clubLive.heat = Math.min(
      1,
      0.15 + 0.6 * (uMood / 100) + 0.3 * (forced.u != null ? (uMood >= 70 ? 1 : 0) : live.together),
    );
    clubLive.level = live.level;
    // les projecteurs de la piste colorent aussi les persos, davantage quand la salle danse
    setBeamGain(0.3 + 0.3 * live.together + 0.2 * live.beat.pulse);
  });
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
  const palette = ["#FF3D5A", "#FFD21F", "#22C3FF", "#FF4FB8", "#2FD47A", "#FF8A00", "#C04DFF"];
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
    const cols = ["#FFFFFF", "#FFD21F", "#22C3FF", "#FF4FB8"];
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
  const def = characterOf(guest.deezy);
  const mover = useRef<THREE.Group>(null);
  const auraRef = useRef<THREE.Group>(null);
  const spotColor = useMemo(() => new THREE.Color(def.color), [def.color]);
  // couleur de sa lumière : celle du perso, éclaircie (Nuit, très sombre, garde un liseré lisible)
  const glow = useMemo(
    () => new THREE.Color(def.color).lerp(new THREE.Color("#ffffff"), 0.35),
    [def.color],
  );
  const fx = useMemo(() => createCharacterFx(), []);
  const ground = useMemo(() => createGroundState(), []);
  const born = useRef<number | null>(null);
  // se déplace sur la piste en rythme (pas, saut sur le temps, tour) et allume la piste dessous
  useFrame(({ clock }) => {
    const g = mover.current;
    const pg = usePartyStore.getState().tick?.perGuest?.[guest.id];
    const energy = pg?.dropped ? 0.05 : (pg?.energy ?? 0.4);
    const together = live.together > 0.5;
    const o = reduced
      ? { x: 0, y: 0, z: 0, ry: 0, rz: 0 }
      : danceOffset(live.beat.beats, index, together, energy);
    // le poids du corps : écrasement à l'atterrissage, élan, inclinaison, tête et buste
    const life = reduced ? STILL : danceLife(live.beat.beats, index, together, energy);
    born.current ??= clock.elapsedTime;
    const arrive = reduced ? { scale: 1, drop: 0 } : entrance(clock.elapsedTime - born.current);
    const y = o.y + life.lift + arrive.drop;
    if (g) {
      g.position.set(o.x, y, o.z);
      g.rotation.set(life.leanX, o.ry, o.rz + life.leanZ);
      g.scale.set(life.sx * arrive.scale, life.sy * arrive.scale, life.sx * arrive.scale);
    }
    // éclairé par la Scène : liseré qui bat sur le temps, piste qui éclaire par-dessous
    dimRef.current += ((pg?.dropped ? 1 : 0) - dimRef.current) * 0.04;
    const awake = 1 - dimRef.current;
    const hit = Math.exp(-life.step * 4) * life.impact;
    fx.uniforms.uFxRim.value
      .copy(glow)
      .multiplyScalar(
        awake * (0.3 + 0.75 * live.beat.pulse * (0.4 + 0.6 * live.together) + 0.5 * live.level),
      );
    fx.uniforms.uFxFloor.value
      .copy(glow)
      .multiplyScalar(awake * (0.45 + 0.75 * hit) * (0.55 + 0.45 * (live.u / 100)));
    fx.uniforms.uFxDim.value = dimRef.current;
    auraRef.current?.position.set(o.x, 0, o.z);
    ground.x = o.x;
    ground.z = o.z;
    ground.height = y;
    ground.step = life.step;
    ground.impact = life.impact;
    ground.beat = Math.floor(live.beat.beats);
    ground.energy = energy;
    ground.presence = awake * Math.min(1, arrive.scale);
    const spot = floorSpots[index % MAX_SPOTS];
    if (spot) {
      spot.x = x + o.x;
      spot.z = z + o.z;
      spot.on = 1;
      spot.color.copy(spotColor).multiplyScalar(pg?.dropped ? 0.25 : 1);
    }
  });
  useEffect(
    () => () => {
      const spot = floorSpots[index % MAX_SPOTS];
      if (spot) spot.on = 0;
    },
    [index],
  );
  return (
    <group position={[x, 0, z]}>
      <group ref={mover}>
        {brume ? (
          <Suspense
            fallback={<Deezy3D dna={guest.deezy} pose={pose} dim={dim} lod={lod} rotationY={ry} />}
          >
            <CharacterDancer
              def={def}
              getBeats={() => brumeBeats(guest.id, index, reduced)}
              getWeight={() => brumeWeight(guest.id)}
              rotationY={ry}
              fx={fx}
            />
          </Suspense>
        ) : (
          <Deezy3D dna={guest.deezy} pose={pose} dim={dim} lod={lod} rotationY={ry} />
        )}
      </group>
      <DancerGround state={ground} color={def.color} reduced={reduced} />
      {/* aura quand l'énergie perso est haute (au-delà de 0,55) */}
      <group ref={auraRef}>
        <EnergyAura
          color={def.color}
          getBeats={() => live.beat.beats}
          getLevel={() => {
            const pg = usePartyStore.getState().tick?.perGuest?.[guest.id];
            if (forced.aura) return 1;
            if (!pg || pg.dropped || reduced) return 0;
            return Math.max(0, Math.min(1, ((pg.energy ?? 0) - 0.55) / 0.35));
          }}
        />
      </group>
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
                <CharacterDancer
                  def={characterOf(g.deezy)}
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
    const base = 8.8 + Math.max(0, n - 4) * 0.48 - live.together * 0.55;
    // orbite lente, respiration et petite poussée sur le temps : on apprécie la 3D
    const dist = reduced ? base : base * (1 + Math.sin(t * 0.09) * 0.06) - live.beat.pulse * 0.08;
    const a = reduced ? 0 : Math.sin(t * 0.1) * 0.34;
    const y = 2.5 + (reduced ? 0 : Math.sin(t * 0.13) * 0.35);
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
      <fog attach="fog" args={["#06040a", 14, 30]} />
      {/* éclairage de club : peu d'ambiance, une face chaude, des contre-jours disco */}
      <ClubLights live={clubLive} />
      <pointLight position={[-3, 3, 2.5]} intensity={4} color="#FF4FB8" distance={12} />
      <pointLight position={[3, 3, 2.5]} intensity={4} color="#22C3FF" distance={12} />
      <ClubBackdrop live={clubLive} z={-11} width={44} />
      <LedFloor live={clubLive} cols={36} rows={24} size={0.56} z0={-8.5} gain={0.7} />
      <Haze live={clubLive} count={lod === "high" ? 30 : 14} spread={10} />
      <DanceFloor live={floorLive} tiles={false} />
      <MirrorBall live={clubLive} position={[0, 4.1, -5]} radius={0.75} />
      <LightCones count={lod === "high" ? 7 : 4} />
      <BeatSparks count={lod === "high" ? 32 : 14} reduced={reduced} />
      <Crowd guests={guests} lod={lod} reduced={reduced} />
      {online.length > 0 && <OnlineCircle guests={online} lod="low" />}
      <CameraRig reduced={reduced} n={guests.length} />
      <FpsGuard onLow={onLow} onFatal={onFatal} />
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
      gl={{ antialias: lod === "high", powerPreference: "high-performance", alpha: true }}
      camera={{ position: [0, 2.6, 8.4], fov: 36, near: 0.1, far: 60 }}
      onCreated={({ gl }) => {
        gl.setClearColor(0x000000, 0);
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.1;
      }}
      aria-label="La Scène : les persos des invités dansent sur la piste"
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
