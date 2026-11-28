"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState } from "react";
import { tween } from "@/design/tokens";
import { countdown } from "@/lib/timeAgo";
import { useReducedMotion } from "@/lib/useReducedMotion";
import type { PhotoAdded, PhotoPrompt } from "@/protocol/messages";
import { usePartyStore } from "@/store/party";

const SHOWN_MS = 7000;

/**
 * Souvenirs sur la Scène : le compte à rebours du moment photo, puis chaque photo qui
 * entre dans le Space s'affiche quelques secondes avec le prénom de son auteur.
 */
export function PhotoMoments() {
  const conn = usePartyStore((s) => s.conn);
  // Lu dans le store : connu même si la Scène s'ouvre après le lancement du moment photo.
  const prompt: PhotoPrompt | null = usePartyStore((s) => s.photoPrompt);
  const reduced = useReducedMotion();
  const [left, setLeft] = useState(0);
  const [photos, setPhotos] = useState<(PhotoAdded & { at: number })[]>([]);

  useEffect(() => {
    if (!conn) return;
    return conn.on("photo.added", (p) => {
      // La photo n'apparaît qu'une fois chargée : jamais de vignette vide sur la Scène.
      const img = new Image();
      img.onload = () => setPhotos((list) => [...list.slice(-2), { ...p, at: Date.now() }]);
      img.src = p.url;
    });
  }, [conn]);

  useEffect(() => {
    if (!prompt || !conn) {
      setLeft(0);
      return;
    }
    const tick = () => setLeft(prompt.deadlineTs - conn.clock.now());
    tick();
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [prompt, conn]);

  useEffect(() => {
    if (photos.length === 0) return;
    const id = window.setTimeout(
      () => setPhotos((list) => list.filter((p) => Date.now() - p.at < SHOWN_MS)),
      1000,
    );
    return () => window.clearTimeout(id);
  }, [photos]);

  return (
    <>
      <AnimatePresence>
        {prompt && left > 0 && (
          <motion.div
            key={prompt.id}
            role="status"
            initial={reduced ? false : { opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={tween.enter}
            className="pointer-events-none fixed right-[3vw] top-[23.5vh] z-30 flex justify-end"
          >
            <p className="flex items-center gap-[1vw] rounded-full bg-acid px-[2vw] py-[1vh] font-display text-[3vh] font-extrabold text-black">
              Moment photo
              <span className="tabular rounded-full bg-black px-[1vw] py-[0.3vh] text-[2.4vh] text-acid">
                {countdown(left)}
              </span>
            </p>
          </motion.div>
        )}
      </AnimatePresence>

      <ul
        aria-live="polite"
        className="pointer-events-none fixed left-[40vw] top-[3vh] z-30 flex -translate-x-1/2 gap-[1vw]"
      >
        <AnimatePresence>
          {photos.map((p) => (
            <motion.li
              key={p.cardId}
              layout={!reduced}
              initial={reduced ? false : { opacity: 0, y: -24 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={tween.enter}
              className="relative aspect-[4/5] h-[21vh] shrink-0 overflow-hidden rounded-[2.4vh] bg-surface"
            >
              <img src={p.url} alt={`Photo de ${p.name}`} className="h-full w-full object-cover" />
              <span
                aria-hidden
                className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/85 to-transparent"
              />
              <p className="absolute inset-x-[1.2vh] bottom-[1.2vh] text-white">
                <span className="block truncate font-display text-[2.2vh] font-extrabold leading-none">
                  {p.name}
                </span>
                {p.trackTitle && (
                  <span className="mt-[0.4vh] block truncate text-[1.5vh] text-white/75">
                    {p.trackTitle}
                  </span>
                )}
              </p>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
    </>
  );
}
