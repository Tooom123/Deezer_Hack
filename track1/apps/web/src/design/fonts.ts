import { Archivo, Bricolage_Grotesque } from "next/font/google";

/**
 * Polices de remplacement de Deezer Sans (non distribuée).
 * Pour brancher Deezer Sans / Metrify : remplacer ces deux déclarations (next/font/local)
 * en gardant les noms de variables CSS.
 */
export const displayFace = Bricolage_Grotesque({
  subsets: ["latin", "latin-ext"],
  variable: "--font-display-face",
  axes: ["wdth", "opsz"],
  display: "swap",
});

export const textFace = Archivo({
  subsets: ["latin", "latin-ext"],
  variable: "--font-text-face",
  axes: ["wdth"],
  display: "swap",
});
