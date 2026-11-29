"use client";

import { useCallback, useEffect, useRef } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { POP_ITEM } from "@/components/ui/motion";
import { Deezy2D } from "@/components/deezy/Deezy2D";
import { choreograph, phaseOffset, UNISON_THRESHOLD } from "@/lib/choreo";
import { beatNow } from "@/lib/usePhase";
import { useReducedMotion } from "@/lib/useReducedMotion";
import type { GuestPublic } from "@/protocol/messages";
import { usePartyStore } from "@/store/party";

/** Les Deezy en 2D (SVG) : repli automatique de la Scène 3D, et rendu léger. */
export function Stage2D({ guests }: { guests: GuestPublic[] }) {
  const n = Math.max(1, guests.length);
  // largeur par Deezy : la rangée tient toujours dans l'écran
  const cell = `min(calc((94vw - ${(n - 1) * 1.5}vw) / ${n}), 34vh)`;
  return (
    <div className="flex h-full w-full items-end justify-center gap-[1.5vw]">
      <AnimatePresence>
        {guests.map((g, i) => (
          <motion.div
            key={g.id}
            layout="position"
            variants={POP_ITEM}
            initial="hidden"
            animate="show"
            exit="exit"
          >
            <StageDeezy guest={g} index={i} count={guests.length} cell={cell} />
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

function StageDeezy({
  guest,
  index,
  count,
  cell,
}: {
  guest: GuestPublic;
  index: number;
  count: number;
  cell: string;
}) {
  const dropped = usePartyStore((s) => !!s.tick?.perGuest?.[guest.id]?.dropped);
  const pose = useCallback(() => {
    const st = beatNow();
    const s = usePartyStore.getState();
    const pg = s.tick?.perGuest?.[guest.id];
    return choreograph({
      beats: st.beats,
      bar: st.bar,
      u: s.tick?.u ?? 0,
      sync: pg?.sync,
      energy: pg?.energy ?? 0.4,
      dropped: !!pg?.dropped,
      moves: s.guests[guest.id]?.deezy?.moves,
      salt: index,
    }).pose;
  }, [guest.id, index]);
  // arc de cercle : ceux du centre sont un peu plus bas
  const mid = (count - 1) / 2;
  const d = count > 1 ? Math.abs(index - mid) / mid : 0;
  return (
    <figure
      className="flex flex-col items-center"
      style={{ width: cell, transform: `translateY(${-d * 3}vh)` }}
    >
      <div style={{ width: cell, height: cell }}>
        <Deezy2D
          dna={guest.deezy}
          pose={pose}
          dim={dropped}
          tall
          className="h-full w-full"
          title={`Deezy de ${guest.name}`}
        />
      </div>
      <figcaption
        className={`max-w-full truncate font-display text-[2.6vh] font-bold ${dropped ? "text-muted" : "text-white"}`}
      >
        {guest.name}
      </figcaption>
      <Pedestal guestId={guest.id} index={index} color={guest.deezy?.primary ?? "#A238FF"} />
    </figure>
  );
}

/**
 * Le socle-égaliseur : un oval « beat » sous chaque Deezy. Hauteur = énergie, pulsation sur la
 * phase propre de l'invité. À l'unisson, tous les socles pulsent ensemble.
 */
function Pedestal({ guestId, index, color }: { guestId: string; index: number; color: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  useEffect(() => {
    let raf = 0;
    const loop = () => {
      const s = usePartyStore.getState();
      const pg = s.tick?.perGuest?.[guestId];
      const energy = pg?.energy ?? 0.2;
      const together = (s.tick?.u ?? 0) >= UNISON_THRESHOLD;
      const st = beatNow();
      const ph = together ? st.phase : (((st.phase + phaseOffset(pg?.sync, index)) % 1) + 1) % 1;
      const pulse = reduced ? 0 : Math.exp(-ph * 5.5);
      const el = ref.current;
      if (el) {
        el.style.height = `${(1.2 + 6.5 * energy).toFixed(2)}vh`;
        el.style.transform = `scaleY(${(1 + 0.35 * pulse * (0.4 + energy)).toFixed(3)})`;
        el.style.opacity = pg?.dropped ? "0.25" : String(0.55 + 0.45 * energy);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [guestId, index, reduced]);
  return (
    <div className="mt-[1vh] flex h-[8.5vh] items-end" aria-hidden>
      <div
        ref={ref}
        className="beat-oval w-[2.2vh] origin-bottom"
        style={{ background: color, transition: "height 400ms ease-out" }}
      />
    </div>
  );
}
