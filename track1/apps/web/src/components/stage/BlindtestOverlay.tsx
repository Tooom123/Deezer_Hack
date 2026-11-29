"use client";

import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { usePartyStore } from "@/store/party";
import { brand } from "@/design/tokens";
import { Bump, EASE_IN, EASE_OUT, POP, POP_ITEM } from "@/components/ui/motion";
import type { BlindtestState, GuestPublic } from "@/protocol/messages";

export function BlindtestOverlay() {
  const bt = usePartyStore((s) => s.blindtest);
  const guests = usePartyStore((s) => s.guests);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!bt || bt.phase === "idle") return;
    const id = window.setInterval(() => setNow(Date.now()), 120);
    return () => window.clearInterval(id);
  }, [bt]);

  // Le panneau reste monté d'une phase à l'autre (seul le contenu change) et sort en fondu.
  return (
    <AnimatePresence>
      {bt && bt.phase !== "idle" && <BlindtestPanel key="bt" bt={bt} guests={guests} now={now} />}
    </AnimatePresence>
  );
}

function BlindtestPanel({
  bt,
  guests,
  now,
}: {
  bt: BlindtestState;
  guests: Record<string, GuestPublic>;
  now: number;
}) {
  const remainingMs = bt.deadlineTs ? Math.max(0, bt.deadlineTs - now) : 0;
  const remainingSec = Math.ceil(remainingMs / 1000);
  const progress = bt.deadlineTs ? Math.max(0, Math.min(1, remainingMs / 16000)) : 0;
  const timed = bt.phase === "listening" || bt.phase === "answering";

  const speakingNames = (bt.speaking ?? [])
    .map((id) => guests[id]?.name)
    .filter((n): n is string => Boolean(n));

  const winnerName = bt.winnerId ? (guests[bt.winnerId]?.name ?? null) : null;

  return (
    <motion.section
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0, transition: { duration: 0.3, ease: EASE_OUT } }}
      exit={{ opacity: 0, y: 12, transition: { duration: 0.18, ease: EASE_IN } }}
      aria-label="Mode Blindé"
      className="pointer-events-none fixed inset-x-4 top-[12vh] z-30 mx-auto max-w-4xl md:inset-x-6"
    >
      <div
        className="rounded-[28px] border border-white/15 px-7 py-6 shadow-2xl backdrop-blur-xl"
        style={{ background: "rgba(15, 13, 19, 0.88)" }}
      >
        {/* En-tête plateau télé */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span
              className="rounded-full px-3.5 py-1 text-xs font-bold tracking-[0.14em] uppercase"
              style={{ background: brand.purple, color: "#FFFFFF" }}
            >
              Mode Blindé
            </span>
            {(bt.round ?? 0) > 0 && (
              <motion.span
                key={bt.round}
                initial={{ opacity: 0, x: -8 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.3, ease: EASE_OUT }}
                className="font-mono text-sm font-semibold text-white/80"
              >
                Manche {bt.round}/{bt.totalRounds} · {bt.roundLabel}
              </motion.span>
            )}
            {bt.clipSeconds != null && (
              <motion.span
                key={bt.clipSeconds}
                variants={POP_ITEM}
                initial="hidden"
                animate="show"
                className="rounded-full px-2.5 py-0.5 font-mono text-xs font-bold"
                style={{ background: `${brand.acid}22`, color: brand.acid }}
              >
                Extrait {bt.clipSeconds}s
              </motion.span>
            )}
          </div>

          {timed ? (
            <div
              className="font-mono text-3xl font-black tabular-nums"
              style={{ color: remainingSec <= 4 ? brand.orange : brand.acid }}
            >
              <Bump value={remainingSec}>{remainingSec}s</Bump>
            </div>
          ) : null}
        </div>

        {/* Barre temps acid (scaleX : pas de relayout à chaque tic) */}
        {timed && (
          <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full w-full origin-left rounded-full transition-transform duration-150 ease-linear"
              style={{
                transform: `scaleX(${progress.toFixed(3)})`,
                background: remainingSec <= 4 ? brand.orange : brand.acid,
              }}
            />
          </div>
        )}

        {/* Question / Révélation / Podium */}
        <motion.div
          key={`${timed ? "play" : bt.phase}-${bt.round}`}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, ease: EASE_OUT }}
          className="mt-5"
        >
          {bt.phase === "intro" && (
            <motion.p
              initial={{ opacity: 0, scale: 0.88 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={POP}
              className="font-display text-center text-4xl font-black tracking-tight text-white"
            >
              {bt.question}
            </motion.p>
          )}

          {timed && (
            <div className="space-y-3 text-center">
              <p className="font-display text-3xl font-black tracking-tight text-white md:text-4xl">
                {bt.question}
              </p>
              {speakingNames.length > 0 && (
                <div className="flex flex-wrap justify-center gap-2">
                  <AnimatePresence>
                    {speakingNames.map((n) => (
                      <motion.span
                        key={n}
                        layout
                        variants={POP_ITEM}
                        initial="hidden"
                        animate="show"
                        exit="exit"
                        className="rounded-full border px-4 py-1 text-sm font-bold"
                        style={{
                          borderColor: `${brand.teal}80`,
                          background: `${brand.teal}20`,
                          color: brand.teal,
                        }}
                      >
                        {n} répond…
                      </motion.span>
                    ))}
                  </AnimatePresence>
                </div>
              )}
              {bt.lastWrong && (
                <motion.p
                  key={bt.lastWrong}
                  initial={{ opacity: 0, x: 0 }}
                  animate={{ opacity: 1, x: [0, -8, 8, -4, 0] }}
                  transition={{ duration: 0.35, ease: "easeOut" }}
                  className="text-sm font-semibold"
                  style={{ color: brand.orange }}
                >
                  Raté — {bt.lastWrong}
                </motion.p>
              )}
            </div>
          )}

          {bt.phase === "reveal" && bt.reveal && (
            <div className="flex flex-col items-center gap-5 sm:flex-row sm:justify-center">
              {bt.reveal.cover && (
                <motion.img
                  src={bt.reveal.cover}
                  alt={bt.reveal.title}
                  initial={{ opacity: 0, scale: 0.8 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={POP}
                  className="h-24 w-24 rounded-2xl object-cover shadow-lg ring-2 ring-white/15"
                />
              )}
              <motion.div
                initial={{ opacity: 0, x: 12 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.3, ease: EASE_OUT, delay: 0.08 }}
                className="text-center sm:text-left"
              >
                <p className="text-xs font-bold tracking-[0.14em] text-white/55 uppercase">
                  Réponse
                </p>
                <p className="font-display text-3xl font-black text-white">{bt.reveal.title}</p>
                <p className="text-xl font-semibold" style={{ color: brand.teal }}>
                  {bt.reveal.artist}
                  {bt.reveal.year ? ` · ${bt.reveal.year}` : ""}
                </p>
                {bt.reveal.ownerName && (
                  <p className="mt-1 text-sm font-medium text-white/75">
                    Dans les goûts de{" "}
                    <strong className="text-white">{bt.reveal.ownerName}</strong>
                  </p>
                )}
                {winnerName && (
                  <motion.p
                    initial={{ opacity: 0, scale: 0.6 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ ...POP, delay: 0.25 }}
                    className="mt-1.5 inline-block text-sm font-bold"
                    style={{ color: brand.acid }}
                  >
                    Point pour {winnerName} !
                  </motion.p>
                )}
              </motion.div>
            </div>
          )}

          {bt.phase === "final" && (
            <div className="text-center">
              <p
                className="text-xs font-bold tracking-[0.14em] uppercase"
                style={{ color: brand.acid }}
              >
                Podium final
              </p>
              <motion.p
                initial={{ opacity: 0, scale: 0.85 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ ...POP, delay: 0.1 }}
                className="font-display mt-1 text-4xl font-black text-white"
              >
                {winnerName ? `Victoire de ${winnerName} !` : "Fin du Mode Blindé"}
              </motion.p>
            </div>
          )}
        </motion.div>

        {/* Classement en direct */}
        {(bt.scores ?? []).length > 0 && (
          <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {(bt.scores ?? []).slice(0, 4).map((sc, idx) => {
              const isWinner = bt.winnerId === sc.guestId;
              return (
                <motion.div
                  key={sc.guestId}
                  // mesure du layout seulement quand le rang change (pas à chaque tic du chrono)
                  layout
                  layoutDependency={idx}
                  variants={POP_ITEM}
                  initial="hidden"
                  animate="show"
                  transition={{ layout: { duration: 0.35, ease: EASE_OUT } }}
                >
                  <motion.div
                    animate={{ scale: isWinner ? 1.05 : 1 }}
                    transition={POP}
                    className="flex items-center justify-between rounded-2xl border px-3.5 py-2"
                    style={{
                      borderColor: isWinner ? brand.acid : "rgba(255,255,255,0.1)",
                      background: isWinner ? `${brand.acid}16` : "rgba(255,255,255,0.04)",
                    }}
                  >
                    <div className="min-w-0">
                      <div className="truncate text-sm font-bold text-white">
                        {idx + 1}. {sc.name}
                      </div>
                      {(sc.streak ?? 0) >= 2 && (
                        <div className="text-[11px] font-semibold" style={{ color: brand.teal }}>
                          Série ×{sc.streak}
                        </div>
                      )}
                    </div>
                    <div className="text-right font-mono">
                      <div className="text-base font-black text-white tabular-nums">
                        <Bump value={sc.score ?? ""} />
                      </div>
                      {(sc.delta ?? 0) > 0 && (
                        <div className="text-[11px] font-bold" style={{ color: brand.acid }}>
                          <Bump value={`${sc.score}-${sc.delta}`}>+{sc.delta}</Bump>
                        </div>
                      )}
                    </div>
                  </motion.div>
                </motion.div>
              );
            })}
          </div>
        )}
      </div>
    </motion.section>
  );
}
