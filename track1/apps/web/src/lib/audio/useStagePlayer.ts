"use client";

import { useEffect, useState } from "react";
import { PreviewPlayer } from "./player";
import { SdkPlayer } from "./sdkPlayer";
import {
  canLoginHere,
  loadDeezerSession,
  startDeezerLogin,
  type DeezerSessionInfo,
} from "./deezerSession";
import { usePartyStore } from "@/store/party";

export type StagePlayer = PreviewPlayer | SdkPlayer;

let shared: StagePlayer | null = null;

/** Lecteur partagé de la page (Scène ou Radio), pour les lumières et le ducking. */
export function stagePlayer(): StagePlayer | null {
  return shared;
}

export interface DeezerLoginState {
  /** PLAYER=sdk demandé par le serveur */
  wanted: boolean;
  /** compte Deezer connecté sur cette Scène */
  connected: boolean;
  /** la connexion n'est possible que sur http://localhost:3000 (callback enregistré) */
  canLogin: boolean;
  login: () => void;
}

/**
 * Relie le lecteur au flux du serveur : précharge à `player.load`, programme à l'heure serveur,
 * baisse la musique quand le DJ parle. Lecteur SDK Deezer (titres complets) si `PLAYER=sdk` et
 * Scène connectée ; sinon extraits 30 s en WebAudio.
 */
export function useStagePlayer(): {
  unlocked: boolean;
  unlock: () => Promise<void>;
  error: string | null;
  deezer: DeezerLoginState;
} {
  const conn = usePartyStore((s) => s.conn);
  const wantSdk = usePartyStore(
    (s) => s.party?.adapters?.find((a) => a.name === "player")?.impl === "sdk",
  );
  const [unlocked, setUnlocked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [session, setSession] = useState<DeezerSessionInfo | null>(null);

  useEffect(() => {
    if (!wantSdk) return;
    let alive = true;
    void loadDeezerSession().then((s) => {
      if (alive) setSession(s);
    });
    return () => {
      alive = false;
    };
  }, [wantSdk]);

  const useSdk = wantSdk && !!session?.authenticated;

  useEffect(() => {
    if (!conn) return;
    const player: StagePlayer = useSdk ? new SdkPlayer(conn.clock) : new PreviewPlayer(conn.clock);
    shared = player;
    // Débogage (dev uniquement) : état du lecteur lisible depuis les tests de bout en bout
    if (process.env.NODE_ENV !== "production") {
      (window as unknown as { __deezyPlayer?: StagePlayer }).__deezyPlayer = player;
    }
    setUnlocked(false);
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
    (player as StagePlayer & { _reschedule?: () => void })._reschedule = schedule;
    return () => {
      offCue();
      offSay();
      offCtl();
      player.stopAll();
      if (player instanceof SdkPlayer) player.dispose();
      else void player.ctx?.close();
      if (shared === player) shared = null;
    };
  }, [conn, useSdk]);

  const unlock = async () => {
    const p = shared;
    if (!p) return;
    try {
      await p.unlock();
      setUnlocked(true);
      setError(null);
    } catch {
      setError(p.lastError ?? "lecture indisponible");
      return;
    }
    (p as StagePlayer & { _reschedule?: () => void })._reschedule?.();
  };

  const deezer: DeezerLoginState = {
    wanted: wantSdk,
    connected: !!session?.authenticated,
    canLogin: canLoginHere(session) && !!session?.configured,
    login: () => {
      if (session) startDeezerLogin(session);
    },
  };

  return { unlocked, unlock, error, deezer };
}
