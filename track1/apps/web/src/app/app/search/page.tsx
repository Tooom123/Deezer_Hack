"use client";

import { useState } from "react";
import { AppShell, Cover, PageTitle } from "@/components/deezer/AppShell";
import { useCatalogTracks } from "@/components/deezer/data";
import { IconSearch } from "@/components/deezer/icons";

export default function DeezerSearch() {
  const tracks = useCatalogTracks();
  const [q, setQ] = useState("");
  const ql = q.trim().toLowerCase();
  const hits = ql
    ? tracks.filter((t) => t.title.toLowerCase().includes(ql) || t.artist.toLowerCase().includes(ql))
    : tracks.slice(0, 12);
  return (
    <AppShell>
      <PageTitle>Recherche</PageTitle>
      <label className="mx-4 flex h-12 items-center gap-3 rounded-field bg-surface px-4">
        <IconSearch size={20} className="text-muted" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Artistes, titres, podcasts…"
          className="h-full flex-1 bg-transparent text-base outline-none placeholder:text-muted"
        />
      </label>
      <ul className="mt-4 px-4">
        {hits.map((t) => (
          <li key={t.id} className="flex items-center gap-3 py-2">
            <Cover src={t.cover} className="h-12 w-12" />
            <div className="min-w-0">
              <p className="truncate font-semibold">{t.title}</p>
              <p className="truncate text-sm text-muted">{t.artist}</p>
            </div>
          </li>
        ))}
      </ul>
    </AppShell>
  );
}
