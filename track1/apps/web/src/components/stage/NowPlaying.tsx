"use client";

import { AnimatePresence, motion, type Variants } from "framer-motion";
import { EASE_IN, EASE_OUT } from "@/components/ui/motion";
import { usePartyStore } from "@/store/party";
import { useReducedMotion } from "@/lib/useReducedMotion";

// Changement de titre : pochette, puis titre, puis artiste ; l'ancien s'efface vite.
const TRACK: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.08 } },
  exit: { opacity: 0, transition: { duration: 0.15, ease: EASE_IN } },
};
const COVER: Variants = {
  hidden: { opacity: 0, scale: 0.92 },
  show: { opacity: 1, scale: 1, transition: { duration: 0.4, ease: EASE_OUT } },
};
const LINE: Variants = {
  hidden: { opacity: 0, y: 10 },
  show: { opacity: 1, y: 0, transition: { duration: 0.3, ease: EASE_OUT } },
};

/** Pochette dans un contenant « carré de disque » aux courbes de beat (charte : Masks). */
export function Cover({
  src,
  size,
  className = "",
}: {
  src: string | null | undefined;
  size: string;
  className?: string;
}) {
  return (
    <div
      className={`shrink-0 overflow-hidden bg-surface ${className}`}
      style={{ width: size, height: size, borderRadius: "22% / 26%" }}
      aria-hidden
    >
      {src && <img src={src} alt="" className="h-full w-full object-cover" />}
    </div>
  );
}

export function NowPlaying() {
  const track = usePartyStore((s) => s.track);
  const next = usePartyStore((s) => s.nextTrack);
  const reason = usePartyStore((s) => s.queueReason);
  const reduced = useReducedMotion();
  if (!track) {
    return <p className="text-[2.4vh] text-muted">La musique démarre dans un instant…</p>;
  }
  return (
    <div className="flex items-end gap-[1.4vw]">
      <AnimatePresence mode="popLayout">
        <motion.div
          key={track.id}
          variants={TRACK}
          initial={reduced ? false : "hidden"}
          animate="show"
          exit={reduced ? undefined : "exit"}
          className="flex items-center gap-[1.2vw]"
        >
          <motion.div variants={COVER} className="shrink-0">
            <Cover src={track.cover} size="11vh" />
          </motion.div>
          <div className="min-w-0">
            <motion.div variants={LINE}>
              <p className="text-[1.8vh] font-semibold uppercase tracking-[0.14em] text-acid">
                En cours
              </p>
              <p className="max-w-[28vw] truncate font-display text-[4.4vh] font-extrabold leading-tight">
                {track.title}
              </p>
            </motion.div>
            <motion.p variants={LINE} className="max-w-[28vw] truncate text-[2.6vh] text-muted">
              {track.artist} · <span className="tabular">{Math.round(track.bpm ?? 120)} BPM</span>
            </motion.p>
          </div>
        </motion.div>
      </AnimatePresence>
      {next && (
        <motion.div
          key={next.id}
          initial={reduced ? false : { opacity: 0, x: 12 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.3, ease: EASE_OUT, delay: 0.15 }}
          className="hidden min-w-0 border-l border-line pl-[1.2vw] xl:block"
        >
          <p className="text-[1.6vh] font-semibold uppercase tracking-[0.14em] text-muted">
            À suivre
          </p>
          <p className="max-w-[22vw] truncate text-[2.2vh] font-bold">
            {next.title} <span className="font-normal text-muted">— {next.artist}</span>
          </p>
          {reason && <p className="max-w-[22vw] truncate text-[1.8vh] text-teal">{reason}</p>}
        </motion.div>
      )}
    </div>
  );
}
