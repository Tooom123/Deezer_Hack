"use client";

import { motion } from "framer-motion";
import Link from "next/link";
import { useState } from "react";
import { EASE_OUT, PRESS } from "@/components/ui/motion";
import { guestStorage } from "@/lib/guestStorage";
import { usePartyStore } from "@/store/party";
import { ShakerWord } from "./AppShell";
import { welcomeHref } from "./data";

/**
 * Fin de soirée sur la télécommande : le wrap-up (stories) d'abord, puis la soirée à garder sur
 * Deezer. Affiché quand l'hôte termine la soirée (message `replay.ready`).
 */
export function PartyOverSheet({ code, name: bootName }: { code: string; name: string }) {
  const liveName = usePartyStore((s) => (s.guestId ? s.guests[s.guestId]?.name : undefined));
  const name =
    (liveName && liveName !== "Invité" ? liveName : "") || guestStorage.profile()?.name || bootName;
  const nightId = usePartyStore((s) => s.lastReplayId);
  const host = usePartyStore((s) => s.party?.hostName ?? "");
  const [hidden, setHidden] = useState<string | null>(null);
  if (!nightId || hidden === nightId) return null;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.2, ease: EASE_OUT }}
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/70 backdrop-blur-sm"
    >
      <motion.div
        initial={{ y: 56, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.3, ease: EASE_OUT }}
        className="w-full max-w-md rounded-t-[28px] bg-gradient-to-b from-purple-700 to-purple-950 px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-6 text-white"
      >
        <ShakerWord live className="text-base text-white/80" />
        <p className="mt-4 font-display text-[2.1rem] font-extrabold leading-[1]">
          C&apos;est fini{name ? `, ${name}` : ""} !
        </p>
        <p className="mt-3 text-white/85">
          Le wrap-up de la soirée{host ? ` chez ${host}` : ""} est prêt : le pic, le son de la
          soirée, le podium. Et la playlist t&apos;attend.
        </p>
        <Link
          href={`/night/${nightId}/wrapped`}
          className="mt-6 flex h-14 items-center justify-center rounded-chip bg-white text-base font-extrabold text-black"
        >
          Voir le wrap-up
        </Link>
        <Link
          href={welcomeHref(code, nightId, name, host)}
          className="mt-2 flex h-12 items-center justify-center rounded-chip bg-white/15 text-sm font-bold"
        >
          Garder ma soirée sur Deezer
        </Link>
        <motion.button
          {...PRESS}
          onClick={() => setHidden(nightId)}
          className="mt-2 w-full py-2 text-sm font-semibold text-white/70"
        >
          Rester sur la piste
        </motion.button>
      </motion.div>
    </motion.div>
  );
}
