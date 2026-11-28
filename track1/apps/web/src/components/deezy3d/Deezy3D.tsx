"use client";

import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { brand, purple } from "@/design/tokens";
import type { Pose } from "@/lib/dance";
import type { DeezyDNA } from "@/protocol/messages";
import { deezyPalette } from "@/components/deezy/palette";
import { BODY_H, bodyGeometry, ovalGeometry, radiusAt, shared, type ShapeId } from "./geometry";

type DnaLike = Pick<DeezyDNA, "shape" | "primary"> & Partial<DeezyDNA>;

export interface Deezy3DProps {
  dna: DnaLike | null | undefined;
  /** pose courante (appelée à chaque image) */
  pose: () => Pose;
  /** 0..1 : désaturation (invité qui décroche) */
  dim: () => number;
  lod?: "high" | "low";
  position?: [number, number, number];
  rotationY?: number;
  scale?: number;
}

const GREY = new THREE.Color("#5b5566");

function makeMaterial(
  color: string,
  lod: "high" | "low",
): THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial {
  if (lod === "low")
    return new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0 });
  return new THREE.MeshPhysicalMaterial({
    color,
    roughness: 0.32,
    metalness: 0,
    clearcoat: 0.9,
    clearcoatRoughness: 0.18,
    sheen: 0.6,
    sheenColor: new THREE.Color("#ffffff"),
    sheenRoughness: 0.5,
  });
}

