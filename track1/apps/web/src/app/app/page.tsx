"use client";

import { motion } from "framer-motion";
import Link from "next/link";
import { useEffect } from "react";
import { EASE_OUT, TAP } from "@/components/ui/motion";
import { AppShell, Cover, Mosaic, NewBadge, PageTitle, Section, ShakerWord } from "@/components/deezer/AppShell";
import {
  MADE_FOR_YOU,
  artistMixHref,
  dedupeByArtist,
  mixCovers,
  mixHref,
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
  const isGuest = account?.plan === "free";

  return (
    <AppShell>
      <PageTitle
        right={
          <>
            <IconBell size={24} />
            <Link href="/app/profile" aria-label="Profil">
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
              <Link key={t.id} href={artistMixHref(t)} className="w-[136px] shrink-0">
                <Cover src={t.cover} className="h-[136px] w-[136px]" />
                <p className="mt-2 truncate text-sm font-semibold">100 % {t.artist}</p>
              </Link>
            ))}
        </div>
      </Section>

      {/* Point d'entrée de la nouveauté : l'onglet Soirée */}
      <motion.section
        className="mx-4 mt-8"
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        whileTap={{ scale: 0.98, transition: TAP }}
        transition={{ duration: 0.3, ease: EASE_OUT, delay: 0.08 }}
      >
        <Link
          href={live ? `/app/party/${live.code}` : "/app/party"}
          className={`relative block overflow-hidden rounded-beat p-5 ${live ? "bg-purple" : "bg-gradient-to-br from-purple-800 via-purple-900 to-black"}`}
        >
          <div className="flex items-center gap-2">
            <ShakerWord live className="text-lg" />
            {!live && <NewBadge />}
          </div>
          <p className="mt-3 max-w-[17ch] font-display text-[1.75rem] font-extrabold leading-[1.05]">
            {live ? live.title : isGuest ? "À toi d'organiser la prochaine" : "Ce soir, c'est toi le DJ ?"}
          </p>
          <p className="mt-2 max-w-[30ch] text-sm text-white/75">
            {live
              ? `En cours · code ${live.code} · touche pour piloter`
              : "Tes invités scannent et ajoutent leurs goûts, même depuis Spotify. Le DJ mélange toute la salle."}
          </p>
          {!live && (
            <span className="mt-4 inline-flex items-center gap-1 rounded-chip bg-white px-4 py-2 text-sm font-bold text-black">
              Lancer ma soirée <IconChevronRight size={16} />
            </span>
          )}
        </Link>
      </motion.section>
      <Section title="Mixes inspirés par…" subtitle="Découvre des titres proches de tes favoris">
        <div className="grid grid-flow-col grid-rows-3 gap-2 overflow-x-auto px-4 [grid-auto-columns:85%] lg:[grid-auto-columns:32%] [scrollbar-width:none]">
          {rotate(artists, 5)
            .slice(0, 9)
            .map((t) => (
              <button
                key={t.id}
                onClick={() => store.setPlaying(t)}
                className="flex items-center gap-3 rounded-card bg-raised pr-3 text-left"
              >
                <Cover src={t.cover} className="h-14 w-14 rounded-r-none" />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold">{t.title}</span>
                  <span className="block truncate text-xs text-muted">{t.artist}</span>
                </span>
              </button>
            ))}
        </div>
      </Section>

      <Section title="Va plus loin que le streaming">
        <div className="flex gap-3 overflow-x-auto px-4 [scrollbar-width:none]">
          <Link
            href="/app/party"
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
          {MADE_FOR_YOU.map((m) => (
            <Link key={m.slug} href={mixHref(m.slug)} className="w-[136px] shrink-0">
              <Mosaic covers={mixCovers(artists, m.seed)} className="h-[136px] w-[136px]" />
              <p className="mt-2 truncate text-sm font-semibold">{m.title}</p>
            </Link>
          ))}
        </div>
      </Section>
    </AppShell>
  );
}
