"use client";

import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { usePartyStore } from "@/store/party";
import { brand } from "@/design/tokens";
import { Bump, EASE_IN, EASE_OUT, POP } from "@/components/ui/motion";

export function BonusOverlays() {
  const statues = usePartyStore((s) => s.statues);
  const veto = usePartyStore((s) => s.veto);
  const dedication = usePartyStore((s) => s.dedication);
  const guests = usePartyStore((s) => s.guests);
  const [showDedication, setShowDedication] = useState(false);

  useEffect(() => {
    if (!dedication) return;
    setShowDedication(true);
    const id = window.setTimeout(() => setShowDedication(false), 7500);
    return () => window.clearTimeout(id);
  }, [dedication]);

  return (
    <>
      {/* Overlay Statues musicales */}
      <AnimatePresence>
        {statues && statues.phase !== "idle" && (
          <motion.section
            key="statues"
            initial={{ opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1, transition: { duration: 0.3, ease: EASE_OUT } }}
            exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.18, ease: EASE_IN } }}
            aria-label="Statues musicales"
            className="pointer-events-none fixed inset-x-6 top-24 z-30 mx-auto max-w-2xl"
          >
            <div
              className="rounded-[28px] border px-8 py-6 text-center shadow-2xl backdrop-blur-xl"
              style={{
                borderColor: statues.phase === "frozen" ? brand.orange : brand.acid,
                background: "rgba(15, 13, 19, 0.9)",
              }}
            >
              <p className="font-mono text-xs font-bold tracking-[0.16em] text-white/65 uppercase">
                Statues musicales · Manche {statues.round}
              </p>
              <motion.p
                key={`${statues.phase}-${statues.round}`}
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={POP}
                className="font-display mt-2 text-5xl font-black tracking-tight uppercase"
                style={{
                  color:
                    statues.phase === "frozen"
                      ? brand.orange
                      : statues.phase === "dancing"
                        ? brand.acid
                        : brand.teal,
                }}
              >
                {statues.phase === "dancing"
                  ? "BOUGEZ !"
                  : statues.phase === "frozen"
                    ? "STATUE !"
                    : statues.winnerId
                      ? `Bravo ${guests[statues.winnerId]?.name ?? ""} !`
                      : "Fin des statues"}
              </motion.p>
              {(statues.caught ?? []).length > 0 && (
                <p className="mt-3 text-sm font-semibold" style={{ color: brand.orange }}>
                  Éliminé(s) :{" "}
                  {(statues.caught ?? []).map((id) => guests[id]?.name ?? id).join(", ")}
                </p>
              )}
            </div>
          </motion.section>
        )}
      </AnimatePresence>

      {/* Bannière Dédicace */}
      <AnimatePresence>
        {showDedication && dedication && (
          <motion.aside
            initial={{ opacity: 0, y: -24 }}
            animate={{ opacity: 1, y: 0, transition: { duration: 0.3, ease: EASE_OUT } }}
            exit={{ opacity: 0, y: -20, transition: { duration: 0.18, ease: EASE_IN } }}
            aria-live="polite"
            className="pointer-events-none fixed top-6 left-1/2 z-30 -translate-x-1/2 rounded-full border px-6 py-2.5 shadow-xl backdrop-blur-lg"
            style={{
              borderColor: `${brand.teal}70`,
              background: "rgba(15, 13, 19, 0.88)",
            }}
          >
            <p className="text-sm font-bold text-white">
              <span style={{ color: brand.teal }}>Dédicace</span> pour{" "}
              <span style={{ color: brand.acid }}>{dedication.to}</span>
              {dedication.fromName ? ` (de ${dedication.fromName})` : ""}
              {dedication.message ? ` — « ${dedication.message} »` : ""}
            </p>
          </motion.aside>
        )}
      </AnimatePresence>

      {/* Pill Veto en cours */}
      <AnimatePresence>
        {veto && (veto.votes ?? []).length > 0 && (
          <motion.div
            initial={{ opacity: 0, x: 24 }}
            animate={{ opacity: 1, x: 0, transition: { duration: 0.3, ease: EASE_OUT } }}
            exit={{ opacity: 0, x: 24, transition: { duration: 0.18, ease: EASE_IN } }}
            role="status"
            className="pointer-events-none fixed top-24 right-6 z-30 rounded-full border px-4 py-1.5 font-mono text-xs font-bold uppercase shadow-lg"
            style={{
              borderColor: brand.orange,
              background: `${brand.orange}25`,
              color: brand.orange,
            }}
          >
            Veto <Bump value={(veto.votes ?? []).length} />/{veto.needed}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
