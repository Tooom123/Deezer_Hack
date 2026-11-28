"use client";

import { AnimatePresence, motion, MotionConfig, useDragControls } from "framer-motion";
import { useEffect, type ReactNode } from "react";
import { tween } from "@/design/tokens";
import { useReducedMotion } from "@/lib/useReducedMotion";
import { Portal } from "./Portal";

/**
 * Feuille qui monte du bas de l'écran. Elle se ferme en tirant sa poignée vers le bas,
 * en touchant le fond assombri ou avec Échap. Le contenu défile sans la déplacer.
 */
export function BottomSheet({
  open,
  onClose,
  label,
  height = "72dvh",
  children,
}: {
  open: boolean;
  onClose: () => void;
  label: string;
  height?: string;
  children: ReactNode;
}) {
  const controls = useDragControls();
  const reduced = useReducedMotion();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  return (
    <Portal>
      <MotionConfig reducedMotion="user">
        <AnimatePresence>
          {open && (
            <motion.div
              className="theme-night fixed inset-0 z-[60]"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={tween.quick}
            >
              <button
                type="button"
                aria-label="Fermer"
                onClick={onClose}
                className="absolute inset-0 h-full w-full cursor-default bg-black/60"
              />
              <motion.div
                role="dialog"
                aria-modal="true"
                aria-label={label}
                className="absolute inset-x-0 bottom-0 mx-auto flex max-w-md flex-col overflow-hidden rounded-t-[32px] bg-raised text-text"
                style={{ height, maxHeight: "92dvh" }}
                initial={reduced ? false : { y: "100%" }}
                animate={{ y: 0 }}
                exit={reduced ? { opacity: 0 } : { y: "100%" }}
                transition={tween.enter}
                drag="y"
                dragControls={controls}
                dragListener={false}
                dragConstraints={{ top: 0, bottom: 0 }}
                dragElastic={{ top: 0, bottom: 0.7 }}
                onDragEnd={(_e, info) => {
                  if (info.offset.y > 110 || info.velocity.y > 600) onClose();
                }}
              >
                <div
                  onPointerDown={(e) => controls.start(e)}
                  className="grid h-7 shrink-0 cursor-grab touch-none place-items-center active:cursor-grabbing"
                >
                  <span aria-hidden className="h-1 w-10 rounded-full bg-white/25" />
                </div>
                {children}
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </MotionConfig>
    </Portal>
  );
}
