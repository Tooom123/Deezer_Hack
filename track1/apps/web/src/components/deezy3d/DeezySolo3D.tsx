"use client";

import { Canvas } from "@react-three/fiber";
import { useCallback, useEffect, useState } from "react";
import * as THREE from "three";
import { Deezy2D } from "@/components/deezy/Deezy2D";
import { brand, purple } from "@/design/tokens";
import type { Pose } from "@/lib/dance";
import type { DeezyDNA } from "@/protocol/messages";
import { Deezy3D } from "./Deezy3D";

type DnaLike = Pick<DeezyDNA, "shape" | "primary"> & Partial<DeezyDNA>;

interface Props {
  dna: DnaLike | null | undefined;
  pose: () => Pose;
  dim?: boolean;
  title?: string;
  className?: string;
  bg?: string;
}

function hasWebGL(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

/** Aperçu 3D léger d'un seul Deezy (LOD téléphone, repli 2D automatique). */
export default function DeezySolo3D({ dna, pose, dim = false, title, className, bg }: Props) {
  const [ok, setOk] = useState(false);
  useEffect(() => {
    setOk(hasWebGL());
  }, []);
  const dimFn = useCallback(() => (dim ? 1 : 0), [dim]);

  if (!ok) {
    return (
      <Deezy2D
        dna={dna}
        pose={pose}
        dim={dim}
        tall
        className={className}
        title={title ?? "Deezy"}
      />
    );
  }

  return (
    <div className={className} role="img" aria-label={title ?? "Ton Deezy en 3D"}>
      <Canvas
        dpr={[1, 1.5]}
        gl={{ antialias: true, alpha: !bg, powerPreference: "default" }}
        camera={{ position: [0, 1.05, 3.25], fov: 36, near: 0.1, far: 30 }}
        onCreated={({ gl }) => {
          gl.toneMapping = THREE.ACESFilmicToneMapping;
          gl.toneMappingExposure = 1.1;
        }}
      >
        {bg && <color attach="background" args={[bg]} />}
        <hemisphereLight args={["#ffffff", purple[900], 0.9]} />
        <directionalLight position={[2.5, 4, 4]} intensity={1.5} />
        <pointLight position={[-2, 2, 2]} intensity={5} color={brand.purple} distance={9} />
        <Deezy3D dna={dna} pose={pose} dim={dimFn} lod="low" position={[0, -0.72, 0]} />
      </Canvas>
    </div>
  );
}
