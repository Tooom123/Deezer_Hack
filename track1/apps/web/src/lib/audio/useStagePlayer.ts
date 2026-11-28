"use client";

import { useEffect, useState } from "react";
import { PreviewPlayer } from "./player";
import { usePartyStore } from "@/store/party";

let shared: PreviewPlayer | null = null;

/** Lecteur partagé de la page (Scène ou Radio), pour les lumières et le ducking. */
export function stagePlayer(): PreviewPlayer | null {
  return shared;
}

/**
 * Relie le lecteur WebAudio au flux du serveur : précharge à `player.load`, programme à l'heure
 * serveur, baisse la musique quand le DJ parle. Renvoie l'état et la fonction de déblocage.
 */
export function useStagePlayer(): {
  unlocked: boolean;
  unlock: () => Promise<void>;
  error: string | null;
} {
  const conn = usePartyStore((s) => s.conn);
  const [unlocked, setUnlocked] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!conn) return;
    const player = new PreviewPlayer(conn.clock);
    shared = player;
    const schedule = () => {
      const s = usePartyStore.getState();
      const cue = s.cue;
      if (!cue) return;
      void player.preload(cue.track.id, cue.track.audioUrl);
      if (player.ready) {
        void player
          .schedule({
            track: cue.track,
            startAtServerTs: cue.startAtServerTs,
            fadeMs: cue.fadeMs,
            rate: cue.rate,
          })
          .then(() => {
            setError(player.lastError);
          });
      }
    };
    const offCue = usePartyStore.subscribe((s, prev) => {
      if (s.cue !== prev.cue) schedule();
      const v = s.tick?.volume;
      if (v != null && v !== prev.tick?.volume) player.setVolume(v);
    });
    const offSay = conn.on("dj.say", (d) => player.duckFor(d.durationMs + 200));
    const offCtl = conn.on("player.control", (d) => {
      if (d.action === "volume" && d.value != null) player.setVolume(d.value);
      if (d.action === "stop") player.stopAll();
    });
    (player as PreviewPlayer & { _reschedule?: () => void })._reschedule = schedule;
    return () => {
      offCue();
      offSay();
      offCtl();
      player.stopAll();
      void player.ctx?.close();
      if (shared === player) shared = null;
    };
  }, [conn]);

  const unlock = async () => {
    const p = shared;
    if (!p) return;
    await p.unlock();
    setUnlocked(true);
    (p as PreviewPlayer & { _reschedule?: () => void })._reschedule?.();
  };

  return { unlocked, unlock, error };
}
