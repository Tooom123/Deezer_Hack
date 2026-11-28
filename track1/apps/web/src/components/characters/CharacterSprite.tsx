"use client";

/**
 * Un personnage en 2D : sa planche d'animation (images de la vraie danse 3D), calée sur le
 * tempo. Léger (une image WebP), donc utilisé partout hors de la Scène 3D : téléphone,
 * accueil, replay, profil. Le point bas du rebond tombe sur chaque temps, comme en 3D.
 */
import { useEffect, useRef } from "react";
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
}: {
  def: CharacterDef;
  /** temps écoulés (par défaut : l'horloge de tempo de la soirée, 120 BPM sinon) */
  getBeats?: () => number;
  className?: string;
  title?: string;
  dim?: boolean;
  /** image fixe (listes, vignettes) */
  still?: boolean;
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
      return;
    }
    const loop = () => {
      const b = beatsRef.current ? beatsRef.current() : beatNow().beats;
      show(sheetFrame(b, def));
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [def, still, reduced, rows]);

  return (
    <div
      ref={ref}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      className={`bg-no-repeat transition-[filter,opacity] duration-scene ${dim ? "opacity-50 grayscale" : ""} ${className}`}
      style={{
        aspectRatio: `${SHEET.w} / ${SHEET.h}`,
        backgroundImage: `url(${def.sheet})`,
        backgroundSize: `${SHEET.cols * 100}% ${rows * 100}%`,
      }}
    />
  );
}
