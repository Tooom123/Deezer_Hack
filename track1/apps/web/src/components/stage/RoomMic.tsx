"use client";

/**
 * Micro de la salle (si l'écran en a un) pendant le blind test : quand quelqu'un parle, la
 * phrase part à Gradium (même canal que les téléphones, `voice.audio` « answer »), puis le
 * serveur retrouve qui a parlé : le prénom dit avant la réponse (« Tom : Stromae »), sinon
 * le dernier qui a buzzé. Gradium ne reconnaît pas les voix : c'est le prénom qui identifie.
 */
import { useEffect, useRef, useState } from "react";
import { PTT_SAMPLE_RATE, startPttAudio, type PttRecorderHandle } from "@/lib/sensors/pttAudio";
import { startVad, type VadHandle } from "@/lib/voice/vad";
import { serverNow } from "@/lib/usePhase";
import { usePartyStore } from "@/store/party";

export function RoomMic() {
  const conn = usePartyStore((s) => s.conn);
  const phase = usePartyStore((s) => s.blindtest?.phase ?? "idle");
  const [on, setOn] = useState(false);
  const [hearing, setHearing] = useState(false);
  const rec = useRef<PttRecorderHandle | null>(null);
  const listening = on && (phase === "listening" || phase === "answering");

  useEffect(() => {
    if (!listening || !conn) return;
    let vad: VadHandle | null = null;
    let alive = true;
    void startVad(serverNow, {
      onSpeechStart: (ts) => {
        if (rec.current) return;
        setHearing(true);
        let utterance = "";
        void startPttAudio({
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
        }).then((h) => {
          if (!h) return;
          utterance = h.utterance;
          rec.current = h;
        });
      },
      onSpeechEnd: () => {
        setHearing(false);
        rec.current?.stop();
        rec.current = null;
      },
    }).then((h) => {
      if (alive) vad = h;
      else h?.stop();
    });
    return () => {
      alive = false;
      vad?.stop();
      rec.current?.stop();
      rec.current = null;
      setHearing(false);
    };
  }, [listening, conn]);

  return (
    <button
      type="button"
      onClick={() => setOn((v) => !v)}
      className={`mb-1 inline-flex items-center gap-2 rounded-full px-3 py-1 text-[1.6vh] font-bold transition-colors ${
        on ? "bg-acid text-black" : "bg-surface/80 text-acid hover:bg-surface"
      }`}
      title="Pendant le blind test, l'écran écoute la salle : dites votre prénom puis la réponse"
    >
      <span
        aria-hidden
        className={`inline-block h-2 w-2 rounded-full bg-current ${hearing ? "motion-safe:animate-pulse" : ""}`}
      />
      {on
        ? listening
          ? hearing
            ? "J'écoute la salle…"
            : "Micro de la salle : « prénom + réponse »"
          : "Micro de la salle prêt (blind test)"
        : "Activer le micro de la salle"}
    </button>
  );
}
