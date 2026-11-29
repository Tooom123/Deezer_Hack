"use client";

import { useEffect, useState } from "react";
import type { NightBrief, ProfileFeed } from "@/components/memories/types";
import { memoriesApi, storedDeezyId } from "@/lib/memories";
import { store, useDemoStore, type SavedNight } from "./data";

/**
 * Les soirées de ce téléphone : l'historique Souvenirs (s'il a déjà dansé quelque part)
 * et les soirées enregistrées ici à la fin, sans doublon.
 */
export function useMyNights(): { nights: NightBrief[]; localOnly: SavedNight[] } {
  const saved = useDemoStore(store.nights) ?? [];
  const [nights, setNights] = useState<NightBrief[]>([]);

  useEffect(() => {
    const id = storedDeezyId();
    if (!id) return;
    memoriesApi
      .feed(id)
      .then((f: ProfileFeed) => setNights(f.nights))
      .catch(() => {});
  }, []);

  const knownIds = new Set(nights.map((n) => n.id));
  return { nights, localOnly: saved.filter((s) => !s.nightId || !knownIds.has(s.nightId)) };
}
