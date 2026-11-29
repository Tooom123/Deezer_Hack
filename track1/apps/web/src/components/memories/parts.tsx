"use client";

import { isCharacterId } from "@/components/characters/registry";
import { guestStorage } from "@/lib/guestStorage";
import Link from "next/link";
import { AnimatePresence, motion, MotionConfig } from "framer-motion";
import { createContext, useContext, useEffect, useId, useState, type ReactNode } from "react";
import { Deezy2D } from "@/components/deezy/Deezy2D";
import { brand, tween } from "@/design/tokens";
import type { DeezyDNA } from "@/protocol/messages";
import { BeatGlyph, HeadphonesIcon, HomeIcon, NightsIcon, ProfileIcon, SparkleIcon } from "./icons";
import { isLight } from "./logic";
import { EASE_OUT, ITEM, POP, TAP } from "./motion";
import { Portal } from "./Portal";
import type { NowPlaying } from "./types";

export type Tone = "profile" | "night" | "feed";
export type TabId = "feed" | "friends" | "nights" | "profile";
type Shape = "bulle" | "haricot" | "goutte";

/** Halo du haut de l'écran : violet Deezy, plus profond sur le fil. */
const HALO: Record<Tone, string> = {
  profile:
    "radial-gradient(130% 62% at 50% -8%, rgba(110,20,189,0.50) 0%, rgba(78,1,147,0.20) 46%, rgba(15,13,19,0) 80%)",
  night:
    "radial-gradient(130% 62% at 50% -8%, rgba(162,56,255,0.40) 0%, rgba(78,1,147,0.20) 46%, rgba(15,13,19,0) 80%)",
  feed: "radial-gradient(120% 78% at 68% 6%, rgba(78,1,147,0.62) 0%, rgba(30,0,57,0.62) 44%, rgba(15,13,19,0) 84%)",
};

/** ADN minimal pour dessiner un Deezy à partir d'un invité, d'un profil ou d'un sticker. */
export function dnaOf(p: {
  dna?: Partial<DeezyDNA> | null;
  shape?: string | null;
  primary?: string | null;
  character?: string | null;
}) {
  const raw = p.dna?.shape ?? p.shape;
  const shape: Shape = raw === "goutte" || raw === "haricot" ? raw : "bulle";
  const ch = p.dna?.character ?? p.character;
  const character = isCharacterId(ch) ? ch : null;
  return {
    ...(p.dna ?? {}),
    shape,
    character,
    primary: p.dna?.primary ?? p.primary ?? brand.purple,
  };
}

// ------------------------------------------------------------------ gabarit
// Pas d'« Accueil » (il sortait de la soirée) ni d'« Amis » : on est dans la soirée Deezer.
// « Ma soirée » ramène à la soirée en cours sur ce téléphone.
const TABS: { id: TabId; href: string; label: string; Icon: typeof HomeIcon }[] = [
  { id: "feed", href: "/", label: "Ma soirée", Icon: HomeIcon },
  { id: "nights", href: "/deezy/nights", label: "Space", Icon: NightsIcon },
  { id: "profile", href: "/deezy", label: "Profil", Icon: ProfileIcon },
];

function tabHref(id: TabId, href: string, party: string | null): string {
  if (id !== "feed") return href;
  return party ? `/join/${party}` : href;
}

