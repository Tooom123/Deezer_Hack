"use client";

import { useEffect, useRef } from "react";
import { useReducedMotion } from "@/lib/useReducedMotion";

export interface BeatItem {
  id: string;
  color: string;
  /** énergie 0..1 → hauteur de l'oval */
  energy: number;
  /** décalage de phase en fraction de temps (0 = calé sur le temps du groupe) */
  phaseOffset?: number;
  /** oval estompé (invité décroché, hors ligne) */
  dim?: boolean;
  /** contour surligné (soi-même sur la Télécommande) */
  highlight?: boolean;
  label?: string;
}

interface Props {
  items: BeatItem[];
  /** renvoie la phase courante 0..1 du temps (horloge de temps partagée) */
  phase: () => number;
  /** hauteur maximale d'un oval en px (ou unité CSS si string) */
  maxHeight?: number | string;
  width?: number | string;
  gap?: number | string;
  className?: string;
  /** amplitude de la pulsation (0 = immobile) */
  amplitude?: number;
  ariaLabel?: string;
}

/**
 * L'égaliseur des corps : un oval vertical (« beat ») par invité.
 * Hauteur = énergie ; pulsation calée sur le temps, décalée de la phase propre à chacun.
 * Quand tout le monde est synchro, la rangée pulse comme une seule vague.
 */
export function BeatRow({
  items,
  phase,
  maxHeight = 160,
  width = 44,
  gap = 10,
  className = "",
  amplitude = 0.22,
  ariaLabel,
}: Props) {
  const refs = useRef<(HTMLDivElement | null)[]>([]);
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const reduced = useReducedMotion();

  useEffect(() => {
    if (reduced) {
      refs.current.forEach((el) => el && (el.style.transform = "scaleY(1)"));
      return;
    }
    let raf = 0;
    const loop = () => {
      const p = phase();
      itemsRef.current.forEach((it, i) => {
        const el = refs.current[i];
        if (!el) return;
        const local = (((p + (it.phaseOffset ?? 0)) % 1) + 1) % 1;
        const pulse = Math.exp(-local * 5.5);
        const amp = amplitude * (0.35 + 0.65 * it.energy) * (it.dim ? 0.25 : 1);
        el.style.transform = `scaleY(${1 + amp * pulse}) scaleX(${1 - amp * 0.25 * pulse})`;
      });
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [phase, amplitude, reduced]);

  const unit = (v: number | string) => (typeof v === "number" ? `${v}px` : v);

  return (
    <div
      role="img"
      aria-label={ariaLabel}
      className={`flex items-end justify-center ${className}`}
      style={{ gap: unit(gap), height: unit(maxHeight) }}
    >
      {items.map((it, i) => (
        <div
          key={it.id}
          ref={(el) => {
            refs.current[i] = el;
          }}
          title={it.label}
          className="beat-oval origin-bottom will-change-transform"
          style={{
            width: unit(width),
            height: `calc(${unit(maxHeight)} * ${0.28 + 0.72 * Math.max(0, Math.min(1, it.energy))})`,
            background: it.color,
            opacity: it.dim ? 0.28 : 1,
            filter: it.dim ? "saturate(0.2)" : undefined,
            outline: it.highlight ? "3px solid var(--theme-text)" : undefined,
            outlineOffset: it.highlight ? 4 : undefined,
            transition: "height 600ms var(--ease-out), opacity 600ms, filter 600ms",
          }}
        />
      ))}
    </div>
  );
}