/** Un Deezy procédural : corps de révolution, ventre, yeux qui clignent, bras et pieds en ovals. */
export function Deezy3D({
  dna,
  pose,
  dim,
  lod = "high",
  position,
  rotationY = 0,
  scale = 1,
}: Deezy3DProps) {
  const shape = (dna?.shape ?? "bulle") as ShapeId;
  const roundness = dna?.roundness ?? 0.7;
  const height = dna?.height ?? 1;
  const colors = deezyPalette(dna);
  const acc = useMemo(() => new Set(dna?.accessories ?? []), [dna?.accessories]);

  const root = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const head = useRef<THREE.Group>(null);
  const armL = useRef<THREE.Group>(null);
  const armR = useRef<THREE.Group>(null);
  const eyes = useRef<THREE.Group>(null);
  const blink = useRef({ next: 1 + Math.random() * 3, t: -1 });

  const mats = useMemo(() => {
    const m = {
      body: makeMaterial(colors.body, lod),
      second: makeMaterial(colors.secondary, lod),
      accent: makeMaterial(colors.accent, lod),
      feet: new THREE.MeshStandardMaterial({ color: colors.feet, roughness: 0.6 }),
      white: new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.2 }),
      black: new THREE.MeshStandardMaterial({ color: "#050208", roughness: 0.15 }),
      acid: new THREE.MeshStandardMaterial({
        color: brand.acid,
        roughness: 0.3,
        emissive: brand.acid,
        emissiveIntensity: 0.25,
      }),
      teal: new THREE.MeshStandardMaterial({ color: brand.teal, roughness: 0.35 }),
      cap: new THREE.MeshStandardMaterial({ color: purple[700], roughness: 0.5 }),
      blush: new THREE.MeshStandardMaterial({
        color: "#FF7EB6",
        roughness: 0.75,
        transparent: true,
        opacity: 0.65,
      }),
    };
    return {
      ...m,
      base: {
        body: m.body.color.clone(),
        second: m.second.color.clone(),
        accent: m.accent.color.clone(),
      },
    };
  }, [colors.body, colors.secondary, colors.accent, colors.feet, lod]);

  const g = useMemo(() => {
    const yEye = BODY_H * (shape === "goutte" ? 0.56 : 0.65);
    const rEye = radiusAt(shape, yEye, roundness);
    const ySmile = yEye - (shape === "goutte" ? 0.095 : 0.135);
    const rSmile = radiusAt(shape, ySmile, roundness);
    const yBlush = yEye - (shape === "goutte" ? 0.13 : 0.165);
    const rBlush = radiusAt(shape, yBlush, roundness);
    const yBelly = BODY_H * (shape === "goutte" ? 0.28 : 0.34);
    const rBelly = radiusAt(shape, yBelly, roundness);
    const yArm = BODY_H * (shape === "goutte" ? 0.44 : 0.48);
    const rArm = radiusAt(shape, yArm, roundness);
    const rBase = radiusAt(shape, BODY_H * 0.14, roundness);
    const yTop = shape === "goutte" ? BODY_H * 0.94 : BODY_H * 0.97;
    return { yEye, rEye, ySmile, rSmile, yBlush, rBlush, yBelly, rBelly, yArm, rArm, rBase, yTop };
  }, [shape, roundness]);

  const geo = useMemo(
    () => ({
      body: bodyGeometry(shape, roundness, lod),
      oval: ovalGeometry(lod),
      crown: shared("crown", () => new THREE.CylinderGeometry(0.22, 0.26, 0.16, 5, 1, true)),
      spike: shared("spike", () => new THREE.ConeGeometry(0.06, 0.16, 6)),
      band: shared("band", () => new THREE.TorusGeometry(0.5, 0.05, 10, 32, Math.PI)),
      star: shared("star", () => new THREE.OctahedronGeometry(0.12)),
      smile: shared("smile", () => new THREE.TorusGeometry(0.11, 0.022, 8, 18, Math.PI * 0.78)),
    }),
    [shape, roundness, lod],
  );

  useFrame((state, delta) => {
    const p = pose();
    const d = Math.max(0, Math.min(1, dim()));
    if (root.current) root.current.position.y = Math.max(-0.35, p.y) * 0.9;
    if (body.current) {
      body.current.rotation.z = p.tilt;
      body.current.rotation.y = p.turn;
      const sx = 2 - p.squash;
      body.current.scale.set(sx, p.squash * height, sx);
    }
    if (head.current) head.current.rotation.x = p.nod * 0.6;
    if (armL.current) armL.current.rotation.z = -p.armL;
    if (armR.current) armR.current.rotation.z = p.armR;
    // clignement
    const b = blink.current;
    const t = state.clock.elapsedTime;
    let open = 1;
    if (b.t < 0 && t > b.next) b.t = t;
    if (b.t >= 0) {
      const k = (t - b.t) / 0.14;
      open = k < 1 ? Math.abs(1 - 2 * k) : 1;
      if (k >= 1) {
        b.t = -1;
        b.next = t + 2 + Math.random() * 3.5;
      }
    }
    if (eyes.current) eyes.current.scale.y = Math.max(0.08, open) * (d > 0.6 ? 0.55 : 1);
    // désaturation douce (décrochage)
    mats.body.color.copy(mats.base.body).lerp(GREY, d * 0.75);
    mats.second.color.copy(mats.base.second).lerp(GREY, d * 0.75);
    mats.accent.color.copy(mats.base.accent).lerp(GREY, d * 0.75);
    void delta;
  });

  const eyeX = g.rEye * 0.42;
  const eyeZ = g.rEye * 0.86;
  const eyeStyle = dna?.eye ?? "rond";
  const eyeScale: [number, number, number] =
    eyeStyle === "amande" ? [0.16, 0.12, 0.1] : [0.13, 0.17, 0.1];

  return (
    <group position={position} rotation={[0, rotationY, 0]} scale={scale}>
      {/* ombre de contact */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.005, 0]}>
        <circleGeometry args={[g.rBase * 1.3, 24]} />
        <meshBasicMaterial color="#000" transparent opacity={0.45} depthWrite={false} />
      </mesh>
      <group ref={root}>
        {/* pieds */}
        <mesh
          geometry={geo.oval}
          material={mats.feet}
          position={[-g.rBase * 0.5, 0.06, 0.08]}
          scale={[0.2, 0.09, 0.26]}
        />
        <mesh
          geometry={geo.oval}
          material={mats.feet}
          position={[g.rBase * 0.5, 0.06, 0.08]}
          scale={[0.2, 0.09, 0.26]}
        />
        <group ref={body} position={[0, 0.08, 0]}>
          <mesh geometry={geo.body} material={mats.body} castShadow={lod === "high"} />
          {/* ventre : un beat de la couleur du genre, posé proprement devant le torse */}
          <mesh
            geometry={geo.oval}
            material={mats.second}
            position={[0, g.yBelly, g.rBelly * 0.94]}
            scale={[g.rBelly * 0.42, BODY_H * 0.16, 0.11]}
          />
          {/* bras */}
          <group ref={armL} position={[-g.rArm * 0.92, g.yArm, 0]}>
            <mesh
              geometry={geo.oval}
              material={mats.second}
              position={[-0.05, -0.24, 0]}
              scale={[0.1, 0.26, 0.1]}
            />
          </group>
          <group ref={armR} position={[g.rArm * 0.92, g.yArm, 0]}>
            <mesh
              geometry={geo.oval}
              material={mats.second}
              position={[0.05, -0.24, 0]}
              scale={[0.1, 0.26, 0.1]}
            />
            {acc.has("micro") && (
              <mesh
                geometry={geo.oval}
                material={mats.teal}
                position={[0.06, -0.52, 0.05]}
                scale={[0.07, 0.1, 0.07]}
              />
            )}
          </group>
          <group ref={head}>
            <group ref={eyes} position={[0, g.yEye, 0]}>
              {[-1, 1].map((s) => (
                <group key={s} position={[s * eyeX, 0, eyeZ]}>
                  <mesh geometry={geo.oval} material={mats.white} scale={eyeScale} />
                  <mesh
                    geometry={geo.oval}
                    material={mats.black}
                    position={[0.01 * s, 0.008, 0.072]}
                    scale={[eyeScale[0] * 0.54, eyeScale[1] * 0.56, 0.05]}
                  />
                  {/* double reflet pétillant */}
                  <mesh
                    geometry={geo.oval}
                    material={mats.white}
                    position={[0.032, 0.042, 0.114]}
                    scale={[0.028, 0.028, 0.012]}
                  />
                  <mesh
                    geometry={geo.oval}
                    material={mats.white}
                    position={[-0.022, -0.024, 0.112]}
                    scale={[0.013, 0.013, 0.01]}
                  />
                  {eyeStyle === "endormi" && (
                    <mesh
                      geometry={geo.oval}
                      material={mats.body}
                      position={[0, eyeScale[1] * 0.74, 0.025]}
                      scale={[eyeScale[0] * 1.02, eyeScale[1] * 0.3, 0.1]}
                    />
                  )}
                </group>
              ))}
            </group>
            {/* petit sourire joyeux posé juste à la surface du corps quelle que soit la forme */}
            <mesh
              geometry={geo.smile}
              material={mats.black}
              position={[0, g.ySmile, g.rSmile * (shape === "goutte" ? 1.04 : 1.01)]}
              rotation={[0, 0, Math.PI * 1.11]}
            />
            {/* joues roses (blush) plus basses et plus larges */}
            {[-1, 1].map((s) => (
              <mesh
                key={s}
                geometry={geo.oval}
                material={mats.blush}
                position={[s * g.rBlush * 0.56, g.yBlush, g.rBlush * 0.84]}
                scale={[0.095, 0.048, 0.028]}
              />
            ))}
            {acc.has("casque") && (
              <group position={[0, g.yEye + 0.05, 0]}>
                <mesh
                  geometry={geo.band}
                  material={mats.teal}
                  scale={[g.rEye * 1.95, g.rEye * 1.6, 1]}
                />
                {[-1, 1].map((s) => (
                  <mesh
                    key={s}
                    geometry={geo.oval}
                    material={mats.teal}
                    position={[s * g.rEye * 0.98, -0.05, 0]}
                    scale={[0.07, 0.15, 0.13]}
                  />
                ))}
              </group>
            )}
            {acc.has("couronne") && (
              <group position={[0, g.yTop + 0.06, 0]}>
                <mesh geometry={geo.crown} material={mats.acid} />
                {Array.from({ length: 5 }, (_, i) => (
                  <mesh
                    key={i}
                    geometry={geo.spike}
                    material={mats.acid}
                    position={[
                      Math.cos((i / 5) * Math.PI * 2) * 0.24,
                      0.14,
                      Math.sin((i / 5) * Math.PI * 2) * 0.24,
                    ]}
                  />
                ))}
              </group>
            )}
            {acc.has("casquette") && (
              <group position={[0, g.yTop - 0.06, 0]}>
                <mesh
                  geometry={geo.oval}
                  material={mats.cap}
                  scale={[g.rEye * 0.9, 0.16, g.rEye * 0.9]}
                />
                <mesh
                  geometry={geo.oval}
                  material={mats.cap}
                  position={[0, -0.02, g.rEye * 0.7]}
                  scale={[0.22, 0.03, 0.2]}
                />
              </group>
            )}
            {acc.has("lunettes") && (
              <group position={[0, g.yEye, eyeZ + 0.06]}>
                {[-1, 1].map((s) => (
                  <mesh
                    key={s}
                    geometry={geo.oval}
                    material={mats.black}
                    position={[s * eyeX, 0, 0]}
                    scale={[0.17, 0.13, 0.04]}
                  />
                ))}
              </group>
            )}
          </group>
        </group>
        {acc.has("etoile") && (
          <mesh
            geometry={geo.star}
            material={mats.acid}
            position={[g.rArm + 0.25, BODY_H + 0.25, 0]}
          />
        )}
      </group>
    </group>
  );
}
