"use client";

import { motion } from "framer-motion";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { PRESS } from "@/components/ui/motion";
import { store, useCatalogTracks, useDemoStore } from "./data";
import {
  IconCompass,
  IconHeart,
  IconHeartFilled,
  IconHome,
  IconHomeFilled,
  IconNext,
  IconPlay,
  IconSearch,
  IconSpark,
  IconWave,
} from "./icons";

/**
 * Cadre de l'app Deezer (structure relevée sur deezer.com et l'app mobile) :
 * contenu défilant, mini-lecteur violet, barre d'onglets Accueil · Explorer · Favoris · Recherche.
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
  return (
    <div className="theme-night min-h-dvh bg-black">
      <div className="relative mx-auto flex min-h-dvh max-w-[440px] flex-col bg-bg sm:border-x sm:border-line">
        <div className={`flex-1 ${tabs ? "pb-40" : "pb-10"}`}>{children}</div>
        {(tabs || player) && (
          <div className="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-[440px]">
            {player && <MiniPlayer />}
            {tabs && <TabBar />}
          </div>
        )}
      </div>
    </div>
  );
}

const MotionLink = motion.create(Link);
// Pastille de l'onglet actif : ressort raide, sans dépassement visible
const PILL = { type: "spring", stiffness: 520, damping: 40 } as const;

const TABS = [
  { href: "/app", label: "Accueil", icon: IconHome, active: IconHomeFilled },
  { href: "/app/explore", label: "Explorer", icon: IconCompass, active: IconCompass },
  { href: "/app/party", label: "Soirée", icon: IconSpark, active: IconSpark },
  { href: "/app/favourites", label: "Favoris", icon: IconHeart, active: IconHeartFilled },
  { href: "/app/search", label: "Recherche", icon: IconSearch, active: IconSearch },
];

function TabBar() {
  const path = usePathname();
  const current =
    TABS.slice()
      .reverse()
      .find((t) => (t.href === "/app" ? path === "/app" : path.startsWith(t.href)))?.href ?? "/app";
  return (
    <motion.nav
      layoutRoot
      aria-label="Navigation principale"
      className="safe-bottom grid grid-cols-5 border-t border-line bg-bg/95 pt-2 backdrop-blur"
    >
      {TABS.map((t) => {
        const on = current === t.href;
        const Icon = on ? t.active : t.icon;
        if (t.href === "/app/party") {
          return (
            <MotionLink
              {...PRESS}
              key={t.href}
              href={t.href}
              aria-current={on ? "page" : undefined}
              className="-mt-5 flex flex-col items-center gap-1 text-[11px] font-bold text-text"
            >
              <>
                <span
                  className={`grid h-12 w-12 place-items-center rounded-full bg-purple text-white shadow-lg shadow-purple/40 transition-transform duration-base ${on ? "scale-105 ring-2 ring-acid" : ""}`}
                >
                  <Icon size={24} />
                </span>
                {t.label}
              </>
            </MotionLink>
          );
        }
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

function MiniPlayer() {
  const live = useDemoStore(store.live);
  const tracks = useCatalogTracks();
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
            Soirée {live.code} · touche pour piloter
          </span>
        </span>
        <span className="relative mr-1 flex h-2.5 w-2.5">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-acid opacity-75" />
          <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-acid" />
        </span>
      </Link>
    );
  }
  const t = tracks[7] ?? tracks[0];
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
      <h1 className="text-[2.6rem] font-extrabold leading-none tracking-tight [font-variation-settings:'wdth'_70]">
        {children}
      </h1>
      {right && <div className="flex items-center gap-4 pb-1">{right}</div>}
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
