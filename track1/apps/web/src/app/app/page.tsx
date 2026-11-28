"use client";

import Link from "next/link";
import { useEffect } from "react";
import { AppShell, Avatar, Cover, Mosaic, NewBadge, PageTitle, Section, ShakerWord } from "@/components/deezer/AppShell";
import {
  GROUPS,
  dedupeByArtist,
  rotate,
  store,
  useCatalogTracks,
  useDemoStore,
} from "@/components/deezer/data";
import { IconBell, IconChevronRight, IconUser } from "@/components/deezer/icons";

export default function DeezerHome() {
  // /app?reset=1 : remet le téléphone en « Léa, Premium » entre deux répétitions de la démo
  useEffect(() => {
    if (new URLSearchParams(window.location.search).has("reset")) store.resetAccount();
  }, []);
  const tracks = useCatalogTracks();
  const account = useDemoStore(store.account);
  const nights = useDemoStore(store.nights) ?? [];
  const live = useDemoStore(store.live);
  const artists = dedupeByArtist(tracks);
  const group = GROUPS[0]!;
  const isGuest = account?.plan === "free";

  return (
    <AppShell>
      <PageTitle
        right={
          <>
            <IconBell size={24} />
            <Link href="/app/favourites" aria-label="Profil">
              <IconUser size={24} />
            </Link>
          </>
        }
      >
        Accueil
      </PageTitle>

      {isGuest && account && (
        <p className="px-4 text-base text-muted">
          Bienvenue {account.name}. Ta soirée t&apos;attend dans tes favoris.
        </p>
      )}

      <Section title="Écoutés récemment" className="mt-2">
        <div className="flex gap-3 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
          {nights.map((n) => (
            <Link key={n.code} href={`/app/playlist/${n.code}`} className="w-[136px] shrink-0">
              <Mosaic covers={n.covers} className="h-[136px] w-[136px]" />
              <p className="mt-2 truncate text-sm font-semibold">{n.title}</p>
              <p className="truncate text-xs text-muted">Shaker Live · avec {n.host}</p>
            </Link>
          ))}
          {rotate(artists, 2)
            .slice(0, 6)
            .map((t) => (
              <div key={t.id} className="w-[136px] shrink-0">
                <Cover src={t.cover} className="h-[136px] w-[136px]" />
                <p className="mt-2 truncate text-sm font-semibold">100 % {t.artist}</p>
              </div>
            ))}
        </div>
      </Section>

      {/* Point d'entrée Shaker Live : le mix du groupe est prêt, on le passe en soirée. */}
      <section className="mx-4 mt-8">
        {live ? (
          <Link
            href={`/app/live/${live.code}`}
            className="block rounded-beat bg-purple p-5 text-white"
          >
            <ShakerWord live className="text-lg" />
            <p className="mt-2 font-display text-2xl font-extrabold leading-tight">
              Ta soirée est en cours
            </p>
            <p className="mt-1 text-sm text-white/85">Code {live.code} · touche pour piloter</p>
          </Link>
        ) : (
          <Link
            href={isGuest ? "/app/shaker/new" : `/app/shaker/${group.id}`}
            className="relative block overflow-hidden rounded-beat bg-gradient-to-br from-purple-800 via-purple-900 to-black p-5"
          >
            <div className="flex items-center gap-2">
              <ShakerWord className="text-lg" />
              <NewBadge />
            </div>
            <p className="mt-3 max-w-[16ch] font-display text-[1.75rem] font-extrabold leading-[1.05]">
              {isGuest ? "À toi d'organiser la prochaine" : `Ce soir : ${group.name}`}
            </p>
            <p className="mt-2 max-w-[30ch] text-sm text-white/75">
              {isGuest
                ? "Crée ton groupe, invite tes amis (même sur Spotify) et lance la soirée en Live."
                : `Le mix de ${group.members.length} amis est prêt. Passe-le en Live : la salle choisit l'ordre en bougeant.`}
            </p>
            {!isGuest && (
              <div className="mt-4 flex items-center justify-between">
                <div className="flex -space-x-2">
                  {group.members.map((m) => (
                    <Avatar key={m.name} member={m} size={32} ring />
                  ))}
                </div>
                <span className="inline-flex items-center gap-1 rounded-chip bg-white px-4 py-2 text-sm font-bold text-black">
                  Voir le mix <IconChevronRight size={16} />
                </span>
              </div>
            )}
          </Link>
        )}
      </section>

      <Section title="Mixes inspirés par…" subtitle="Découvre des titres proches de tes favoris">
        <div className="grid grid-flow-col grid-rows-3 gap-2 overflow-x-auto px-4 [grid-auto-columns:85%] [scrollbar-width:none]">
          {rotate(artists, 5)
            .slice(0, 9)
            .map((t) => (
              <div key={t.id} className="flex items-center gap-3 rounded-card bg-raised pr-3">
                <Cover src={t.cover} className="h-14 w-14 rounded-r-none" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{t.title}</p>
                  <p className="truncate text-xs text-muted">{t.artist}</p>
                </div>
              </div>
            ))}
        </div>
      </Section>

      <Section title="Va plus loin que le streaming">
        <div className="flex gap-3 overflow-x-auto px-4 [scrollbar-width:none]">
          <Link
            href="/app/shaker"
            className="flex h-36 w-44 shrink-0 flex-col justify-between rounded-beat bg-acid p-4 text-black"
          >
            <ShakerWord live className="text-xl" />
            <span className="text-sm font-semibold leading-snug">
              Ta playlist de groupe devient une soirée
            </span>
          </Link>
          <div className="flex h-36 w-44 shrink-0 flex-col justify-between rounded-beat bg-surface p-4">
            <span className="font-display text-xl font-extrabold">Concerts</span>
            <span className="text-sm text-muted">Autour de toi</span>
          </div>
          <div className="flex h-36 w-44 shrink-0 flex-col justify-between rounded-beat bg-surface p-4">
            <span className="font-display text-xl font-extrabold">Quiz musical</span>
            <span className="text-sm text-muted">Teste ta culture</span>
          </div>
        </div>
      </Section>

      <Section title="Fait pour toi">
        <div className="flex gap-3 overflow-x-auto px-4 [scrollbar-width:none]">
          {["Flow", "Découvertes", "Mix du jour"].map((name, i) => (
            <div key={name} className="w-[136px] shrink-0">
              <Mosaic
                covers={rotate(artists, 9 + i * 4)
                  .slice(0, 4)
                  .map((t) => t.cover)}
                className="h-[136px] w-[136px]"
              />
              <p className="mt-2 truncate text-sm font-semibold">{name}</p>
            </div>
          ))}
        </div>
      </Section>
    </AppShell>
  );
}
