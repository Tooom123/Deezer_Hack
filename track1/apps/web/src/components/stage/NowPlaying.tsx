"use client";

import { AnimatePresence, motion } from "framer-motion";
import { usePartyStore } from "@/store/party";
import { useReducedMotion } from "@/lib/useReducedMotion";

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
          initial={reduced ? false : { opacity: 0, y: 24, scaleY: 1.08 }}
          animate={{ opacity: 1, y: 0, scaleY: 1 }}
          exit={reduced ? undefined : { opacity: 0, y: -16 }}
          transition={{ type: "spring", stiffness: 420, damping: 28 }}
          className="flex items-center gap-[1.2vw]"
        >
          <Cover src={track.cover} size="11vh" />
          <div className="min-w-0">
            <p className="text-[1.8vh] font-semibold uppercase tracking-[0.14em] text-acid">
              En cours
            </p>
            <p className="max-w-[28vw] truncate font-display text-[4.4vh] font-extrabold leading-tight">
              {track.title}
            </p>
            <p className="max-w-[28vw] truncate text-[2.6vh] text-muted">
              {track.artist} · <span className="tabular">{Math.round(track.bpm ?? 120)} BPM</span>
            </p>
          </div>
        </motion.div>
      </AnimatePresence>
      {next && (
        <div className="hidden min-w-0 border-l border-line pl-[1.2vw] xl:block">
          <p className="text-[1.6vh] font-semibold uppercase tracking-[0.14em] text-muted">
            À suivre
          </p>
          <p className="max-w-[22vw] truncate text-[2.2vh] font-bold">
            {next.title} <span className="font-normal text-muted">— {next.artist}</span>
          </p>
          {reason && <p className="max-w-[22vw] truncate text-[1.8vh] text-teal">{reason}</p>}
        </div>
      )}
    </div>
  );
}
