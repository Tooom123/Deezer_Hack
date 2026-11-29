"use client";

import Link from "next/link";
import { AppShell, Avatar, Mosaic, Section, ShakerWord } from "@/components/deezer/AppShell";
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
import { brand } from "@/design/tokens";

interface Card {
  key: string;
  href: string;
  covers: (string | null)[];
  title: string;
  meta: string;
}

/** Profil : le compte, ses soirées Shaker Live et ses playlists au même endroit. */
export default function DeezerProfile() {
  const artists = dedupeByArtist(useCatalogTracks());
  const account = useDemoStore(store.account);
  const saved = useDemoStore(store.nights) ?? [];
  const live = useDemoStore(store.live);
  const { nights, localOnly } = useMyNights();
  const isGuest = account?.plan === "free";
  const name = account?.name ?? "Léa";

  const nightCards: Card[] = [
    ...nights.map((n) => ({
      key: n.id,
      href: `/night/${n.id}`,
      covers: n.covers.length ? n.covers : [n.cover],
      title: n.title,
      meta: `${plural(n.guestCount, "invité")} · ${plural(n.trackCount, "titre")}${n.live ? " · en direct" : ""}`,
    })),
    ...localOnly.map((n) => ({
      key: n.code,
      href: n.nightId ? `/night/${n.nightId}` : `/app/playlist/${n.code}`,
      covers: n.covers,
      title: n.title,
      meta: `avec ${n.host} · ${plural(n.trackCount, "titre")}`,
    })),
  ];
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
  const bestPeak = Math.max(
    0,
    ...saved.map((n) => n.peak),
    ...nights.map((n) => Math.round(n.peakUnisson ?? 0)),
  );

  return (
    <AppShell>
      <header className="flex items-center gap-4 px-4 pt-[max(1.5rem,env(safe-area-inset-top))]">
        <Avatar member={{ name, color: brand.purple }} size={72} />
        <div className="min-w-0">
          <h1 className="truncate text-[2.2rem] font-extrabold leading-none [font-variation-settings:'wdth'_70]">
            {name}
          </h1>
          <p className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted">
            <span
              className={`rounded-tag px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide ${isGuest ? "bg-surface text-text" : "bg-purple text-white"}`}
            >
              {isGuest ? "Free" : "Premium"}
            </span>
            {isGuest ? `Compte créé grâce à ${account?.via ?? "une soirée"}` : "Compte Deezer Premium"}
          </p>
        </div>
      </header>

      <dl className="mx-4 mt-5 grid grid-cols-3 gap-2 text-center">
        {[
          { value: nightCards.length, label: nightCards.length > 1 ? "soirées" : "soirée" },
          { value: playlistCards.length, label: playlistCards.length > 1 ? "playlists" : "playlist" },
          { value: bestPeak ? `${bestPeak} %` : "–", label: "meilleure ambiance" },
        ].map(({ value, label }) => (
          <div key={label} className="rounded-beat bg-raised px-2 py-3">
            <dd className="font-display text-2xl font-extrabold tabular">{value}</dd>
            <dt className="mt-0.5 text-xs text-muted">{label}</dt>
          </div>
        ))}
      </dl>

      {live && (
        <Link
          href={`/app/party/${live.code}`}
          className="mx-4 mt-3 flex items-center gap-3 rounded-beat bg-purple p-4 text-white"
        >
          <span className="h-2.5 w-2.5 shrink-0 animate-pulse rounded-full bg-acid" />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-bold">{live.title}</span>
            <span className="block text-sm text-white/80">En cours · code {live.code}</span>
          </span>
          <IconChevronRight size={22} />
        </Link>
      )}

      <Section title="Mes soirées" subtitle="Tes soirées Shaker Live, avec leur récap" href="/app/party">
        {nightCards.length ? (
          <CardGrid cards={nightCards} />
        ) : (
          <Link href="/app/party" className="mx-4 flex items-center gap-4 rounded-beat bg-raised p-4">
            <span className="min-w-0 flex-1">
              <ShakerWord live className="text-lg" />
              <span className="mt-1 block text-sm text-muted">
                Pas encore de soirée. Lance la première : elle apparaîtra ici avec sa playlist et son
                wrap-up.
              </span>
            </span>
            <IconChevronRight size={22} className="text-muted" />
          </Link>
        )}
      </Section>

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
            <Link href={href} className="flex items-center justify-between px-4 py-3.5 font-semibold">
              {label}
              <IconChevronRight size={18} className="text-muted" />
            </Link>
          </li>
        ))}
      </ul>
    </AppShell>
  );
}

function CardGrid({ cards }: { cards: Card[] }) {
  return (
    <div className="grid grid-cols-2 gap-3 px-4 sm:grid-cols-3 lg:grid-cols-5">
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
