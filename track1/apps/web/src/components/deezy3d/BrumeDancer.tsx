"use client";

/**
 * Brume : personnage GLB (pièces articulées, sans squelette) animé sur le tempo de la soirée.
 *
 * Le fichier contient une boucle « Brume - pas balance » de 4 s avec un rebond toutes les
 * secondes (points bas à 0,5 / 1,5 / 2,5 / 3,5 s, mesuré dans les images clés) : la boucle
 * vaut donc une mesure de 4 temps. À chaque image, la position dans la boucle est recalculée
 * depuis l'horloge de tempo (pas d'accumulation, donc pas de dérive), avec le point bas du
 * rebond pile sur chaque temps. L'énergie de l'invité règle l'amplitude (poids de l'action).
 */
import { useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import { AnimationMixer, LoopRepeat, Mesh, type Object3D } from "three";
import { brumeClipTime } from "./brumeTempo";

export const BRUME_URL = "/characters/brume.glb";
/** hauteur du modèle d'origine (bornes du GLB), pour le mettre à l'échelle des autres Deezy */
const MODEL_HEIGHT = 1.96;

export function BrumeDancer({
  getBeats,
  getWeight,
  rotationY = 0,
  height = 1.7,
}: {
  /** temps musicaux écoulés pour ce danseur (phase de groupe ou décalée) */
  getBeats: () => number;
  /** amplitude 0..1 (énergie de l'invité) */
  getWeight: () => number;
  rotationY?: number;
  height?: number;
}) {
  const { scene, animations } = useGLTF(BRUME_URL);
  // une copie par invité (sans squelette : un clone simple suffit, géométries partagées)
  const model = useMemo(() => {
    const m = scene.clone(true);
    m.traverse((o: Object3D) => {
      if (o instanceof Mesh) o.castShadow = true;
    });
    return m;
  }, [scene]);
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
    action.time = brumeClipTime(getBeats(), action.getClip().duration);
    action.setEffectiveWeight(Math.max(0, Math.min(1, getWeight())));
    mixer.update(0);
  });

  return (
    <group rotation={[0, rotationY, 0]} scale={height / MODEL_HEIGHT}>
      <primitive object={model} />
    </group>
  );
}

useGLTF.preload(BRUME_URL);
