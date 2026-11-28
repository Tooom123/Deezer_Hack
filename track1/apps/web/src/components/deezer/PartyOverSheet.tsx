"use client";

import Link from "next/link";
import { useState } from "react";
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
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/70 backdrop-blur-sm">
      <div className="rise-in w-full max-w-md rounded-t-[28px] bg-gradient-to-b from-purple-700 to-purple-950 px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-6 text-white">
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
        <button
          onClick={() => setHidden(nightId)}
          className="mt-2 w-full py-2 text-sm font-semibold text-white/70"
        >
          Rester sur la piste
        </button>
      </div>
    </div>
  );
}
