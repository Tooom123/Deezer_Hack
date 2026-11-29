"use client";

import { motion } from "framer-motion";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { useResource } from "@/components/memories/hooks";
import { DeezyTile } from "@/components/memories/parts";
import type { ProfileFeed } from "@/components/memories/types";
import { PRESS } from "@/components/ui/motion";
import { brand } from "@/design/tokens";
import { memoriesApi, storedDeezyId } from "@/lib/memories";
import {
  MY_PLAYLISTS,
  dedupeByArtist,
  markInDeezerApp,
  mixCovers,
  mixHref,
  store,
  useCatalogTracks,
  useDemoStore,
} from "./data";
import { DeezerLogo, IconWebCompass, IconWebHome, IconWebPanel } from "./deezerWeb";
import {
  IconBell,
  IconCompass,
  IconHeart,
  IconHeartFilled,
  IconHome,
  IconHomeFilled,
  IconMore,
  IconNext,
  IconPlay,
  IconPlus,
  IconSearch,
  IconShuffle,
  IconWave,
} from "./icons";

/**
 * Cadre de l'app Deezer (structure relevée sur deezer.com et l'app mobile) :
 * contenu défilant, mini-lecteur violet, barre d'onglets Accueil · Explorer · Favoris · Recherche.
 * Écran large : la disposition du lecteur web (barre latérale de 243 px, recherche en haut,
 * lecteur sur toute la largeur en bas), mesurée sur deezer.com.
 */
export function AppShell({
  children,
  tabs = true,
  player = true,
}: {
  children: ReactNode;
  tabs?: boolean;
  player?: boolean;
}) {
  useEffect(() => {
    if (tabs) markInDeezerApp();
  }, [tabs]);
  return (
    <div className="theme-night min-h-dvh bg-black">
      {tabs && <SideNav />}
      <div
        className={`relative mx-auto flex min-h-dvh max-w-[440px] flex-col bg-bg sm:border-x sm:border-line ${tabs ? WIDE.frame : ""}`}
      >
        {tabs && <TopBar />}
        <div className={`flex-1 ${tabs ? `pb-40 ${WIDE.content}` : "pb-10"}`}>{children}</div>
        {(tabs || player) && (
          <div
            className={`fixed inset-x-0 bottom-0 z-30 mx-auto max-w-[440px] ${tabs ? WIDE.dock : ""}`}
          >
            {player && <MiniPlayer />}
            {tabs && <TabBar />}
          </div>
        )}
      </div>
      {tabs && <PlayerBar />}
    </div>
  );
}

// Écran large (ordinateur) : le lecteur web de deezer.com ; en dessous, le cadre téléphone ne change pas
const WIDE = {
  frame: "lg:mx-0 lg:max-w-none lg:border-x-0 lg:bg-black lg:pl-[243px]",
  content: "lg:w-full lg:max-w-[1180px] lg:px-6 lg:pb-32",
  dock: "lg:hidden",
};

const MotionLink = motion.create(Link);
// Pastille de l'onglet actif : ressort raide, sans dépassement visible
const PILL = { type: "spring", stiffness: 520, damping: 40 } as const;

const TABS = [
  { href: "/app", label: "Accueil", icon: IconHome, active: IconHomeFilled, web: IconWebHome },
  {
    href: "/app/explore",
    label: "Explorer",
    icon: IconCompass,
    active: IconCompass,
    web: IconWebCompass,
  },
  { href: "/app/favourites", label: "Favoris", icon: IconHeart, active: IconHeartFilled },
  { href: "/app/search", label: "Recherche", icon: IconSearch, active: IconSearch },
];

