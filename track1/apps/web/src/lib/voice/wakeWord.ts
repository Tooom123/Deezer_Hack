"use client";

import { useEffect, useState } from "react";
import { dictationAvailable, startDictation, type DictationHandle } from "./dictation";
import { usePartyStore } from "@/store/party";

const WAKE_RE = /\b(?:h[eé]|hey|eh|ei|ok|salut)?\s*deezy\b[\s,!.:-]*(.*)$/i;

/**
 * Détection continue du mot d'activation « Hé Deezy » sur la Scène via Web Speech API.
 *
 * Emplacement prévu pour openWakeWord (WASM / ONNX côté navigateur) : remplacer `startDictation`
 * par un AudioWorklet + modèle `hey_deezy.onnx` qui ouvre la capture vers Gradium ASR dès que
 * le score dépasse 0,65 (voir `docs/INTEGRATIONS.md`).
 */
export function useWakeWord(active: boolean): {
  supported: boolean;
  listening: boolean;
  lastHeard: string | null;
} {
  const conn = usePartyStore((s) => s.conn);
  const lang = usePartyStore((s) => s.party?.lang ?? "fr");
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [lastHeard, setLastHeard] = useState<string | null>(null);

  useEffect(() => {
    setSupported(dictationAvailable());
  }, []);

  useEffect(() => {
    if (!active || !conn || !dictationAvailable()) {
      setListening(false);
      return;
    }
    let stopped = false;
    let handle: DictationHandle | null = null;

    const launch = () => {
      if (stopped) return;
      handle = startDictation({
        lang,
        continuous: true,
        onFinal: (text) => {
          const m = WAKE_RE.exec(text);
          if (!m) return;
          const cmd = (m[1] ?? "").trim();
          setLastHeard(text);
          if (cmd) {
            conn.send("intent.text", { text: cmd, source: "wake" });
          }
        },
        onError: () => setListening(false),
        onEnd: () => {
          if (!stopped) window.setTimeout(launch, 600);
        },
      });
      setListening(handle !== null);
    };

    launch();
    return () => {
      stopped = true;
      handle?.abort();
      setListening(false);
    };
  }, [active, conn, lang]);

  return { supported, listening, lastHeard };
}
