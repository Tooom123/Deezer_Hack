"use client";

/**
 * Un personnage GLB (pièces articulées, parfois un squelette) qui danse sur le tempo de la soirée.
 *
 * À chaque image, la position dans la boucle est recalculée depuis l'horloge de tempo (pas
 * d'accumulation, donc pas de dérive), avec le point bas du rebond pile sur chaque temps
 * (registre : `clipBeats`, `downbeat`). L'énergie de l'invité règle l'amplitude (poids de
 * l'action). La taille est mesurée sur le modèle, pour que tous les personnages aient la même.
 */
import { useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import { AnimationMixer, Box3, LoopRepeat, Mesh, Vector3, type Object3D } from "three";
import { clone as cloneWithSkeleton } from "three/examples/jsm/utils/SkeletonUtils.js";
import { applyCharacterFx, findJoints, type CharacterFx } from "./characterFx";
import { CHARACTERS, clipTime, type CharacterDef } from "./registry";

export function CharacterDancer({
  def,
  getBeats,
  getWeight,
  rotationY = 0,
  height = 1.7,
  fx,
}: {
  /** Scène : éclairage par la piste et mouvement secondaire (tête, buste), écrits à chaque image */
  fx?: CharacterFx;
  def: CharacterDef;
  /** temps musicaux écoulés pour ce danseur (phase de groupe ou décalée) */
  getBeats: () => number;
  /** amplitude 0..1 (énergie de l'invité) */
  getWeight: () => number;
  rotationY?: number;
  height?: number;
}) {
  const { scene, animations } = useGLTF(def.url);
  // une copie par invité, géométries partagées. SkeletonUtils.clone rebranche les maillages à
  // squelette (pantalon de Nuit) sur les os de la copie : un clone simple les laisserait
  // attachés au modèle d'origine, immobile au centre de la piste.
  const { model, scale, lift, root, rest, disposeFx, head, chest } = useMemo(() => {
    const m = cloneWithSkeleton(scene);
    m.traverse((o: Object3D) => {
      if (o instanceof Mesh) {
        o.castShadow = true;
        o.frustumCulled = false; // les pièces bougent : pas de disparition en bord d'image
      }
    });
    const box = new Box3().setFromObject(m);
    const size = box.getSize(new Vector3());
    const s = size.y > 0 ? height / size.y : 1;
    // nœud racine animé (même nom que le perso) et sa position de repos, pour `lockRoot`
    const root = m.getObjectByName(def.name) ?? m.children[0] ?? null;
    const rest = root ? root.position.clone() : null;
    const disposeFx = fx ? applyCharacterFx(m, fx) : null;
    return { model: m, scale: s, lift: -box.min.y * s, root, rest, disposeFx, ...findJoints(m) };
  }, [scene, height, def.name, fx]);
  useEffect(() => () => disposeFx?.(), [disposeFx]);
  const mixer = useMemo(() => new AnimationMixer(model), [model]);
  const action = useMemo(() => {
    const clip = animations[0];
    if (!clip) return null;
    const a = mixer.clipAction(clip);
    a.setLoop(LoopRepeat, Infinity);
    a.play();
    return a;
  }, [mixer, animations]);

  useEffect(
    () => () => {
      mixer.stopAllAction();
      mixer.uncacheRoot(model);
    },
    [mixer, model],
  );

  useFrame(() => {
    if (!action) return;
    action.time = clipTime(getBeats(), action.getClip().duration, def);
    action.setEffectiveWeight(Math.max(0, Math.min(1, getWeight())));
    mixer.update(0);
    if (def.lockRoot && root && rest) {
      root.position.x = rest.x;
      root.position.z = rest.z;
    }
    // mouvement secondaire, ajouté à la pose que l'animation vient d'écrire (rien ne s'accumule)
    if (fx) {
      if (chest) chest.rotateY(fx.twist);
      if (head) {
        head.rotateY(fx.headYaw - fx.twist);
        head.rotateX(fx.headNod);
        head.rotateZ(fx.headTilt);
      }
    }
  });

  return (
    <group rotation={[0, rotationY, 0]} position={[0, lift, 0]} scale={scale}>
      <primitive object={model} />
    </group>
  );
}

for (const c of CHARACTERS) useGLTF.preload(c.url);