export function TabBar({ active }: { active: TabId }) {
  // lu après le montage (pas de localStorage côté serveur)
  const [party, setParty] = useState<string | null>(null);
  useEffect(() => setParty(guestStorage.lastParty()), []);
  return (
    <nav
      aria-label="Navigation principale"
      className="fixed inset-x-0 bottom-0 z-40 mx-auto max-w-md bg-bg/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl"
    >
      <ul
        className="grid h-[4.5rem]"
        style={{ gridTemplateColumns: `repeat(${TABS.length}, 1fr)` }}
      >
        {TABS.map(({ id, href, label, Icon }) => {
          const on = id === active;
          return (
            <li key={id} className="grid place-items-center">
              <Link
                href={tabHref(id, href, party)}
                aria-label={label}
                aria-current={on ? "page" : undefined}
                className={`relative grid h-12 w-16 place-items-center rounded-full transition-colors duration-quick ease-out ${
                  on ? "text-white" : "text-white/40 hover:text-white/70"
                }`}
              >
                <motion.span
                  className="grid h-full w-full place-items-center"
                  whileTap={{ scale: 0.78 }}
                  initial={false}
                  animate={{ y: on ? -2 : 0, scale: on ? 1.06 : 1 }}
                  transition={TAP}
                >
                  <Icon />
                </motion.span>
                {on && (
                  <motion.span
                    aria-hidden
                    className="absolute bottom-0 h-[3px] w-3.5 rounded-full bg-white"
                    initial={{ scaleX: 0, opacity: 0 }}
                    animate={{ scaleX: 1, opacity: 1 }}
                    transition={{ ...POP, delay: 0.08 }}
                  />
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/**
 * Écran Souvenirs affiché DANS la télécommande (volets Soirée / Profil du téléphone) : pas de
 * barre d'onglets propre (celle du téléphone la remplace), défilement dans le volet.
 */
export const EmbeddedShell = createContext(false);

/**
 * Écran Souvenirs affiché dans l'app Deezer : la navigation de l'app remplace la barre d'onglets
 * et la pastille « Deezy », et la page s'élargit sur ordinateur.
 */
export const InDeezerApp = createContext(false);

/** Gabarit commun aux écrans Souvenirs : halo, pastille Deezy, barre d'onglets. */
export function MemoryShell({
  tone = "profile",
  editing = false,
  tab,
  children,
}: {
  tone?: Tone;
  editing?: boolean;
  tab: TabId;
  children: ReactNode;
}) {
  const embedded = useContext(EmbeddedShell);
  const inApp = useContext(InDeezerApp);
  const framed = embedded || inApp;
  return (
    <MotionConfig reducedMotion="user">
      <div
        className={`theme-night relative mx-auto w-full max-w-md overflow-x-clip bg-bg text-text ${framed ? "min-h-full" : "min-h-dvh"} ${inApp ? "lg:max-w-[720px] lg:bg-transparent" : ""}`}
      >
        <motion.div
          aria-hidden
          className={`pointer-events-none absolute inset-x-0 top-0 h-[82dvh] ${inApp ? "lg:fixed lg:left-[243px]" : ""}`}
          style={{ background: HALO[tone] }}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.7, ease: EASE_OUT }}
        />
        <AnimatePresence>
          {editing && (
            <motion.div
              aria-hidden
              className="pointer-events-none fixed inset-0 z-30 mx-auto max-w-md"
              style={{
                boxShadow:
                  "inset 0 0 0 1.5px rgba(187,115,255,0.55), inset 0 0 72px 4px rgba(162,56,255,0.34)",
              }}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.3, ease: EASE_OUT }}
            />
          )}
        </AnimatePresence>
        <main
          className={`relative flex flex-col px-4 pb-[calc(5.75rem+env(safe-area-inset-bottom))] pt-[max(0.75rem,env(safe-area-inset-top))] ${framed ? "min-h-full" : "min-h-dvh"}`}
        >
          {!inApp && (
            <motion.p
              className="mx-auto rounded-full bg-white/10 px-3 py-1 font-display text-xs font-extrabold tracking-wide text-white/85"
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, ease: EASE_OUT }}
            >
              Deezy
            </motion.p>
          )}
          {children}
        </main>
        {!framed && <TabBar active={tab} />}
      </div>
    </MotionConfig>
  );
}

export function RoundButton({
  label,
  onClick,
  href,
  children,
}: {
  label: string;
  onClick?: () => void;
  href?: string;
  children: ReactNode;
}) {
  const cls =
    "grid h-11 w-11 place-items-center rounded-full bg-white/10 text-white transition-colors duration-quick ease-out hover:bg-white/15";
  const icon = (
    <motion.span
      className="grid h-full w-full place-items-center"
      whileTap={{ scale: 0.76, rotate: -8 }}
      transition={TAP}
    >
      {children}
    </motion.span>
  );
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.6 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ ...POP, delay: 0.1 }}
    >
      {href ? (
        <Link href={href} aria-label={label} className={cls}>
          {icon}
        </Link>
      ) : (
        <button type="button" aria-label={label} onClick={onClick} className={cls}>
          {icon}
        </button>
      )}
    </motion.div>
  );
}

