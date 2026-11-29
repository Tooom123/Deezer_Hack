"use client";

import { useEffect, useState } from "react";
import { api } from "./api";

/**
 * URL joignable pour le QR code : URL publique (tunnel / PUBLIC_URL) en priorité,
 * sinon l'origine du navigateur. Une origine « localhost » n'est pas joignable par un téléphone :
 * on le signale à l'écran.
 */
export function joinUrl(
  code: string,
  publicUrl: string | null | undefined,
): { url: string; reachable: boolean } {
  const base = (publicUrl || (typeof window !== "undefined" ? window.location.origin : "")).replace(
    /\/$/,
    "",
  );
  const local = /\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/.test(base);
  return { url: `${base}/join/${code}`, reachable: !local };
}

let configUrl: Promise<string | null> | null = null;

/**
 * Comme `joinUrl`, mais tant que le WebSocket n'a pas donné l'URL publique (connexion en cours,
 * ou page servie derrière un proxy qui ne relaie pas /ws), on la demande en HTTP à /api/config.
 */
export function useJoinUrl(code: string, partyPublicUrl: string | null | undefined) {
  const [fallback, setFallback] = useState<string | null>(null);
  useEffect(() => {
    if (partyPublicUrl) return;
    configUrl ??= api
      .config()
      .then((c) => c.publicUrl)
      .catch(() => {
        configUrl = null;
        return null;
      });
    let alive = true;
    void configUrl.then((u) => alive && setFallback(u));
    return () => {
      alive = false;
    };
  }, [partyPublicUrl]);
  return joinUrl(code, partyPublicUrl || fallback);
}
