"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AppShell, Mosaic, Section } from "@/components/deezer/AppShell";
import {
  MY_PLAYLISTS,
  dedupeByArtist,
  mixCovers,
  mixHref,
  plural,
  store,
  useCatalogTracks,
  useDemoStore,
} from "@/components/deezer/data";
import { IconChevronRight } from "@/components/deezer/icons";
import { useMyNights } from "@/components/deezer/MyNights";
import { InDeezerApp } from "@/components/memories/parts";
import { ProfileScreen } from "@/components/memories/ProfileScreen";
import { guestStorage } from "@/lib/guestStorage";
import { storedDeezyId } from "@/lib/memories";

interface Card {
  key: string;
  href: string;
  covers: (string | null)[];
  title: string;
  meta: string;
}

/**
 * Profil : le compte Deezer et le Space ne font qu'un. En tête, le perso de soirée et ses stickers
 * sous le nom du compte ; « Récent » réunit les soirées et les playlists, « Space » les souvenirs.
 */
export default function DeezerProfile() {
  const artists = dedupeByArtist(useCatalogTracks());
  const account = useDemoStore(store.account);
  const saved = useDemoStore(store.nights) ?? [];
  const live = useDemoStore(store.live);
  const { localOnly } = useMyNights();
  const isGuest = account?.plan === "free";
  const name = account?.name;

  // Une seule identité : un Space créé depuis l'app Deezer porte le nom du compte
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!name) return;
    const prev = guestStorage.profile();
    if (!storedDeezyId() && !prev?.name) guestStorage.setProfile({ ...prev, deezyId: null, name });
    setReady(true);
  }, [name]);

  const hostedCards: Card[] = localOnly.map((n) => ({
    key: n.code,
    href: n.nightId ? `/night/${n.nightId}` : `/app/playlist/${n.code}`,
    covers: n.covers,
    title: n.title,
    meta: `avec ${n.host} · ${plural(n.trackCount, "titre")}`,
  }));
  const playlistCards: Card[] = [
    ...saved.map((n) => ({
      key: n.code,
      href: `/app/playlist/${n.code}`,
      covers: n.covers,
      title: n.title,
      meta: `Shaker Live · ${plural(n.trackCount, "titre")}`,
    })),
    ...(isGuest ? [] : MY_PLAYLISTS).map((m) => ({
      key: m.slug,
      href: mixHref(m.slug),
      covers: mixCovers(artists, m.seed),
      title: m.title,
      meta: `par ${name}`,
    })),
  ];

  // La suite de l'onglet Récent : ce que le compte Deezer ajoute aux soirées vécues
  const deezerSide = (
    <div className="-mx-4">
      {live && (
        <Link
          href={`/app/party/${live.code}`}
          className="mx-4 mt-5 flex items-center gap-3 rounded-beat bg-purple p-4 text-white"
        >
          <span className="h-2.5 w-2.5 shrink-0 animate-pulse rounded-full bg-acid" />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-bold">{live.title}</span>
            <span className="block text-sm text-white/80">En cours · code {live.code}</span>
          </span>
          <IconChevronRight size={22} />
        </Link>
      )}

      {hostedCards.length > 0 && (
        <Section
          title="Soirées organisées"
          subtitle="Les soirées Shaker Live lancées depuis ce compte"
          href="/app/party"
        >
          <CardGrid cards={hostedCards} />
        </Section>
      )}

      <Section title="Mes playlists" href="/app/favourites">
        {playlistCards.length ? (
          <CardGrid cards={playlistCards} />
        ) : (
          <p className="px-4 text-sm text-muted">Tes playlists apparaîtront ici.</p>
        )}
      </Section>

      <ul className="mx-4 mt-8 divide-y divide-line rounded-beat bg-raised">
        {[
          { href: "/app/favourites", label: "Mes favoris" },
          { href: "/app/party", label: "Lancer ou rejoindre une soirée" },
          { href: "/app?reset=1", label: "Réinitialiser la démo" },
        ].map(({ href, label }) => (
          <li key={href}>
            <Link
              href={href}
              className="flex items-center justify-between px-4 py-3.5 font-semibold"
            >
              {label}
              <IconChevronRight size={18} className="text-muted" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );

  return (
    <AppShell>
      <InDeezerApp.Provider value>
        {ready && (
          <ProfileScreen
            title={name}
            subtitle={isGuest ? "Deezer Free" : "Deezer Premium"}
            recentExtra={deezerSide}
          />
        )}
      </InDeezerApp.Provider>
    </AppShell>
  );
}

function CardGrid({ cards }: { cards: Card[] }) {
  return (
    <div className="grid grid-cols-2 gap-3 px-4 sm:grid-cols-3 lg:grid-cols-4">
      {cards.map((c) => (
        <Link key={c.key} href={c.href} className="min-w-0">
          <Mosaic covers={c.covers} className="aspect-square w-full" />
          <p className="mt-2 truncate text-sm font-semibold">{c.title}</p>
          <p className="truncate text-xs text-muted">{c.meta}</p>
        </Link>
      ))}
    </div>
  );
}
