"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePartyStore } from "@/store/party";
import type { DeezyConnection } from "@/lib/ws";
import { brand } from "@/design/tokens";
import { startDictation, dictationAvailable, type DictationHandle } from "@/lib/voice/dictation";
import { startVad, type VadHandle } from "@/lib/voice/vad";

interface Props {
  conn: DeezyConnection | null;
  guestId: string;
}

export function BlindtestRemote({ conn, guestId }: Props) {
  const bt = usePartyStore((s) => s.blindtest);
  const [buzzed, setBuzzed] = useState(false);
  const [answer, setAnswer] = useState("");
  const [listening, setListening] = useState(false);
  const [vadActive, setVadActive] = useState(false);
  const vadStartRef = useRef<number | null>(null);
  const vadRef = useRef<VadHandle | null>(null);
  const dictRef = useRef<DictationHandle | null>(null);

  const active = Boolean(bt && bt.phase !== "idle");
  const canPlay =
    active &&
    (bt?.phase === "listening" || bt?.phase === "answering") &&
    (!bt?.eligible || bt.eligible.includes(guestId));

  const playablePhase = bt?.phase === "listening" || bt?.phase === "answering";

  // Réinitialise uniquement au changement de manche ou en sortie de phase de réponse
  // (ne surtout pas couper la dictée quand la phase passe de "listening" à "answering" au buzz)
  useEffect(() => {
    setBuzzed(false);
    setAnswer("");
    setListening(false);
    vadStartRef.current = null;
    dictRef.current?.stop();
    dictRef.current = null;
  }, [bt?.round, playablePhase]);

  // VAD micro optionnel pendant l'écoute
  const toggleVad = useCallback(async () => {
    if (vadRef.current) {
      vadRef.current.stop();
      vadRef.current = null;
      setVadActive(false);
      return;
    }
    if (!conn) return;
    const h = await startVad(() => conn.clock.now(), {
      onSpeechStart: (ts) => {
        vadStartRef.current = ts;
        conn.send("voice.vad", { event: "start", ts });
      },
      onSpeechEnd: (ts) => {
        conn.send("voice.vad", { event: "end", ts });
      },
    });
    if (h) {
      vadRef.current = h;
      setVadActive(true);
    }
  }, [conn]);

  useEffect(() => {
    return () => {
      vadRef.current?.stop();
      dictRef.current?.stop();
    };
  }, []);

  if (!bt || bt.phase === "idle") return null;

  const myScore = (bt.scores ?? []).find((s) => s.guestId === guestId);

  const sendAnswer = (text: string) => {
    const clean = text.trim();
    if (!clean || !conn) return;
    const ts = conn.clock.now();
    conn.send("game.answer", {
      text: clean,
      ts,
      vadStartTs: vadStartRef.current ?? ts,
    });
    setAnswer("");
    setBuzzed(false);
  };

  const handleBuzz = () => {
    if (!conn || !canPlay) return;
    const ts = conn.clock.now();
    vadStartRef.current = ts;
    conn.send("game.buzz", { ts });
    setBuzzed(true);
    navigator.vibrate?.(25);
    if (dictationAvailable()) {
      setListening(true);
      dictRef.current = startDictation({
        lang: "fr",
        onPartial: (t) => setAnswer(t),
        onFinal: (t) => {
          setListening(false);
          sendAnswer(t);
        },
        onError: () => setListening(false),
        onEnd: () => setListening(false),
      });
    }
  };

  return (
    <section
      aria-label="Buzzer Mode Blindé"
      className="flex flex-col gap-3 rounded-3xl border border-white/15 bg-black/50 p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <div>
          <span
            className="rounded-full px-2.5 py-0.5 text-[10px] font-bold tracking-[0.12em] uppercase"
            style={{ background: brand.purple, color: "#FFFFFF" }}
          >
            Blindé · {bt.round}/{bt.totalRounds}
          </span>
          <p className="mt-1 text-sm font-bold text-white">{bt.roundLabel}</p>
        </div>
        <div className="text-right font-mono">
          <div className="text-xl font-black text-white tabular-nums">
            {myScore?.score ?? 0} pts
          </div>
          {myScore && (myScore.streak ?? 0) >= 2 && (
            <div className="text-[11px] font-bold" style={{ color: brand.teal }}>
              Série ×{myScore.streak}
            </div>
          )}
        </div>
      </div>

      <p className="text-xs text-white/75">{bt.question}</p>

      {canPlay ? (
        <>
          <button
            type="button"
            onClick={handleBuzz}
            className="mx-auto flex h-28 w-28 flex-col items-center justify-center rounded-full text-sm font-black tracking-wider uppercase shadow-xl transition active:scale-95"
            style={{
              background: buzzed ? brand.acid : brand.purple,
              color: buzzed ? "#0F0D13" : "#FFFFFF",
              boxShadow: `0 0 36px ${buzzed ? brand.acid : brand.purple}66`,
            }}
          >
            <span>{listening ? "Parle !" : buzzed ? "Réponds" : "BUZZ"}</span>
          </button>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendAnswer(answer);
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={answer}
              onChange={(e) => setAnswer(e.target.value)}
              placeholder="Titre, artiste, prénom ou année…"
              aria-label="Ta réponse au blind test"
              className="flex-1 rounded-full border border-white/15 bg-white/5 px-3.5 py-2 text-sm text-white placeholder:text-white/40 focus:border-[#96F9F3] focus:outline-none"
            />
            <button
              type="submit"
              className="rounded-full px-4 py-2 text-xs font-bold uppercase"
              style={{ background: brand.teal, color: "#0F0D13" }}
            >
              Valider
            </button>
          </form>

          <button
            type="button"
            onClick={() => void toggleVad()}
            className="self-center rounded-full border border-white/15 px-3 py-1 text-[11px] font-medium text-white/75"
          >
            {vadActive ? "Micro mains-libres (VAD) actif" : "Activer le micro mains-libres (VAD)"}
          </button>
        </>
      ) : bt.phase === "reveal" && bt.reveal ? (
        <div className="rounded-2xl bg-white/5 p-3 text-center">
          <p className="text-xs text-white/60">C&apos;était</p>
          <p className="text-base font-black text-white">{bt.reveal.title}</p>
          <p className="text-sm font-semibold" style={{ color: brand.teal }}>
            {bt.reveal.artist}
          </p>
        </div>
      ) : (
        <p className="text-center text-xs text-white/60">
          {bt.phase === "final" ? "Partie terminée — bravo !" : "En attente de la manche…"}
        </p>
      )}
    </section>
  );
}