function TabBar() {
  const path = usePathname();
  const current =
    TABS.slice()
      .reverse()
      .find((t) => (t.href === "/app" ? path === "/app" : path.startsWith(t.href)))?.href ?? null;
  return (
    <motion.nav
      layoutRoot
      aria-label="Navigation principale"
      className="safe-bottom grid grid-cols-4 border-t border-line bg-bg/95 pt-2 backdrop-blur lg:hidden"
    >
      {TABS.map((t) => {
        const on = current === t.href;
        const Icon = on ? t.active : t.icon;
        return (
          <MotionLink
            {...PRESS}
            key={t.href}
            href={t.href}
            aria-current={on ? "page" : undefined}
            className={`flex flex-col items-center gap-1 text-[11px] font-semibold transition-colors duration-base ${on ? "text-text" : "text-muted"}`}
          >
            <>
              <span
                className={`relative grid h-8 w-14 place-items-center rounded-chip transition-colors duration-base ${on ? "text-accent-text" : ""}`}
              >
                {on && (
                  <motion.span
                    layoutId="app-tab-pill"
                    transition={PILL}
                    className="absolute inset-0 rounded-chip bg-purple/25"
                  />
                )}
                <span className="relative">
                  <Icon size={22} />
                </span>
              </span>
              {t.label}
            </>
          </MotionLink>
        );
      })}
    </motion.nav>
  );
}

const navItem = (on: boolean) =>
  `flex items-center gap-2 rounded-card px-2 py-[9px] text-[15px] font-semibold transition-colors duration-base ${on ? "text-accent-text" : "text-text hover:text-accent-text"}`;