// ----------------------------------------------------------------- stickers
/** Un sticker sans son fond : emoji, mini Deezy (`dz:forme:#couleur`) ou pochette (`cv:id`). */
export function StickerGlyph({ value, size = 32 }: { value: string; size?: number }) {
  if (value.startsWith("dz:")) {
    const [, shape, primary] = value.split(":");
    return (
      <span aria-hidden className="grid place-items-center" style={{ width: size, height: size }}>
        <Deezy2D dna={dnaOf({ shape, primary })} className="h-full w-full" title="Deezy" />
      </span>
    );
  }
  if (value.startsWith("cv:")) {
    return (
      <img
        src={`/api/cover/${value.slice(3)}`}
        alt=""
        loading="lazy"
        className="rounded-[22%] object-cover"
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <span aria-hidden className="leading-none" style={{ fontSize: size * 0.92 }}>
      {value}
    </span>
  );
}

/** Les ombres nettes dessinent le contour du glyphe, même pour les emojis multicolores. */
const EMOJI_OUTLINE =
  "drop-shadow(1px 0 0 white) drop-shadow(-1px 0 0 white) " +
  "drop-shadow(0 1px 0 white) drop-shadow(0 -1px 0 white) drop-shadow(0 2px 2px rgb(0 0 0 / 22%))";

export function Sticker({ value, size = 40 }: { value: string; size?: number }) {
  const isEmoji = !value.startsWith("dz:") && !value.startsWith("cv:");
  return (
    <span
      className={`grid shrink-0 place-items-center ${isEmoji ? "" : "overflow-hidden rounded-full bg-white"}`}
      style={{ width: size, height: size, filter: isEmoji ? EMOJI_OUTLINE : undefined }}
    >
      <StickerGlyph value={value} size={Math.round(size * (isEmoji ? 0.82 : 0.66))} />
    </span>
  );
}

// ------------------------------------------------------------------ en-tête
export function DeezyTile({
  person,
  className = "",
}: {
  person: {
    name: string;
    dna?: Partial<DeezyDNA> | null;
    shape?: string | null;
    primary?: string | null;
  };
  className?: string;
}) {
  const dna = dnaOf(person);
  // Tuile claire derrière un Deezy foncé, sombre derrière un Deezy clair : il ressort toujours.
  const background = isLight(dna.primary)
    ? `color-mix(in srgb, ${dna.primary} 22%, #29282D)`
    : `color-mix(in srgb, ${dna.primary} 24%, #F6F0FC)`;
  return (
    <div className={`relative overflow-hidden ${className}`} style={{ background }}>
      <Deezy2D
        dna={dna}
        className="absolute inset-x-0 -bottom-[7%] mx-auto h-[104%] w-full"
        title={person.name}
      />
    </div>
  );
}

const STICKER_SPOTS = [
  { size: 44, className: "-left-5 -top-4" },
  { size: 30, className: "-left-6 top-11" },
  { size: 38, className: "-right-4 -bottom-3" },
] as const;

/** Avatar en vignette arrondie, trois stickers autour, nom et identifiant. */
export function EntityHeader({
  left,
  right,
  avatar,
  stickers,
  title,
  subtitle,
  editing = false,
  onSticker,
  children,
}: {
  left?: ReactNode;
  right?: ReactNode;
  avatar: ReactNode;
  stickers: string[];
  title: string;
  subtitle: ReactNode;
  editing?: boolean;
  onSticker?: (index: number) => void;
  children?: ReactNode;
}) {
  return (
    <header className="relative mt-3 flex flex-col items-center text-center">
      <div className="absolute left-0 top-2">{left}</div>
      <div className="absolute right-0 top-2">{right}</div>
      <div className="relative mt-2 h-[104px] w-[104px]">
        <motion.div
          className="h-full w-full overflow-hidden rounded-[30px] bg-surface"
          initial={{ opacity: 0, scale: 0.7 }}
          animate={{ opacity: 1, scale: 1 }}
          whileTap={{ scale: 0.94 }}
          transition={POP}
        >
          {avatar}
        </motion.div>
        {stickers.slice(0, 3).map((value, i) => {
          const spot = STICKER_SPOTS[i]!;
          const pop = { ...POP, delay: 0.18 + i * 0.09 };
          const shake = editing && Boolean(onSticker);
          const anim = {
            initial: { scale: 0, rotate: -30 },
            animate: { scale: 1, rotate: shake ? [-7, 7, -7] : 0, y: [0, -3, 0] },
            transition: {
              scale: pop,
              rotate: shake ? { duration: 0.5, repeat: Infinity, ease: "easeInOut" as const } : pop,
              y: {
                duration: 3 + i * 0.6,
                repeat: Infinity,
                ease: "easeInOut" as const,
                delay: 0.8,
              },
            },
          };
          return onSticker ? (
            <motion.button
              key={`${i}-${value}`}
              type="button"
              aria-label={`Changer le sticker ${i + 1}`}
              onClick={() => onSticker(i)}
              whileTap={{ scale: 0.8 }}
              className={`absolute rounded-full ${spot.className}`}
              {...anim}
            >
              <Sticker value={value} size={spot.size} />
            </motion.button>
          ) : (
            <motion.span
              key={`${i}-${value}`}
              aria-hidden
              className={`absolute ${spot.className}`}
              {...anim}
            >
              <Sticker value={value} size={spot.size} />
            </motion.span>
          );
        })}
        <AnimatePresence>
          {editing && (
            <motion.span
              className="absolute -top-2.5 left-[52%] whitespace-nowrap rounded-full border border-accent-text bg-bg px-2.5 py-1 text-[10px] font-bold tracking-[0.08em] text-white"
              initial={{ opacity: 0, scale: 0.5, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.5 }}
              transition={POP}
            >
              MODE ÉDITION
            </motion.span>
          )}
        </AnimatePresence>
      </div>
      <motion.h1
        className="mt-4 max-w-full truncate text-[28px] font-extrabold leading-none"
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.34, ease: EASE_OUT, delay: 0.12 }}
      >
        {title}
      </motion.h1>
      <motion.p
        className="mt-1.5 text-sm text-muted"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.3, delay: 0.22 }}
      >
        {subtitle}
      </motion.p>
      {children}
    </header>
  );
}

