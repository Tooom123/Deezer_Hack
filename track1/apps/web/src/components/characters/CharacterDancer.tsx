"use client";

/**
 * Un personnage GLB qui danse sur le tempo de la soirée, avec SA chorégraphie : chaque perso a
 * une danse différente (lib/dances.ts), appliquée à ses articulations à chaque image (buste,
 * tête, épaules, coudes, hanches, genoux, chevilles). La pose est recalculée depuis l'horloge
 * de tempo (pas d'accumulation, donc pas de dérive). L'énergie de l'invité règle l'amplitude.
 * La taille est mesurée sur le modèle, pour que tous les persos aient la même.
 * Sur la Scène, `fx` branche le shader d'intégration (liseré, piste, projecteurs, décrochage).
 */
import { useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { Box3, Euler, Mesh, Quaternion, Vector3, type Group, type Object3D } from "three";
import { clone as cloneWithSkeleton } from "three/examples/jsm/utils/SkeletonUtils.js";
import { dancePose, type Joint } from "@/lib/dances";
import { faceAnim, faceSalt } from "@/lib/face";
import { applyCharacterFx, type CharacterFx } from "./characterFx";
import { applyClay } from "./clay";
import { applyFaceFx, createFaceUniforms } from "./faceFx";
import { CHARACTERS, type CharacterDef } from "./registry";

/** nom de l'articulation dans les fichiers (espaces devenus « _ » au chargement) */
const JOINT_NAMES: Record<Joint, string[]> = {
  buste: ["Buste"],
  tete: ["Tete et crete", "Tete nuage", "Tete"],
  epauleG: ["Epaule G"],
  epauleD: ["Epaule D"],
  coudeG: ["Coude G"],
  coudeD: ["Coude D"],
  hancheG: ["Hanche G"],
  hancheD: ["Hanche D"],
  genouG: ["Genou G"],
  genouD: ["Genou D"],
  chevilleG: ["Cheville G", "Pied G"],
  chevilleD: ["Cheville D", "Pied D"],
};

const norm = (s: string) => s.replace(/_/g, " ").trim();

interface Rig {
  joints: { joint: Joint; node: Object3D; rest: Quaternion }[];
}

export function CharacterDancer({
  def,
  getBeats,
  getWeight,
  rotationY = 0,
  height = 1.7,
  fx,
}: {
  /** Scène : éclairage du perso par la piste et les projecteurs (uniforms écrits à chaque image) */
  fx?: CharacterFx;
  def: CharacterDef;
  /** temps musicaux écoulés pour ce danseur (phase de groupe ou décalée) */
  getBeats: () => number;
  /** amplitude 0..1 (énergie de l'invité) */
  getWeight: () => number;
  rotationY?: number;
  height?: number;
}) {
  const { scene } = useGLTF(def.url);
  const body = useRef<Group>(null);
  // une copie par invité, géométries partagées. SkeletonUtils.clone rebranche les maillages à
  // squelette (pantalon de Nuit) sur les os de la copie.
  const face = useMemo(() => createFaceUniforms(), []);
  const { model, scale, lift, rig, disposeFx } = useMemo(() => {
    const m = cloneWithSkeleton(scene);
    applyClay(m, def.face?.smoothBand);
    m.traverse((o: Object3D) => {
      if (o instanceof Mesh) {
        o.castShadow = true;
        o.frustumCulled = false; // les pièces bougent : pas de disparition en bord d'image
      }
    });
    const box = new Box3().setFromObject(m);
    const size = box.getSize(new Vector3());
    const s = size.y > 0 ? height / size.y : 1;
    // articulations : objets non maillés dont le nom correspond
    const byName = new Map<string, Object3D>();
    m.traverse((o) => {
      if (!(o instanceof Mesh) && o.name) byName.set(norm(o.name), o);
    });
    const joints: Rig["joints"] = [];
    for (const [joint, names] of Object.entries(JOINT_NAMES) as [Joint, string[]][]) {
      const node = names.map((n) => byName.get(n)).find(Boolean);
      if (node) joints.push({ joint, node, rest: node.quaternion.clone() });
    }
    // le visage d'abord (yeux, bouche), puis l'éclairage de la Scène qui s'y enchaîne
    const disposeFace = def.face ? applyFaceFx(m, def.face, face, def.id) : null;
    const disposeLight = fx ? applyCharacterFx(m, fx) : null;
    const disposeFx = () => {
      disposeLight?.();
      disposeFace?.();
    };
    return { model: m, scale: s, lift: -box.min.y * s, rig: { joints }, disposeFx };
  }, [scene, height, fx, face, def.face, def.id]);
  useEffect(() => () => disposeFx(), [disposeFx]);
  const salt = useMemo(() => faceSalt(def.id), [def.id]);

  const tmp = useMemo(() => ({ e: new Euler(), q: new Quaternion() }), []);

  useFrame(() => {
    const beats = getBeats();
    const weight = Math.max(0, Math.min(1, getWeight()));
    const pose = dancePose(def.dance, beats, weight);
    const f = faceAnim(beats, salt, weight);
    face.uBlink.value = f.blink;
    face.uMouth.value = f.mouth;
    face.uSquint.value = f.squint;
    for (const { joint, node, rest } of rig.joints) {
      const r = pose.joints[joint];
      if (r) {
        tmp.e.set(r[0], r[1], r[2], "XYZ");
        node.quaternion.copy(rest).multiply(tmp.q.setFromEuler(tmp.e));
      } else node.quaternion.copy(rest);
    }
    const g = body.current;
    if (g) {
      g.position.x = (pose.bodyX ?? 0) * height;
      g.position.y = lift + pose.bodyY * height;
      g.rotation.set(0, rotationY + pose.bodyRy, pose.bodyRz);
    }
  });

  return (
    <group ref={body} rotation={[0, rotationY, 0]} position={[0, lift, 0]}>
      <group scale={scale}>
        <primitive object={model} />
      </group>
    </group>
  );
}

for (const c of CHARACTERS) useGLTF.preload(c.url);
