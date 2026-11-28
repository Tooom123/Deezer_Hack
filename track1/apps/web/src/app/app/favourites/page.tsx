"use client";

import Link from "next/link";
import { AppShell, Avatar, Cover, Mosaic, NewBadge, Section, ShakerWord } from "@/components/deezer/AppShell";
import { dedupeByArtist, plural, rotate, store, useCatalogTracks, useDemoStore } from "@/components/deezer/data";
import { IconChevronRight, IconHeartFilled, IconMore, IconPlay, IconPlus, IconShuffle } from "@/components/deezer/icons";
import { brand } from "@/design/tokens";

const STATIC_PLAYLISTS = ["100 % Angèle", "Rap FR du moment", "Afro Hits", "Chill du dimanche"];

export default function DeezerFavourites() {
  const tracks = useCatalogTracks();
  const artists = dedupeByArtist(tracks);
  const account = useDemoStore(store.account);
  const nights = useDemoStore(store.nights) ?? [];
  const isGuest = account?.plan === "free";
  const favCount = isGuest ? 0 : 102;

  return (
    <AppShell>
      <header className="flex items-center justify-between px-4 pt-[max(1.25rem,env(safe-area-inset-top))] pb-4">
        <div className="flex items-center gap-3">
          <Avatar member={{ name: account?.name ?? "L", color: brand.purple }} size={36} />
          <h1 className="text-[2rem] font-extrabold leading-none [font-variation-settings:'wdth'_70]">
            Favoris
          </h1>
        </div>
        <div className="flex items-center gap-4">
          <IconPlus size={26} />
          <span className="grid h-9 w-9 place-items-center rounded-full bg-purple text-white">
            <IconShuffle size={18} />
          </span>
        </div>
      </header>

      {isGuest && account && (
        <div className="mx-4 mb-4 rounded-beat bg-raised p-4">
          <p className="text-sm text-muted">Compte gratuit créé grâce à</p>
          <p className="mt-0.5 font-bold">
            <ShakerWord live /> · {account.via ?? "une soirée"}
          </p>
        </div>
      )}

      <div className="mx-4 rounded-beat bg-raised p-4">
        <div className="flex items-center gap-4">
          <span className="grid h-16 w-16 place-items-center rounded-card bg-[#FF8A65] text-[#B2361A]">
            <IconHeartFilled size={30} />
          </span>
          <div className="flex-1">
            <p className="font-bold">Titres favoris</p>
            <p className="text-sm text-muted">{plural(favCount, "titre")}</p>
          </div>
          <span className="grid h-10 w-10 place-items-center rounded-full border border-edge">
            <IconPlay size={16} />
          </span>
        </div>
        {!isGuest && (
          <ul className="mt-3 divide-y divide-line">
            {rotate(tracks, 3)
              .slice(0, 3)
              .map((t) => (
                <li key={t.id} className="flex items-center gap-3 py-2">
                  <Cover src={t.cover} className="h-11 w-11" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{t.title}</p>
                    <p className="truncate text-xs text-muted">{t.artist}</p>
                  </div>
                  <IconMore size={20} className="text-muted" />
                </li>
              ))}
          </ul>
        )}
      </div>

      <Section
        title={
          <span className="flex items-center gap-2">
            <IconHeartFilled size={20} className="text-purple" /> Playlists
          </span>
        }
      >
        <div className="flex gap-3 overflow-x-auto px-4 [scrollbar-width:none]">
          {nights.map((n) => (
            <Link key={n.code} href={`/app/playlist/${n.code}`} className="w-[150px] shrink-0">
              <span className="relative block">
                <Mosaic covers={n.covers} className="h-[150px] w-[150px]" />
                <span className="absolute left-2 top-2">
                  <NewBadge />
                </span>
              </span>
              <p className="mt-2 truncate text-sm font-semibold">{n.title}</p>
              <p className="truncate text-xs text-muted">Shaker Live · {plural(n.trackCount, "titre")}</p>
            </Link>
          ))}
          {(isGuest ? [] : STATIC_PLAYLISTS).map((name, i) => (
            <div key={name} className="w-[150px] shrink-0">
              <Mosaic
                covers={rotate(artists, i * 4 + 1)
                  .slice(0, 4)
                  .map((t) => t.cover)}
                className="h-[150px] w-[150px]"
              />
              <p className="mt-2 truncate text-sm font-semibold">{name}</p>
              <p className="truncate text-xs text-muted">par {account?.name ?? "Léa"}</p>
            </div>
          ))}
          {isGuest && nights.length === 0 && (
            <p className="text-sm text-muted">Tes playlists apparaîtront ici.</p>
          )}
        </div>
      </Section>

      {/* La boucle : l'invité d'hier devient l'hôte de demain. */}
      <Link
        href={isGuest ? "/app/shaker/new" : "/app/shaker"}
        className="mx-4 mt-8 flex items-center gap-4 rounded-beat bg-acid p-4 text-black"
      >
        <div className="flex-1">
          <ShakerWord live className="text-lg" />
          <p className="mt-1 text-sm font-semibold leading-snug">
            {isGuest
              ? "Organise la prochaine : crée ton groupe et invite ceux de la soirée"
              : "Tes groupes Shaker et tes soirées Live"}
          </p>
        </div>
        <IconChevronRight size={22} />
      </Link>

      <ul className="mx-4 mt-6 divide-y divide-line rounded-beat bg-raised">
        {[
          ["Titres téléchargés", isGuest ? 0 : 12],
          ["Albums", isGuest ? 0 : 8],
          ["Artistes", isGuest ? 0 : 24],
        ].map(([label, n]) => (
          <li key={label} className="flex items-center justify-between px-4 py-3.5">
            <span className="font-semibold">{label}</span>
            <span className="flex items-center gap-2 text-muted">
              {n} <IconChevronRight size={18} />
            </span>
          </li>
        ))}
      </ul>

      {isGuest && (
        <div className="mx-4 mt-6 rounded-beat border border-purple/50 p-4">
          <p className="font-bold">Deezer Premium</p>
          <p className="mt-1 text-sm text-muted">
            Sans pub, hors connexion, et c&apos;est toi qui lances la prochaine soirée Shaker Live.
          </p>
          <span className="mt-3 inline-block rounded-chip bg-purple px-4 py-2 text-sm font-bold text-white">
            Essayer 1 mois offert
          </span>
        </div>
      )}
    </AppShell>
  );
}
