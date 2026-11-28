"use client";

import { animate, motion, useMotionValue, useTransform, type Variants } from "framer-motion";
import { useEffect, type ReactNode } from "react";
import { useReducedMotion } from "@/lib/useReducedMotion";

/** Courbe d'entrée du projet (ease-out-quart). */
export const EASE_OUT: [number, number, number, number] = [0.165, 0.84, 0.44, 1];
/** Retour sous le doigt : ressort court et amorti. */
export const TAP = { type: "spring", stiffness: 520, damping: 30 } as const;
/** Apparition d'un petit élément (sticker, pastille, bouton rond). */
export const POP = { type: "spring", stiffness: 420, damping: 24 } as const;

/** Ligne d'une liste en cascade : s'anime quand son parent est une `StaggerList`. */
export const ITEM: Variants = {
  hidden: { opacity: 0, y: 12 },
  show: { opacity: 1, y: 0, transition: { duration: 0.34, ease: EASE_OUT } },
};

const LIST: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.05, delayChildren: 0.04 } },
};

/** Liste dont les lignes (`Row`) entrent l'une après l'autre. */
export function StaggerList({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <motion.ul className={className} variants={LIST} initial="hidden" animate="show">
      {children}
    </motion.ul>
  );
}

/** Contenu d'un onglet : glisse légèrement à chaque changement (à monter avec `key`). */
export function TabPanel({ children }: { children: ReactNode }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: EASE_OUT }}
    >
      {children}
    </motion.div>
  );
}

/** Nombre qui grimpe jusqu'à sa valeur (pic d'Unisson du Wrapped). */
export function CountUp({ value, duration = 1.2 }: { value: number; duration?: number }) {
  const reduced = useReducedMotion();
  const count = useMotionValue(0);
  const text = useTransform(count, (v) => String(Math.round(v)));
  useEffect(() => {
    if (reduced) {
      count.set(value);
      return;
    }
    const controls = animate(count, value, { duration, ease: EASE_OUT });
    return () => controls.stop();
  }, [count, value, duration, reduced]);
  return <motion.span>{text}</motion.span>;
}
