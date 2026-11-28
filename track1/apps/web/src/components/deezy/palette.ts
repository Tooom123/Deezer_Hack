import { brand, genrePalette, purple, tertiary } from "@/design/tokens";
import type { DeezyDNA } from "@/protocol/messages";

export interface DeezyColors {
  body: string;
  secondary: string;
  accent: string;
  feet: string;
}

const norm = (c: string) => c.toLowerCase();

/** Palette d'un Deezy : couleur dominante choisie + couleurs des genres écoutés (tokens). */
export function deezyPalette(
  dna: Pick<DeezyDNA, "primary" | "genres"> | null | undefined,
): DeezyColors {
  const body = dna?.primary ?? brand.purple;
  const genres = dna?.genres?.length ? dna.genres : ["autre"];
  const pool = genres
    .flatMap((g) => genrePalette[g] ?? genrePalette.autre!)
    .filter((c) => norm(c) !== norm(body));
  const secondary = pool[0] ?? brand.acid;
  const accent = pool.find((c) => norm(c) !== norm(secondary)) ?? tertiary.pink;
  return {
    body,
    secondary,
    accent,
    feet: norm(body) === norm(purple[900]) ? brand.black : purple[900],
  };
}
