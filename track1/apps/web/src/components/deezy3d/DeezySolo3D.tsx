"use client";

import { Deezy2D } from "@/components/deezy/Deezy2D";
import type { Pose } from "@/lib/dance";
import type { DeezyDNA } from "@/protocol/messages";

type DnaLike = Pick<DeezyDNA, "shape" | "primary"> & Partial<DeezyDNA>;

interface Props {
  dna: DnaLike | null | undefined;
  pose: () => Pose;
  dim?: boolean;
  title?: string;
  className?: string;
  bg?: string;
}

/**
 * Le personnage d'un invité, seul (téléphone, profil) : sa planche animée sur le tempo.
 * Plus de 3D ici : un GLB pèse plusieurs Mo, la planche quelques centaines de Kio.
 */
export default function DeezySolo3D({ dna, pose, dim = false, title, className }: Props) {
  return (
    <Deezy2D dna={dna} pose={pose} dim={dim} className={className} title={title ?? "Ton perso"} />
  );
}
