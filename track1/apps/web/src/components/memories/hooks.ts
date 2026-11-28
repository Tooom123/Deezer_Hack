"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ensureDeezyId, storedDeezyId } from "@/lib/memories";

/** Profil de ce téléphone : affiché tout de suite s'il est connu, vérifié ensuite. */
export function useMe(): { id: string | null; failed: boolean; retry: () => void } {
  const [id, setId] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    setFailed(false);
    const known = storedDeezyId();
    if (known) setId(known);
    ensureDeezyId()
      .then((value) => {
        if (alive) setId(value);
      })
      .catch(() => {
        if (alive) setFailed(true);
      });
    return () => {
      alive = false;
    };
  }, [attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { id, failed, retry };
}

const cache = new Map<string, unknown>();

export interface Resource<T> {
  data: T | null;
  error: string | null;
  loading: boolean;
  refresh: () => Promise<void>;
  /** Mise à jour locale immédiate (réaction, carte ajoutée) avant la réponse du serveur. */
  mutate: (fn: (prev: T) => T) => void;
}

/**
 * Lecture d'une ressource avec cache en mémoire : en changeant d'onglet, l'écran s'affiche
 * tout de suite avec les dernières données connues, puis se rafraîchit.
 */
export function useResource<T>(key: string | null, fetcher: () => Promise<T>): Resource<T> {
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;
  const keyRef = useRef(key);
  const [data, setData] = useState<T | null>(() =>
    key ? ((cache.get(key) as T | undefined) ?? null) : null,
  );
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    if (!key) return;
    setLoading(true);
    try {
      const next = await fetcherRef.current();
      cache.set(key, next);
      if (keyRef.current === key) {
        setData(next);
        setError(null);
      }
    } catch (err) {
      if (keyRef.current === key) {
        setError(err instanceof Error ? err.message : "Chargement impossible");
      }
    } finally {
      if (keyRef.current === key) setLoading(false);
    }
  }, [key]);

  useEffect(() => {
    keyRef.current = key;
    setData(key ? ((cache.get(key) as T | undefined) ?? null) : null);
    setError(null);
    if (!key) return;
    void refresh();
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [key, refresh]);

  const mutate = useCallback(
    (fn: (prev: T) => T) => {
      setData((prev) => {
        if (prev === null) return prev;
        const next = fn(prev);
        if (key) cache.set(key, next);
        return next;
      });
    },
    [key],
  );

  return { data, error, loading, refresh, mutate };
}

/** Petit message de confirmation, effacé tout seul. */
export function useToast(): { message: string | null; show: (message: string) => void } {
  const [message, setMessage] = useState<string | null>(null);
  const timer = useRef<number | null>(null);

  const show = useCallback((next: string) => {
    setMessage(next);
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setMessage(null), 2400);
  }, []);

  useEffect(
    () => () => {
      if (timer.current) window.clearTimeout(timer.current);
    },
    [],
  );

  return { message, show };
}

/** Heure courante rafraîchie régulièrement (pastilles « il y a 8 min », compte à rebours). */
export function useNow(intervalMs = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
  return now;
}
