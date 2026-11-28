"use client";

import Link from "next/link";
import { AppShell, Cover, NewBadge, PageTitle, Section, ShakerWord } from "@/components/deezer/AppShell";
import { dedupeByArtist, rotate, useCatalogTracks } from "@/components/deezer/data";
import { IconBell, IconUser } from "@/components/deezer/icons";

const UNIVERS = [
  "Pour toi",
  "Rap français",
  "Pop",
  "Afro",
  "Chill",
  "Les années 2000",
  "Latino",
  "Électro",
  "Happy",
  "Les essentiels",
];

export default function DeezerExplore() {
  const artists = dedupeByArtist(useCatalogTracks());
  return (
    <AppShell>
      <PageTitle
        right={
          <>
            <IconBell size={24} />
            <IconUser size={24} />
          </>
        }
      >
        Explorer
      </PageTitle>

      {/* Module « Expériences » en tête d'Explorer : c'est là que vit Shaker dans l'app. */}
      <div className="flex gap-3 overflow-x-auto px-4 [scrollbar-width:none]">
        <Link
          href="/app/shaker"
          className="relative flex h-24 w-44 shrink-0 items-center justify-center overflow-hidden rounded-beat bg-acid text-black"
        >
          <ShakerWord live className="text-2xl" />
          <span className="absolute right-2 top-2">
            <NewBadge />
          </span>
        </Link>
        <div className="flex h-24 w-44 shrink-0 items-center justify-center rounded-beat bg-black text-xl font-extrabold ring-1 ring-line">
          Concerts
        </div>
        <div className="flex h-24 w-44 shrink-0 items-center justify-center rounded-beat bg-[#B3C21A] text-xl font-extrabold text-black">
          Radio
        </div>
      </div>

      <Section title="Shaker Live" subtitle="Shaker prépare la soirée, Shaker Live la joue">
        <Link href="/app/shaker" className="mx-4 grid grid-cols-3 gap-2">
          {[
            ["1", "Ton groupe Shaker", "Les goûts de tous, même sur Spotify ou Apple Music"],
            ["2", "La salle choisit", "Le DJ réordonne le mix selon qui bouge ensemble"],
            ["3", "Tout le monde repart", "Avec la playlist de la soirée sur Deezer"],
          ].map(([n, t, d]) => (
            <div key={n} className="rounded-card bg-raised p-3">
              <span className="font-display text-2xl font-extrabold text-accent-text">{n}</span>
              <p className="mt-1 text-sm font-bold leading-tight">{t}</p>
              <p className="mt-1 text-[11px] leading-snug text-muted">{d}</p>
            </div>
          ))}
        </Link>
      </Section>

      <Section title="Tous nos univers">
        <div className="grid grid-cols-2 gap-2 px-4">
          {UNIVERS.map((u, i) => {
            const t = rotate(artists, i * 3)[0];
            return (
              <div
                key={u}
                className="flex h-16 items-center justify-between overflow-hidden rounded-card bg-raised pl-3"
              >
                <span className="text-sm font-bold">{u}</span>
                <Cover src={t?.cover} className="h-14 w-14 translate-x-2 rotate-12" />
              </div>
            );
          })}
        </div>
      </Section>
    </AppShell>
  );
}
