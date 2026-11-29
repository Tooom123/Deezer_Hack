"use client";

/**
 * Les trois volets du téléphone pendant la soirée, sans changer de page (les capteurs et la
 * connexion continuent de tourner) : à gauche la Soirée (titres, Space, photos), au centre le
 * direct, à droite le Profil. On passe de l'un à l'autre par la barre du bas ou d'un glissé
 * du doigt. Les volets sont montés en avance (juste après l'arrivée) pour s'ouvrir sans attente.
 */
import { motion } from "framer-motion";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { NightScreen } from "@/components/memories/NightScreen";
import { NightsIcon, ProfileIcon } from "@/components/memories/icons";
import { EmbeddedShell } from "@/components/memories/parts";
import { ProfileScreen } from "@/components/memories/ProfileScreen";
import { usePartyStore } from "@/store/party";

export type PhoneTab = "night" | "live" | "profile";
const ORDER: PhoneTab[] = ["night", "live", "profile"];

/** Glissé horizontal franc (et pas un défilement vertical) : volet voisin. */
export function useSwipeTabs(tab: PhoneTab, setTab: (t: PhoneTab) => void) {
  const start = useRef<{ x: number; y: number } | null>(null);
  return {
    onTouchStart: (e: React.TouchEvent) => {
      const t = e.touches[0];
      start.current = t ? { x: t.clientX, y: t.clientY } : null;
    },
    onTouchEnd: (e: React.TouchEvent) => {
      const s = start.current;
      const t = e.changedTouches[0];
      start.current = null;
      if (!s || !t) return;
      const dx = t.clientX - s.x;
      const dy = t.clientY - s.y;
      if (Math.abs(dx) < 70 || Math.abs(dy) > Math.abs(dx) * 0.6) return;
      const i = ORDER.indexOf(tab) + (dx < 0 ? 1 : -1);
      const next = ORDER[Math.max(0, Math.min(ORDER.length - 1, i))]!;
      if (next !== tab) setTab(next);
    },
  };
}

function Pane({
  side,
  open,
  children,
  onSwipe,
}: {
  side: "left" | "right";
  open: boolean;
  children: ReactNode;
  onSwipe: ReturnType<typeof useSwipeTabs>;
}) {
  return (
    <motion.div
      aria-hidden={!open}
      className="fixed inset-x-0 top-0 z-30 mx-auto h-dvh max-w-md overflow-y-auto overscroll-contain bg-bg"
      initial={false}
      animate={{ x: open ? "0%" : side === "left" ? "-102%" : "102%" }}
      transition={{ type: "spring", stiffness: 420, damping: 40, mass: 0.8 }}
      style={{ pointerEvents: open ? "auto" : "none" }}
      {...onSwipe}
    >
      <EmbeddedShell.Provider value>{children}</EmbeddedShell.Provider>
    </motion.div>
  );
}

export function PhonePanes({ tab, setTab }: { tab: PhoneTab; setTab: (t: PhoneTab) => void }) {
  const nightId = usePartyStore((s) => s.party?.nightId ?? null);
  const [ready, setReady] = useState(false);
  const swipe = useSwipeTabs(tab, setTab);
  // préchargés peu après l'arrivée : le premier passage est instantané
  useEffect(() => {
    const id = window.setTimeout(() => setReady(true), 1200);
    return () => window.clearTimeout(id);
  }, []);
  const mount = ready || tab !== "live";
  return (
    <>
      {mount && nightId && (
        <Pane side="left" open={tab === "night"} onSwipe={swipe}>
          <NightScreen id={nightId} />
        </Pane>
      )}
      {mount && (
        <Pane side="right" open={tab === "profile"} onSwipe={swipe}>
          <ProfileScreen />
        </Pane>
      )}
    </>
  );
}

/** Barre du bas : Soirée · le direct (BPM du titre, qui bat) · Profil. */
export function PhoneTabBar({ tab, setTab }: { tab: PhoneTab; setTab: (t: PhoneTab) => void }) {
  const bpm = usePartyStore((s) => s.track?.bpm ?? null);
  const item = (id: PhoneTab, label: string, icon: ReactNode) => {
    const on = tab === id;
    return (
      <button
        type="button"
        onClick={() => setTab(id)}
        aria-current={on ? "page" : undefined}
        className={`flex h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition-colors duration-quick ${on ? "text-white" : "text-white/45"}`}
      >
        {icon}
        {label}
      </button>
    );
  };
  return (
    <nav
      aria-label="La soirée"
      className="relative z-40 -mx-4 flex items-center border-t border-white/10 bg-bg/90 px-4 backdrop-blur-xl"
    >
      {item("night", "Soirée", <NightsIcon />)}
      <button
        type="button"
        onClick={() => setTab("live")}
        aria-current={tab === "live" ? "page" : undefined}
        aria-label="La soirée en direct"
        className="relative mx-2 -mt-6 grid h-[4.25rem] w-[4.25rem] shrink-0 place-items-center rounded-full bg-purple text-white shadow-[0_10px_30px_-8px_rgb(162_56_255/0.9)] ring-4 ring-bg transition-transform duration-quick active:scale-95"
      >
        <span className="beat-glow absolute inset-0 rounded-full" aria-hidden />
        <span className="relative flex flex-col items-center leading-none">
          <span className="tabular font-display text-xl font-extrabold">
            {bpm ? Math.round(bpm) : "–"}
          </span>
          <span className="mt-0.5 text-[9px] font-bold uppercase tracking-[0.14em] text-white/80">
            BPM
          </span>
        </span>
      </button>
      {item("profile", "Profil", <ProfileIcon />)}
    </nav>
  );
}
