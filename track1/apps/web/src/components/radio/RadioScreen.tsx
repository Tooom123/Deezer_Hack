"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ConnectionGate, LiveBadge } from "@/components/ui/ConnectionState";
import { Signature } from "@/components/ui/primitives";
import { useConnection } from "@/lib/useConnection";
import { useStagePlayer } from "@/lib/audio/useStagePlayer";
import { usePartyStore } from "@/store/party";
import { brand } from "@/design/tokens";

const REACTIONS = [
  { emoji: "🔥", label: "Feu" },
  { emoji: "💃", label: "Danse" },
  { emoji: "🎤", label: "Chant" },
  { emoji: "❤️", label: "Cœur" },
  { emoji: "🙌", label: "Bravo" },
] as const;

export function RadioScreen({ code }: { code: string }) {
  useConnection(code, "radio", { hello: { name: "Auditeur Radio" } });
  const audio = useStagePlayer();
  const track = usePartyStore((s) => s.track);
  const partyTitle = usePartyStore((s) => s.party?.title);
  const tick = usePartyStore((s) => s.tick);
  const caption = usePartyStore((s) => s.caption);
  const guests = usePartyStore((s) => s.guests);
  const conn = usePartyStore((s) => s.conn);
  const [bursts, setBursts] = useState<{ id: number; emoji: string }[]>([]);

  const u = Math.round(tick?.u ?? 0);
  const onFloor = Object.values(guests).filter((g) => g.kind !== "radio" && g.connected).length;
  const listeners = Object.values(guests).filter((g) => g.kind === "radio" && g.connected).length;

  const sendReaction = (emoji: string) => {
    conn?.send("reaction.emoji", { emoji });
    const id = Date.now() + Math.random();
    setBursts((prev) => [...prev.slice(-10), { id, emoji }]);
    window.setTimeout(() => {
      setBursts((prev) => prev.filter((b) => b.id !== id));
    }, 1400);
  };

  return (
    <ConnectionGate code={code}>
      <main className="theme-night relative flex min-h-dvh flex-col items-center justify-between overflow-hidden bg-[#0F0D13] px-5 py-8 text-white">
        <LiveBadge />

        {/* En-tête */}
        <header className="mt-6 text-center">
          <p
            className="text-xs font-extrabold tracking-[0.18em] uppercase"
            style={{ color: brand.teal }}
          >
            Radio Deezy · {partyTitle || `Soirée ${code}`}
          </p>
          <p className="mt-1 text-xs text-white/60">
            {onFloor} sur la piste · {listeners} à l&apos;écoute
          </p>
        </header>

        {/* Carte lecteur synchronisé */}
        <section className="relative my-6 w-full max-w-md space-y-6 rounded-[28px] border border-white/10 bg-white/[0.04] p-6 text-center backdrop-blur-lg">
          {track?.cover ? (
            <img
              src={track.cover}
              alt={track.title}
              className="mx-auto h-52 w-52 rounded-3xl object-cover shadow-2xl ring-1 ring-white/15"
            />
          ) : (
            <div
              className="mx-auto flex h-52 w-52 items-center justify-center rounded-3xl font-display text-5xl font-black"
              style={{ background: `${brand.purple}33`, color: brand.purple }}
            >
              ♪
            </div>
          )}

          <div>
            <h1 className="font-display text-2xl leading-tight font-black">
              {track ? track.title : "En attente du prochain titre…"}
            </h1>
            <p className="mt-0.5 truncate text-base font-semibold text-white/70">
              {track ? track.artist : "Flux synchronisé en temps serveur"}
            </p>
          </div>

          {/* Unisson en direct */}
          <div className="flex items-center justify-center gap-4 rounded-2xl bg-black/40 px-4 py-3">
            <span className="text-xs font-bold tracking-[0.14em] text-white/60 uppercase">
              Ambiance
            </span>
            <span
              className="font-display text-3xl font-black tabular-nums"
              style={{ color: u >= 70 ? brand.acid : brand.purple }}
            >
              {u}
            </span>
          </div>

          {/* Sous-titres DJ teal */}
          {caption?.text && (
            <p
              className="rounded-2xl border px-4 py-2 text-sm font-semibold"
              style={{
                borderColor: `${brand.teal}55`,
                background: `${brand.teal}16`,
                color: brand.teal,
              }}
            >
              DJ : « {caption.text} »
            </p>
          )}

          {/* Bouton son */}
          {!audio.unlocked && (
            <button
              type="button"
              onClick={() => void audio.unlock()}
              className="w-full rounded-full py-3.5 text-sm font-extrabold tracking-wide text-white uppercase shadow-lg transition active:scale-95"
              style={{ background: brand.purple }}
            >
              Écouter en direct synchronisé
            </button>
          )}

          {/* Pluie de réactions */}
          <div className="pointer-events-none absolute inset-x-0 bottom-20 flex justify-center gap-2">
            <AnimatePresence>
              {bursts.map((b) => (
                <motion.span
                  key={b.id}
                  initial={{ opacity: 0, y: 12, scale: 0.6 }}
                  animate={{ opacity: 1, y: -56, scale: 1.35 }}
                  exit={{ opacity: 0, y: -90 }}
                  transition={{ duration: 1.1 }}
                  className="text-3xl"
                >
                  {b.emoji}
                </motion.span>
              ))}
            </AnimatePresence>
          </div>

          {/* Barre de réactions */}
          <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
            {REACTIONS.map((r) => (
              <button
                key={r.label}
                type="button"
                onClick={() => sendReaction(r.emoji)}
                aria-label={`Envoyer la réaction ${r.label}`}
                className="flex h-10 items-center gap-1 rounded-full border border-white/15 bg-white/5 px-3 text-xs font-bold text-white transition hover:scale-105 hover:bg-white/15 active:scale-95"
              >
                <span>{r.label}</span>
              </button>
            ))}
          </div>
        </section>

        <footer className="text-center">
          <Signature />
        </footer>
      </main>
    </ConnectionGate>
  );
}