/** Écran large : la navigation de deezer.com ; le profil (et son Space) s'ouvre par l'avatar, en haut. */
function SideNav() {
  const path = usePathname();
  const account = useDemoStore(store.account);
  const nights = useDemoStore(store.nights) ?? [];
  const artists = dedupeByArtist(useCatalogTracks());
  const playlists = [
    ...nights.map((n) => ({
      href: `/app/playlist/${n.code}`,
      title: n.title,
      by: "Shaker Live",
      covers: n.covers,
    })),
    ...(account?.plan === "free" ? [] : MY_PLAYLISTS).map((m) => ({
      href: mixHref(m.slug),
      title: m.title,
      by: "Playlist",
      covers: mixCovers(artists, m.seed),
    })),
  ];
  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-[243px] flex-col bg-[#0F0D13] px-3 pb-[100px] pt-6 lg:flex">
      <div className="flex items-center justify-between pl-1 pr-0.5">
        <Link href="/app" aria-label="Deezer">
          <DeezerLogo className="h-4 w-[127px]" />
        </Link>
        <IconWebPanel size={24} className="text-muted" />
      </div>
      <nav aria-label="Navigation principale" className="mt-5 flex flex-col">
        {TABS.filter((t) => t.href !== "/app/search").map((t) => {
          const on = t.href === "/app" ? path === "/app" : path.startsWith(t.href);
          const Icon = t.web ?? (on ? t.active : t.icon);
          return (
            <Link
              key={t.href}
              href={t.href}
              aria-current={on ? "page" : undefined}
              className={navItem(on)}
            >
              <Icon size={24} className={on ? undefined : "text-muted"} />
              {t.label}
            </Link>
          );
        })}
      </nav>
      <p className="mt-6 px-2 text-xs font-semibold text-muted">Playlists</p>
      <ul className="mt-2 min-h-0 flex-1 overflow-y-auto">
        {playlists.map((p) => (
          <li key={p.href}>
            <Link
              href={p.href}
              aria-current={path === p.href ? "page" : undefined}
              className="flex items-center gap-3 rounded-card px-2 py-1.5 transition-colors duration-base hover:bg-raised"
            >
              <Mosaic covers={p.covers} className="h-10 w-10 shrink-0" />
              <span className="min-w-0">
                <span
                  className={`block truncate text-sm font-semibold ${path === p.href ? "text-accent-text" : "text-text"}`}
                >
                  {p.title}
                </span>
                <span className="block truncate text-xs text-muted">{p.by}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </aside>
  );
}

/** Écran large : la recherche à gauche, les notifications et le profil à droite. */
function TopBar() {
  return (
    <div className="sticky top-0 z-20 hidden h-20 shrink-0 items-center justify-between gap-6 bg-black px-4 lg:flex">
      <Link
        href="/app/search"
        className="flex h-12 w-[375px] items-center gap-3 rounded-[16px] bg-[#242326] px-4 text-[15px] text-muted"
      >
        <IconSearch size={20} className="text-text" />
        Artistes, titres, podcasts…
      </Link>
      <div className="flex items-center gap-5">
        <IconBell size={22} />
        <Link href="/app/profile" aria-label="Profil">
          <AccountAvatar />
        </Link>
      </div>
    </div>
  );
}

/** L'avatar du compte : le perso de soirée du Space dès qu'il existe, sinon l'initiale. */
export function AccountAvatar({ size = 36 }: { size?: number }) {
  const account = useDemoStore(store.account);
  const [id, setId] = useState<string | null>(null);
  useEffect(() => {
    const sync = () => {
      const found = storedDeezyId();
      if (found) setId(found);
      return found;
    };
    if (sync()) return;
    const timer = window.setInterval(() => sync() && window.clearInterval(timer), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const feed = useResource<ProfileFeed>(id ? `feed:${id}` : null, () =>
    memoriesApi.feed(id ?? "", id),
  );
  const profile = feed.data?.profile;
  return profile ? (
    <span className="block overflow-hidden rounded-full" style={{ width: size, height: size }}>
      <DeezyTile person={profile} className="h-full w-full" />
    </span>
  ) : (
    <Avatar member={{ name: account?.name ?? "L", color: brand.purple }} size={size} />
  );
}

/** Ce que montre le lecteur : la soirée en cours, sinon le titre choisi (maquette : aucun son hors soirée). */
function useNowPlaying() {
  const live = useDemoStore(store.live);
  const tracks = useCatalogTracks();
  const playing = useDemoStore(store.playing);
  return { live, track: playing ?? tracks[7] ?? tracks[0] };
}

/** Écran large : le lecteur de deezer.com sur toute la largeur (titre, commandes, progression). */
function PlayerBar() {
  const { live, track: t } = useNowPlaying();
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 hidden h-[84px] items-center gap-6 border-t border-line bg-black px-5 lg:flex">
      <div className="flex w-[30%] min-w-0 items-center gap-3">
        {live ? (
          <Link href={`/app/party/${live.code}`} className="flex min-w-0 items-center gap-3">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-card bg-purple text-white">
              <IconWave size={24} />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-[15px] font-semibold">{live.title}</span>
              <span className="block truncate text-sm text-muted">
                Soirée en cours · code {live.code}
              </span>
            </span>
          </Link>
        ) : (
          <>
            <Cover src={t?.cover} className="h-12 w-12 shrink-0" />
            <span className="min-w-0">
              <span className="block truncate text-[15px] font-semibold">{t?.title ?? "Flow"}</span>
              <span className="block truncate text-sm text-muted">
                {t?.artist ?? "Ta musique, sans fin"}
              </span>
            </span>
            <IconHeart size={20} className="ml-2 shrink-0" />
            <IconPlus size={20} className="shrink-0" />
          </>
        )}
      </div>
      <div className="flex flex-1 flex-col items-center gap-2">
        <div className="flex items-center gap-5">
          <IconShuffle size={18} />
          <IconNext size={20} className="rotate-180 text-muted" />
          <span className="grid h-8 w-8 place-items-center rounded-full bg-[#AD47FF] text-white">
            <IconPlay size={15} />
          </span>
          <IconNext size={20} />
          <IconMore size={18} />
        </div>
        <div className="flex w-full max-w-[420px] items-center gap-3 text-xs text-muted">
          <span className="tabular">00:00</span>
          <span className="h-1 flex-1 rounded-full bg-surface" />
          <span className="tabular">03:28</span>
        </div>
      </div>
      <div className="flex w-[30%] items-center justify-end">
        {live && (
          <Link
            href={`/app/party/${live.code}`}
            className="flex h-10 items-center gap-2 rounded-chip bg-purple px-4 text-sm font-bold text-white"
          >
            <span className="h-2 w-2 animate-pulse rounded-full bg-acid" />
            Piloter la soirée
          </Link>
        )}
      </div>
    </div>
  );
}

function MiniPlayer() {
  const { live, track: t } = useNowPlaying();
  if (live) {
    return (
      <Link
        href={`/app/party/${live.code}`}
        className="mx-2 mb-2 flex items-center gap-3 rounded-[14px] bg-purple px-3 py-2.5 text-white shadow-lg shadow-purple/30"
      >
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-card bg-black/25">
          <IconWave size={22} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-bold">{live.title}</span>
          <span className="block truncate text-xs text-white/80">
            Code {live.code} · touche pour piloter
          </span>
        </span>
        <span className="relative mr-1 flex h-2.5 w-2.5">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-acid opacity-75" />
          <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-acid" />
        </span>
      </Link>
    );
  }
  return (
    <div className="mx-2 mb-2 flex items-center gap-3 rounded-[14px] bg-[#7B5CFF] px-3 py-2.5 text-white">
      <button aria-label="Lecture" className="grid h-9 w-9 place-items-center">
        <IconPlay size={22} />
      </button>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-bold">{t?.title ?? "Flow"}</span>
        <span className="block truncate text-xs text-white/80">
          {t?.artist ?? "Ta musique, sans fin"}
        </span>
      </span>
      <IconHeart size={22} />
      <IconNext size={22} />
    </div>
  );
}

/* ------------------------------------------------------------- morceaux UI */

export function PageTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <header className="flex items-end justify-between gap-3 px-4 pt-[max(1.25rem,env(safe-area-inset-top))] pb-4">
      <h1 className="text-[2.6rem] font-extrabold leading-none tracking-tight [font-variation-settings:'wdth'_70] lg:text-[3.5rem]">
        {children}
      </h1>
      {right && <div className="flex items-center gap-4 pb-1 lg:hidden">{right}</div>}
    </header>
  );
}

export function Section({
  title,
  subtitle,
  href,
  children,
  className = "",
}: {
  title: ReactNode;
  subtitle?: string;
  href?: string;
  children: ReactNode;
  className?: string;
}) {
  const head = (
    <div className="flex items-end justify-between gap-3 px-4">
      <div className="min-w-0">
        <h2 className="text-xl font-extrabold leading-tight">{title}</h2>
        {subtitle && <p className="mt-0.5 text-sm text-muted">{subtitle}</p>}
      </div>
      {href && <span className="pb-0.5 text-muted">›</span>}
    </div>
  );
  return (
    <section className={`mt-7 ${className}`}>
      {href ? <Link href={href}>{head}</Link> : head}
      <div className="mt-3">{children}</div>
    </section>
  );
}

export function Cover({
  src,
  alt = "",
  className = "",
}: {
  src?: string | null;
  alt?: string;
  className?: string;
}) {
  return src ? (
    <img src={src} alt={alt} className={`rounded-cover object-cover ${className}`} />
  ) : (
    <span className={`block rounded-cover bg-surface ${className}`} />
  );
}

/** Mosaïque 2×2 (pochettes des playlists Deezer). */
export function Mosaic({
  covers,
  className = "",
}: {
  covers: (string | null)[];
  className?: string;
}) {
  const four = [...covers, null, null, null, null].slice(0, 4);
  return (
    <span className={`grid grid-cols-2 overflow-hidden rounded-cover bg-surface ${className}`}>
      {four.map((c, i) =>
        c ? (
          <img key={i} src={c} alt="" className="aspect-square h-full w-full object-cover" />
        ) : (
          <span key={i} className="aspect-square bg-raised" />
        ),
      )}
    </span>
  );
}

export function Avatar({
  member,
  size = 40,
  ring = false,
}: {
  member: { name: string; color: string };
  size?: number;
  ring?: boolean;
}) {
  return (
    <span
      className={`grid shrink-0 place-items-center rounded-full font-display font-extrabold text-black ${ring ? "ring-2 ring-bg" : ""}`}
      style={{ width: size, height: size, background: member.color, fontSize: size * 0.42 }}
      aria-hidden
    >
      {member.name.slice(0, 1)}
    </span>
  );
}

/** Mot-symbole Shaker (texte seul, aucun logo redessiné). */
export function ShakerWord({
  live = false,
  className = "",
}: {
  live?: boolean;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-baseline gap-1.5 font-display font-extrabold tracking-tight ${className}`}
    >
      Shaker
      {live && (
        <span className="rounded-tag bg-acid px-1.5 py-0.5 text-[0.55em] font-extrabold uppercase leading-none tracking-wide text-black">
          Live
        </span>
      )}
    </span>
  );
}

export function NewBadge() {
  return (
    <span className="rounded-tag bg-acid px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-black">
      Nouveau
    </span>
  );
}
