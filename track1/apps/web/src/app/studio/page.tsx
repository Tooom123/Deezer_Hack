"use client";

/**
 * Studio (outil de dev) : filme un personnage GLB image par image sur fond transparent, pour
 * fabriquer sa planche d'animation 2D (public/characters/<id>.webp) : `node scripts/sprites.mjs`.
 * La planche sert partout où l'on ne charge pas la 3D (téléphone, accueil, replay, profil).
 */
import { Canvas, useThree } from "@react-three/fiber";
import { Suspense, useEffect, useState } from "react";
import * as THREE from "three";
import { CharacterDancer } from "@/components/characters/CharacterDancer";
import { CHARACTERS } from "@/components/characters/registry";

const frame = { beats: 0 };

declare global {
  interface Window {
    __studio?: { ready: boolean; render: (beats: number) => Promise<void> };
  }
}

function Driver() {
  const { gl, scene, camera, invalidate } = useThree();
  useEffect(() => {
    (window as unknown as { __dump: () => unknown }).__dump = () => {
      const out: unknown[] = [];
      scene.traverse((o) => {
        if (/Jambe|Hanche|Nuit|Basket/.test(o.name)) {
          const w = new THREE.Vector3();
          o.getWorldPosition(w);
          out.push([
            o.name,
            o.parent?.name,
            o.type,
            w
              .toArray()
              .map((v) => v.toFixed(2))
              .join(","),
          ]);
        }
      });
      return out;
    };
    window.__studio = {
      ready: true,
      render: async (beats: number) => {
        frame.beats = beats;
        invalidate();
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        gl.render(scene, camera);
      },
    };
  }, [gl, scene, camera, invalidate]);
  return null;
}

export default function Studio() {
  const [id, setId] = useState<string | null>(null);
  const [x, setX] = useState(0);
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    setId(q.get("c") ?? "brume");
    setX(Number(q.get("x") ?? 0)); // décalage latéral (vérifier que tout le perso suit)
  }, []);
  const def = CHARACTERS.find((c) => c.id === id);
  if (!def) return null;
  return (
    <main style={{ background: "transparent", width: 240, height: 300 }}>
      <Canvas
        id="studio"
        frameloop="demand"
        dpr={1}
        style={{ width: 240, height: 300 }}
        gl={{ alpha: true, antialias: true, preserveDrawingBuffer: true }}
        camera={{ position: [0, 1.05, 6.2], fov: 19, near: 0.1, far: 30 }}
        onCreated={({ gl, camera }) => {
          gl.setClearColor(0x000000, 0);
          gl.toneMapping = THREE.ACESFilmicToneMapping;
          gl.toneMappingExposure = 1.05;
          camera.lookAt(0, 0.88, 0);
        }}
      >
        <hemisphereLight args={["#ffffff", "#4E0193", 1.1]} />
        <directionalLight position={[2.5, 4, 5]} intensity={2.2} />
        <directionalLight position={[-3, 2, -2]} intensity={1.2} color="#BB73FF" />
        <Suspense fallback={null}>
          <group position={[x, 0, 0]}>
            <CharacterDancer
              def={def}
              getBeats={() => frame.beats}
              getWeight={() => 1}
              rotationY={-0.25}
            />
          </group>
          <Driver />
        </Suspense>
      </Canvas>
    </main>
  );
}