/** « En écoute » : le titre du moment, dans une pastille pleine largeur. */
export function NowPlayingPill({
  playing,
  caption,
  empty,
}: {
  playing: NowPlaying | null;
  caption?: ReactNode;
  empty: string;
}) {
  return (
    <section aria-label="En écoute" className="mt-6">
      <div className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-white/[0.07] px-4">
        <span className={playing ? "text-white" : "text-muted"}>
          <HeadphonesIcon size={20} />
        </span>
        {playing ? (
          <p className="flex min-w-0 items-baseline gap-1.5">
            <span className="truncate text-sm font-bold">{playing.title}</span>
            <span className="shrink-[2] truncate text-xs text-muted">{playing.artist}</span>
          </p>
        ) : (
          <p className="truncate text-sm text-muted">{empty}</p>
        )}
      </div>
      {playing && caption && (
        <p className="mt-2.5 flex items-center justify-center gap-1.5 text-xs text-muted">
          {caption}
        </p>
      )}
    </section>
  );
}

export function LiveCaption({ live, label }: { live: boolean; label: string }) {
  return (
    <>
      {live ? "En direct" : "Dernière écoute"}
      <BeatGlyph active={live} />
      <span className="font-semibold text-text">{label}</span>
    </>
  );
}

// ------------------------------------------------------------------- onglets
export function Segmented<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (value: T) => void;
  options: { id: T; label: string }[];
}) {
  const group = useId();
  return (
    <div
      role="tablist"
      className="mt-5 grid h-12 rounded-full bg-white/[0.07] p-1"
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      {options.map((opt) => {
        const on = opt.id === value;
        return (
          <button
            key={opt.id}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onChange(opt.id)}
            className={`relative rounded-full text-sm font-bold uppercase tracking-[0.04em] transition-colors duration-quick ${
              on ? "text-white" : "text-muted hover:text-white/80"
            }`}
          >
            {on && (
              <motion.span
                layoutId={`seg-${group}`}
                transition={tween.quick}
                className="absolute inset-0 rounded-full bg-white/[0.14]"
              />
            )}
            <span className="relative">{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}

// -------------------------------------------------------------------- listes
export function SectionHead({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <div className="mt-5 flex items-center justify-between">
      <h2 className="font-text text-sm font-semibold tracking-normal">{title}</h2>
      {action}
    </div>
  );
}

export function TextAction({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="-mr-2 rounded-full px-2 py-1 text-xs font-semibold text-white transition-colors duration-quick hover:bg-white/10"
    >
      {children}
    </button>
  );
}

/** Pochette carrée ; mosaïque 2 × 2 quand la soirée a au moins quatre pochettes. */
export function CoverThumb({
  covers,
  size = 52,
  fallback,
}: {
  covers: (string | null | undefined)[];
  size?: number;
  fallback?: ReactNode;
}) {
  const list = covers.filter((c): c is string => Boolean(c));
  return (
    <span
      aria-hidden
      className="grid shrink-0 overflow-hidden rounded-[6px] bg-surface"
      style={{
        width: size,
        height: size,
        gridTemplateColumns: list.length >= 4 ? "1fr 1fr" : "1fr",
      }}
    >
      {list.length === 0
        ? fallback
        : list
            .slice(0, list.length >= 4 ? 4 : 1)
            .map((src, i) => (
              <img
                key={i}
                src={src}
                alt=""
                loading="lazy"
                decoding="async"
                className="h-full w-full object-cover"
              />
            ))}
    </span>
  );
}

export function TimeChip({ children, live = false }: { children: ReactNode; live?: boolean }) {
  return (
    <span
      className={`tabular shrink-0 rounded-full px-2.5 py-1 text-xs ${
        live ? "bg-purple font-semibold text-white" : "bg-white/[0.08] text-muted"
      }`}
    >
      {children}
    </span>
  );
}

/** Une ligne de liste : vignette, deux lignes de texte, pastille à droite. */
export function Row({
  href,
  external,
  thumb,
  title,
  subtitle,
  chip,
}: {
  href?: string | null;
  external?: boolean;
  thumb: ReactNode;
  title: string;
  subtitle?: ReactNode;
  chip?: ReactNode;
}) {
  const body = (
    <>
      {thumb}
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold leading-tight">{title}</span>
        {subtitle && <span className="mt-0.5 block truncate text-sm text-muted">{subtitle}</span>}
      </span>
      {chip}
    </>
  );
  const cls =
    "-mx-2 flex items-center gap-3.5 rounded-xl px-2 py-2 transition-colors duration-quick";
  if (!href) {
    return (
      <motion.li variants={ITEM} className={cls}>
        {body}
      </motion.li>
    );
  }
  return (
    <motion.li variants={ITEM} whileTap={{ scale: 0.98 }} transition={TAP}>
      {external ? (
        <a href={href} target="_blank" rel="noreferrer" className={`${cls} active:bg-white/[0.06]`}>
          {body}
        </a>
      ) : (
        <Link href={href} className={`${cls} active:bg-white/[0.06]`}>
          {body}
        </Link>
      )}
    </motion.li>
  );
}

/** Le mot géant derrière une rangée de trois pochettes (« favoris », « unisson »). */
export function BigWordStrip({
  word,
  colorClass,
  label,
  items,
}: {
  word: string;
  colorClass: string;
  label: string;
  items: {
    key: string | number;
    cover: string | null | undefined;
    title: string;
    badge?: string;
  }[];
}) {
  if (items.length === 0) return null;
  return (
    <section aria-label={label} className="relative -mx-4 mt-9 overflow-hidden">
      <motion.p
        aria-hidden
        className={`flex items-start justify-center gap-2 font-display text-[19vw] font-extrabold leading-[0.8] min-[448px]:text-[84px] ${colorClass}`}
        initial={{ opacity: 0, y: 36 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.4 }}
        transition={{ duration: 0.5, ease: EASE_OUT }}
      >
        <Twinkle />
        <span>{word}</span>
        <Twinkle delay={0.7} />
      </motion.p>
      <ul className="relative mt-4 grid grid-cols-3 gap-1.5 px-4">
        {items.slice(0, 3).map((item, i) => (
          <motion.li
            key={item.key}
            className="relative aspect-square overflow-hidden rounded-2xl bg-surface"
            initial={{ opacity: 0, y: 28 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.42, ease: EASE_OUT, delay: 0.1 + i * 0.08 }}
          >
            {item.cover && (
              <motion.img
                src={item.cover}
                alt={item.title}
                loading="lazy"
                decoding="async"
                className="h-full w-full object-cover"
                whileTap={{ scale: 1.08 }}
                transition={TAP}
              />
            )}
            {item.badge && (
              <span className="tabular absolute bottom-1.5 left-1.5 rounded-full bg-black/70 px-2 py-0.5 text-[11px] font-bold text-white backdrop-blur-sm">
                {item.badge}
              </span>
            )}
          </motion.li>
        ))}
      </ul>
    </section>
  );
}

/** Étoile qui scintille doucement de part et d'autre du mot géant. */
function Twinkle({ delay = 0 }: { delay?: number }) {
  return (
    <motion.span
      className="inline-grid"
      animate={{ scale: [1, 1.35, 1], rotate: [0, 45, 0], opacity: [1, 0.6, 1] }}
      transition={{ duration: 2.4, repeat: Infinity, ease: "easeInOut", delay }}
    >
      <SparkleIcon size={18} />
    </motion.span>
  );
}

// --------------------------------------------------------------------- états
export function EmptyState({
  title,
  body,
  action,
}: {
  title: string;
  body: string;
  action?: ReactNode;
}) {
  return (
    <motion.div
      className="mt-10 flex flex-col items-center px-4 text-center"
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: EASE_OUT }}
    >
      <span aria-hidden className="flex h-8 items-end gap-1 text-white/25">
        {[0.5, 1, 0.7, 0.4].map((h, i) => (
          <motion.span
            key={i}
            className="beat-oval block w-2 origin-bottom bg-current"
            style={{ height: `${h * 100}%` }}
            animate={{ scaleY: [1, 0.45, 1] }}
            transition={{ duration: 1.1, repeat: Infinity, ease: "easeInOut", delay: i * 0.14 }}
          />
        ))}
      </span>
      <h2 className="mt-5 text-xl font-extrabold leading-tight">{title}</h2>
      <p className="mt-2 max-w-[30ch] text-sm leading-snug text-muted">{body}</p>
      {action && (
        <motion.div className="mt-6" whileTap={{ scale: 0.96 }} transition={TAP}>
          {action}
        </motion.div>
      )}
    </motion.div>
  );
}

export function PillLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="inline-flex h-12 items-center rounded-full bg-white px-6 text-sm font-bold text-black transition-transform duration-quick ease-out active:scale-[0.97]"
    >
      {children}
    </Link>
  );
}

export function PillButton({
  onClick,
  disabled,
  children,
}: {
  onClick: () => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="inline-flex h-12 items-center rounded-full bg-white px-6 text-sm font-bold text-black transition-transform duration-quick ease-out enabled:active:scale-[0.97] disabled:opacity-50"
    >
      {children}
    </button>
  );
}

export function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <EmptyState
      title="Chargement impossible"
      body={message}
      action={<PillButton onClick={onRetry}>Réessayer</PillButton>}
    />
  );
}

