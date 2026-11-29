"use client";

/**
 * Un personnage en 2D : sa planche d'animation (images de la vraie danse 3D), calée sur le
 * tempo. Léger (une image WebP), donc utilisé partout hors de la Scène 3D : téléphone,
 * accueil, replay, profil. Le point bas du rebond tombe sur chaque temps, comme en 3D.
 */
import { useEffect, useRef } from "react";
import { hitEnvelope } from "@/lib/beatShape";
import { beatNow } from "@/lib/usePhase";
import { useReducedMotion } from "@/lib/useReducedMotion";
import { SHEET, sheetFrame, type CharacterDef } from "./registry";

export function CharacterSprite({
  def,
  getBeats,
  className = "",
  title,
  dim = false,
  still = false,
  groove = 0.35,
}: {
  def: CharacterDef;
  /** temps écoulés (par défaut : l'horloge de tempo de la soirée, 120 BPM sinon) */
  getBeats?: () => number;
  className?: string;
  title?: string;
  dim?: boolean;
  /** image fixe (listes, vignettes) */
  still?: boolean;
  /** amplitude du groove ajouté par-dessus la planche (saut, écrasement, balancement) */
  groove?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const beatsRef = useRef(getBeats);
  beatsRef.current = getBeats;
  const frames = def.sheetBeats * SHEET.perBeat;
  const rows = Math.ceil(frames / SHEET.cols);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let raf = 0;
    let last = -1;
    const show = (i: number) => {
      if (i === last) return;
      last = i;
      const c = i % SHEET.cols;
      const r = Math.floor(i / SHEET.cols);
      el.style.backgroundPosition = `${(c / (SHEET.cols - 1)) * 100}% ${rows > 1 ? (r / (rows - 1)) * 100 : 0}%`;
    };
    if (still || reduced) {
      show(0);
      el.style.transform = "";
      return;
    }
    const loop = () => {
      const b = beatsRef.current ? beatsRef.current() : beatNow().beats;
      show(sheetFrame(b, def));
      if (groove > 0) {
        // saut qui retombe pile sur le temps, écrasement à la réception, balancement sur 2 temps
        const f = ((b % 1) + 1) % 1;
        const hop = 4 * f * (1 - f);
        const land = hitEnvelope(f, 9);
        const sway = Math.sin((Math.PI * b) / 2);
        el.style.transform =
          `translateY(${(-hop * 7 * groove).toFixed(2)}%) ` +
          `rotate(${(sway * 5 * groove).toFixed(2)}deg) ` +
          `scale(${(1 + 0.05 * land * groove).toFixed(3)}, ${(1 - 0.08 * land * groove).toFixed(3)})`;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [def, still, reduced, rows, groove]);

  return (
    <div
      ref={ref}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      className={`origin-bottom bg-no-repeat transition-[filter,opacity] duration-scene ${dim ? "opacity-50 grayscale" : ""} ${className}`}
      style={{
        aspectRatio: `${SHEET.w} / ${SHEET.h}`,
        backgroundImage: `url(${def.sheet})`,
        backgroundSize: `${SHEET.cols * 100}% ${rows * 100}%`,
      }}
    />
  );
}
