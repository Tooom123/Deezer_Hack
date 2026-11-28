"use client";

import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { usePartyStore } from "@/store/party";
import { brand } from "@/design/tokens";

export function BlindtestOverlay() {
  const bt = usePartyStore((s) => s.blindtest);
  const guests = usePartyStore((s) => s.guests);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!bt || bt.phase === "idle") return;
    const id = window.setInterval(() => setNow(Date.now()), 120);
    return () => window.clearInterval(id);
  }, [bt]);

  if (!bt || bt.phase === "idle") return null;

  const remainingMs = bt.deadlineTs ? Math.max(0, bt.deadlineTs - now) : 0;
  const remainingSec = Math.ceil(remainingMs / 1000);
  const progress = bt.deadlineTs ? Math.max(0, Math.min(1, remainingMs / 16000)) : 0;

  const speakingNames = (bt.speaking ?? [])
    .map((id) => guests[id]?.name)
    .filter((n): n is string => Boolean(n));

  const winnerName = bt.winnerId ? (guests[bt.winnerId]?.name ?? null) : null;

  return (
    <AnimatePresence>
      <motion.section
        key={`bt-${bt.phase}-${bt.round}`}
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 12 }}
        transition={{ duration: 0.25 }}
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
                <span className="font-mono text-sm font-semibold text-white/80">
                  Manche {bt.round}/{bt.totalRounds} · {bt.roundLabel}
                </span>
              )}
              {bt.clipSeconds != null && (
                <span
                  className="rounded-full px-2.5 py-0.5 font-mono text-xs font-bold"
                  style={{ background: `${brand.acid}22`, color: brand.acid }}
                >
                  Extrait {bt.clipSeconds}s
                </span>
              )}
            </div>

            {bt.phase === "listening" || bt.phase === "answering" ? (
              <div
                className="font-mono text-3xl font-black tabular-nums"
                style={{ color: remainingSec <= 4 ? brand.orange : brand.acid }}
              >
                {remainingSec}s
              </div>
            ) : null}
          </div>

          {/* Barre temps acid */}
          {(bt.phase === "listening" || bt.phase === "answering") && (
            <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full transition-[width] duration-150"
                style={{
                  width: `${Math.round(progress * 100)}%`,
                  background: remainingSec <= 4 ? brand.orange : brand.acid,
                }}
              />
            </div>
          )}

          {/* Question / Révélation / Podium */}
          <div className="mt-5">
            {bt.phase === "intro" && (
              <p className="font-display text-center text-4xl font-black tracking-tight text-white">
                {bt.question}
              </p>
            )}

            {(bt.phase === "listening" || bt.phase === "answering") && (
              <div className="space-y-3 text-center">
                <p className="font-display text-3xl font-black tracking-tight text-white md:text-4xl">
                  {bt.question}
                </p>
                {speakingNames.length > 0 && (
                  <div className="flex flex-wrap justify-center gap-2">
                    {speakingNames.map((n) => (
                      <span
                        key={n}
                        className="rounded-full border px-4 py-1 text-sm font-bold"
                        style={{
                          borderColor: `${brand.teal}80`,
                          background: `${brand.teal}20`,
                          color: brand.teal,
                        }}
                      >
                        {n} répond…
                      </span>
                    ))}
                  </div>
                )}
                {bt.lastWrong && (
                  <p className="text-sm font-semibold" style={{ color: brand.orange }}>
                    Raté — {bt.lastWrong}
                  </p>
                )}
              </div>
            )}

            {bt.phase === "reveal" && bt.reveal && (
              <div className="flex flex-col items-center gap-5 sm:flex-row sm:justify-center">
                {bt.reveal.cover && (
                  <img
                    src={bt.reveal.cover}
                    alt={bt.reveal.title}
                    className="h-24 w-24 rounded-2xl object-cover shadow-lg ring-2 ring-white/15"
                  />
                )}
                <div className="text-center sm:text-left">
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
                    <p className="mt-1.5 text-sm font-bold" style={{ color: brand.acid }}>
                      Point pour {winnerName} !
                    </p>
                  )}
                </div>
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
                <p className="font-display mt-1 text-4xl font-black text-white">
                  {winnerName ? `Victoire de ${winnerName} !` : "Fin du Mode Blindé"}
                </p>
              </div>
            )}
          </div>

          {/* Classement en direct */}
          {(bt.scores ?? []).length > 0 && (
            <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {(bt.scores ?? []).slice(0, 4).map((sc, idx) => {
                const isWinner = bt.winnerId === sc.guestId;
                return (
                  <div
                    key={sc.guestId}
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
                      <div className="text-base font-black text-white tabular-nums">{sc.score}</div>
                      {(sc.delta ?? 0) > 0 && (
                        <div className="text-[11px] font-bold" style={{ color: brand.acid }}>
                          +{sc.delta}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </motion.section>
    </AnimatePresence>
  );
}
