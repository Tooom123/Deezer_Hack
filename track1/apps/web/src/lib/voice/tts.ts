"use client";

import { useEffect } from "react";
import type { DjSay } from "@/protocol/messages";
import { usePartyStore } from "@/store/party";

function pickVoice(lang: string): SpeechSynthesisVoice | null {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  const prefix = lang.slice(0, 2).toLowerCase();
  return (
    voices.find((v) => v.lang.toLowerCase().startsWith(prefix) && !v.localService) ??
    voices.find((v) => v.lang.toLowerCase().startsWith(prefix)) ??
    null
  );
}

/** Joue une réplique du DJ via ``speechSynthesis`` (repli sans clé API) ou audio Gradium. */
export function speakDj(msg: DjSay): void {
  if (typeof window === "undefined") return;
  if (msg.audioUrl) {
    const audio = new Audio(msg.audioUrl);
    // Lecture bloquée (pas de geste) ou réplique expirée : repli sur la voix du navigateur
    void audio.play().catch(() => speakDj({ ...msg, audioUrl: null }));
    return;
  }
  if (!("speechSynthesis" in window)) return;
  try {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(msg.text);
    u.lang = msg.tts?.lang ?? (msg.lang === "pt" ? "pt-BR" : "fr-FR");
    u.rate = msg.tts?.rate ?? 1.08;
    u.pitch = msg.tts?.pitch ?? 1.04;
    const voice = pickVoice(u.lang);
    if (voice) u.voice = voice;
    window.speechSynthesis.speak(u);
  } catch {
    // Certains navigateurs bloquent speechSynthesis sans geste préalable : les sous-titres restent visibles.
  }
}

/** Branche la voix du DJ sur les événements ``dj.say`` de la Scène. */
export function useStageVoice(enabled: boolean): void {
  const conn = usePartyStore((s) => s.conn);
  useEffect(() => {
    if (!conn || !enabled) return;
    const off = conn.on("dj.say", (d) => speakDj(d));
    return () => {
      off();
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [conn, enabled]);
}
