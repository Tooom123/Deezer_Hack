"use client";

import { motion } from "framer-motion";
import { useCallback, useEffect, useRef, useState } from "react";
import { Bump, POP, PRESS } from "@/components/ui/motion";
import { usePartyStore } from "@/store/party";
import type { DeezyConnection } from "@/lib/ws";
import {
  PTT_SAMPLE_RATE,
  pttAudioSupported,
  startPttAudio,
  type PttRecorderHandle,
} from "@/lib/sensors/pttAudio";
import { startDictation, dictationAvailable, type DictationHandle } from "@/lib/voice/dictation";
import { startVad, type VadHandle } from "@/lib/voice/vad";

interface Props {
  conn: DeezyConnection | null;
  guestId: string;
}

const RING = 2 * Math.PI * 68;

export function BlindtestRemote({ conn, guestId }: Props) {
  const bt = usePartyStore((s) => s.blindtest);
  const [buzzed, setBuzzed] = useState(false);
  const [answer, setAnswer] = useState("");
  const [listening, setListening] = useState(false);
  const [vadActive, setVadActive] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const vadStartRef = useRef<number | null>(null);
  const vadRef = useRef<VadHandle | null>(null);
  const dictRef = useRef<DictationHandle | null>(null);
  const recRef = useRef<PttRecorderHandle | null>(null);
  const pressingRef = useRef(false);
  const [voiceNote, setVoiceNote] = useState<string | null>(null);
  const [browserStt, setBrowserStt] = useState(false);
  const ringRef = useRef<SVGCircleElement>(null);

  const active = Boolean(bt && bt.phase !== "idle");
  const canPlay =
    active &&
    (bt?.phase === "listening" || bt?.phase === "answering") &&
    (!bt?.eligible || bt.eligible.includes(guestId));

  const playablePhase = bt?.phase === "listening" || bt?.phase === "answering";
  const deadlineTs = bt?.deadlineTs ?? null;

  // Réinitialise uniquement au changement de manche ou en sortie de phase de réponse
  // (ne surtout pas couper la dictée quand la phase passe de "listening" à "answering" au buzz)
  useEffect(() => {
    setBuzzed(false);
    setAnswer("");
    setListening(false);
    vadStartRef.current = null;
    dictRef.current?.stop();
    dictRef.current = null;
    pressingRef.current = false;
    recRef.current?.stop();
    recRef.current = null;
    setVoiceNote(null);
  }, [bt?.round, playablePhase]);

  useEffect(() => {
    if (!conn) return;
    return conn.on("voice.transcript", (msg) => {
      if (msg.purpose !== "answer") return;
      if (msg.engine === "none") {
        setBrowserStt(true);
        setVoiceNote("Réponse vocale indisponible : tape ta réponse.");
      } else if (msg.ok && msg.text) {
        setVoiceNote(`Entendu : « ${msg.text} »`);
      } else {
        setVoiceNote("Pas compris : maintiens le bouton en parlant, ou tape ta réponse.");
      }
    });
  }, [conn]);

  useEffect(() => {
    const ring = ringRef.current;
    if (!conn || !deadlineTs || !canPlay) {
      setSecondsLeft(null);
      if (ring) ring.style.strokeDashoffset = "0";
      return;
    }
    const total = Math.max(1, deadlineTs - conn.clock.now());
    const tick = () => {
      const left = Math.max(0, deadlineTs - conn.clock.now());
      setSecondsLeft(Math.ceil(left / 1000));
      if (ring) ring.style.strokeDashoffset = `${RING * (1 - left / total)}`;
    };
    tick();
    const id = window.setInterval(tick, 200);
    return () => window.clearInterval(id);
  }, [conn, deadlineTs, canPlay]);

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
      recRef.current?.stop();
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

  const serverStt = !browserStt && pttAudioSupported();

  const pressBuzz = async () => {
    if (!conn || !canPlay || pressingRef.current) return;
    const ts = conn.clock.now();
    vadStartRef.current = ts;
    conn.send("game.buzz", { ts });
    setBuzzed(true);
    setVoiceNote(null);
    navigator.vibrate?.(25);
    if (serverStt) {
      pressingRef.current = true;
      setListening(true);
      let utterance = "";
      const handle = await startPttAudio({
        onChunk: (pcm, seq, final) =>
          conn.send("voice.audio", {
            utterance,
            purpose: "answer",
            seq,
            sampleRate: PTT_SAMPLE_RATE,
            pcm,
            final,
            ts,
          }),
        onError: (reason) => {
          pressingRef.current = false;
          setListening(false);
          setVoiceNote(
            reason === "denied"
              ? "Micro refusé : tape ta réponse."
              : "Micro indisponible : tape ta réponse.",
          );
        },
      });
      if (!handle) return;
      utterance = handle.utterance;
      if (pressingRef.current) {
        recRef.current = handle;
      } else {
        handle.stop();
        setListening(false);
      }
      return;
    }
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

  const releaseBuzz = () => {
    if (!pressingRef.current) return;
    pressingRef.current = false;
    const rec = recRef.current;
    recRef.current = null;
    if (!rec) return;
    rec.stop();
    setListening(false);
    setVoiceNote("Transcription…");
  };

  return (
    <section
      aria-label="Buzzer Mode Blindé"
      className="rise-in mt-4 flex flex-col gap-4 rounded-card bg-game-blue p-4 text-white"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="tabular text-sm font-semibold text-white/85">
            Blindé · manche {bt.round}/{bt.totalRounds}
          </p>
          <h2 className="mt-1 text-2xl font-extrabold leading-none">{bt.roundLabel}</h2>
        </div>
        <div className="shrink-0 text-right">
          <p className="tabular inline-block -rotate-3 rounded-tag border-2 border-black bg-acid px-2 py-1 font-display text-lg font-extrabold leading-none text-black">
            <Bump value={myScore?.score ?? 0} /> PTS
          </p>
          {myScore && (myScore.streak ?? 0) >= 2 && (
            <p className="tabular mt-2 text-xs font-semibold">
              Série ×<Bump value={myScore.streak ?? 0} />
            </p>
          )}
        </div>
      </div>

      <p className="text-sm text-white/85">{bt.question}</p>

      {canPlay ? (
        <>
          <div className="relative mx-auto grid h-36 w-36 place-items-center">
            <svg
              viewBox="0 0 144 144"
              className="pointer-events-none absolute inset-0 -rotate-90"
              aria-hidden
            >
              <circle
                cx="72"
                cy="72"
                r="68"
                fill="none"
                stroke="currentColor"
                strokeOpacity="0.25"
                strokeWidth="6"
              />
              <circle
                ref={ringRef}
                cx="72"
                cy="72"
                r="68"
                fill="none"
                stroke="currentColor"
                strokeWidth="6"
                strokeLinecap="round"
                strokeDasharray={RING}
                className="transition-[stroke-dashoffset] duration-base ease-linear"
              />
            </svg>
            <motion.button
              type="button"
              whileTap={{ scale: 0.92, transition: { type: "spring", stiffness: 700, damping: 28 } }}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture?.(e.pointerId);
                void pressBuzz();
              }}
              onPointerUp={releaseBuzz}
              onPointerCancel={releaseBuzz}
              onContextMenu={(e) => e.preventDefault()}
              onClick={(e) => {
                if (e.detail === 0) {
                  void pressBuzz();
                  releaseBuzz();
                }
              }}
              style={{ WebkitTouchCallout: "none", WebkitUserSelect: "none" }}
              className={`grid h-28 w-28 touch-none select-none place-items-center rounded-full border-2 border-black font-display text-3xl font-extrabold leading-none text-black shadow-[0_6px_0_#000] transition-[background-color,box-shadow,translate] duration-instant ease-out active:translate-y-1 active:shadow-[0_2px_0_#000] ${
                buzzed ? "bg-acid" : "bg-white"
              }`}
            >
              {listening ? "Parle !" : buzzed ? "Réponds" : "Buzz"}
            </motion.button>
          </div>
          {secondsLeft != null && (
            <p className="tabular -mt-2 text-center text-sm font-semibold">
              {secondsLeft} s pour répondre
            </p>
          )}
          {(voiceNote || serverStt) && (
            <p role="status" className="-mt-2 text-center text-sm text-white/85">
              {voiceNote ?? "Maintiens le bouton et dis ta réponse"}
            </p>
          )}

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
              className="h-12 min-w-0 flex-1 rounded-field border-2 border-transparent bg-white px-4 text-base font-medium text-black caret-black transition-colors duration-quick placeholder:text-black/55 focus:border-black focus-visible:outline-none"
            />
            <motion.button
              type="submit"
              {...PRESS}
              className="h-12 shrink-0 rounded-field bg-black px-5 text-sm font-bold text-white"
            >
              Valider
            </motion.button>
          </form>

          <button
            type="button"
            onClick={() => void toggleVad()}
            aria-pressed={vadActive}
            className="self-center text-sm font-semibold underline underline-offset-4"
          >
            {vadActive ? "Micro mains-libres actif" : "Activer le micro mains-libres"}
          </button>
        </>
      ) : bt.phase === "reveal" && bt.reveal ? (
        <motion.div
          key={bt.round}
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={POP}
          className="rounded-card bg-black/25 p-3 text-center"
        >
          <p className="text-sm text-white/85">C&apos;était</p>
          <p className="mt-1 font-display text-2xl font-extrabold leading-none">
            {bt.reveal.title}
          </p>
          <p className="mt-1 font-semibold">{bt.reveal.artist}</p>
        </motion.div>
      ) : (
        <p className="text-center text-sm text-white/85">
          {bt.phase === "final" ? "Partie terminée — bravo !" : "En attente de la manche…"}
        </p>
      )}
    </section>
  );
}