/** Silhouette de l'en-tête et de quelques lignes pendant le premier chargement. */
export function HeaderSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div aria-hidden className="mt-5 flex animate-pulse flex-col items-center">
      <div className="h-[104px] w-[104px] rounded-[30px] bg-white/[0.08]" />
      <div className="mt-4 h-7 w-36 rounded-full bg-white/[0.08]" />
      <div className="mt-2.5 h-3.5 w-24 rounded-full bg-white/[0.06]" />
      <div className="mt-6 h-12 w-full rounded-2xl bg-white/[0.06]" />
      <div className="mt-8 h-12 w-full rounded-full bg-white/[0.06]" />
      <ListSkeleton rows={rows} />
    </div>
  );
}

export function ListSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div aria-hidden className="mt-6 w-full animate-pulse space-y-4">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3.5">
          <div className="h-[52px] w-[52px] rounded-[6px] bg-white/[0.08]" />
          <div className="flex-1 space-y-2">
            <div className="h-3.5 w-2/5 rounded-full bg-white/[0.08]" />
            <div className="h-3 w-1/4 rounded-full bg-white/[0.06]" />
          </div>
          <div className="h-6 w-16 rounded-full bg-white/[0.06]" />
        </div>
      ))}
    </div>
  );
}

export function Toast({ message }: { message: string | null }) {
  return (
    <Portal>
      <AnimatePresence>
        {message && (
          <motion.div
            key={message}
            role="status"
            className="pointer-events-none fixed inset-x-0 top-[max(1rem,env(safe-area-inset-top))] z-[70] flex justify-center px-4"
            initial={{ opacity: 0, y: -18, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -12, scale: 0.94 }}
            transition={POP}
          >
            <p className="rounded-full bg-white px-4 py-2 text-sm font-semibold text-black">
              {message}
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    </Portal>
  );
}

/** Titre d'écran des onglets Amis et Soirées. */
export function ScreenTitle({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <div className="mt-6 flex items-end justify-between gap-3">
      <h1 className="text-4xl font-extrabold leading-none">{title}</h1>
      {action}
    </div>
  );
}
