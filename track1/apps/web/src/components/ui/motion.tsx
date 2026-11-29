"use client";

import {
  AnimatePresence,
  animate,
  motion,
  MotionConfig,
  useMotionValue,
  useTransform,
  type Variants,
} from "framer-motion";
import { useEffect, type ReactNode } from "react";
import { useReducedMotion } from "@/lib/useReducedMotion";
import { EASE_OUT, POP, TAP } from "@/components/memories/motion";

export { CountUp, EASE_OUT, ITEM, POP, StaggerList, TabPanel, TAP } from "@/components/memories/motion";

/** Sortie : rapide et accélérée, pour laisser la place à ce qui entre. */
export const EASE_IN: [number, number, number, number] = [0.4, 0, 1, 1];

/** Retour au toucher d'un élément `motion.*` : `<motion.button {...PRESS}>`. */
export const PRESS = { whileTap: { scale: 0.96, transition: TAP } } as const;

/** Élément d'une liste vivante (invité qui arrive, pastille) : à mettre dans un `AnimatePresence`. */
export const POP_ITEM: Variants = {
  hidden: { opacity: 0, scale: 0.85 },
  show: { opacity: 1, scale: 1, transition: POP },
  exit: { opacity: 0, scale: 0.85, transition: { duration: 0.15, ease: EASE_IN } },
};

/** Respecte `prefers-reduced-motion` pour tous les composants `motion.*` de l'app. */
export function MotionProvider({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}

/** Apparition légère (opacité + montée), avec un délai pour composer une entrée en plusieurs temps. */
export function FadeUp({
  delay = 0,
  y = 12,
  className,
  children,
}: {
  delay?: number;
  y?: number;
  className?: string;
  children: ReactNode;
}) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.34, ease: EASE_OUT, delay }}
    >
      {children}
    </motion.div>
  );
}

const SWAP: Variants = {
  enter: (dir: number) => ({ opacity: 0, x: 20 * dir }),
  show: { opacity: 1, x: 0, transition: { duration: 0.26, ease: EASE_OUT } },
  exit: (dir: number) => ({ opacity: 0, x: -20 * dir, transition: { duration: 0.14, ease: EASE_IN } }),
};

/** Change de contenu en glissant (étapes, onglets) : `dir` = 1 pour avancer, -1 pour revenir. */
export function StepSwap({
  id,
  dir = 1,
  className,
  children,
}: {
  id: string;
  dir?: 1 | -1;
  className?: string;
  children: ReactNode;
}) {
  return (
    <AnimatePresence mode="wait" initial={false} custom={dir}>
      <motion.div
        key={id}
        className={className}
        custom={dir}
        variants={SWAP}
        initial="enter"
        animate="show"
        exit="exit"
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}

/** Petit rebond à chaque changement de valeur (compteur, score, nombre d'invités). */
export function Bump({ value, className, children }: { value: string | number; className?: string; children?: ReactNode }) {
  return (
    <motion.span
      key={value}
      className={`inline-block ${className ?? ""}`}
      initial={{ scale: 1.25 }}
      animate={{ scale: 1 }}
      transition={POP}
    >
      {children ?? value}
    </motion.span>
  );
}

/** Nombre qui glisse de l'ancienne valeur vers la nouvelle (pourcentage d'ambiance, score). */
export function AnimatedNumber({
  value,
  duration = 0.5,
  decimals = 0,
  suffix = "",
  className,
}: {
  value: number;
  duration?: number;
  decimals?: number;
  suffix?: string;
  className?: string;
}) {
  const reduced = useReducedMotion();
  const count = useMotionValue(value);
  const text = useTransform(count, (v) => `${v.toFixed(decimals)}${suffix}`);
  useEffect(() => {
    if (reduced) {
      count.set(value);
      return;
    }
    const controls = animate(count, value, { duration, ease: EASE_OUT });
    return () => controls.stop();
  }, [count, value, duration, reduced]);
  return <motion.span className={`tabular ${className ?? ""}`}>{text}</motion.span>;
}
