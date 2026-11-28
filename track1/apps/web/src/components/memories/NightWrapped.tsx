"use client";

import Link from "next/link";
import { AnimatePresence, motion, MotionConfig } from "framer-motion";
import { toPng } from "html-to-image";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { StoryCard } from "@/components/replay/StoryCard";
import { GenreBars, Podium } from "@/components/replay/Wrapped";
import { tween } from "@/design/tokens";
import { memoriesApi } from "@/lib/memories";
import { nightDate } from "@/lib/timeAgo";
import { useReducedMotion } from "@/lib/useReducedMotion";
import { useMe, useResource } from "./hooks";
import { CloseIcon } from "./icons";
import { CountUp, EASE_OUT, POP } from "./motion";
import { CoverThumb, DeezyTile, LoadError, StickerGlyph } from "./parts";
import type { NightDetail } from "./types";

const SLIDE_MS = 5200;

const BACKDROPS = [
  "radial-gradient(120% 70% at 50% 0%, rgba(162,56,255,0.55) 0%, rgba(15,13,19,0) 70%)",
  "radial-gradient(110% 70% at 100% 10%, rgba(110,20,189,0.6) 0%, rgba(15,13,19,0) 72%)",
  "radial-gradient(110% 70% at 0% 100%, rgba(78,1,147,0.7) 0%, rgba(15,13,19,0) 72%)",
];

interface Slide {
  key: string;
  body: ReactNode;
}

function Eyebrow({ children }: { children: ReactNode }) {
  return (
    <p className="text-xs font-bold uppercase tracking-[0.14em] text-accent-text">{children}</p>
  );
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n > 1 ? many : one}`;
}

function buildSlides(night: NightDetail): Slide[] {
  const replay = night.replay;
  const slides: Slide[] = [];
  const top = night.topMoments[0];
  const photos = night.cards.filter((c) => c.kind === "photo" && c.photoUrl);

  slides.push({
    key: "intro",
    body: (
      <>
        <Eyebrow>My Deezer Night</Eyebrow>
        <h1 className="mt-3 text-[64px] font-extrabold leading-[0.88]">
          Soirée
          <br />
          <span className="tabular text-purple">{night.code}</span>
        </h1>
        <p className="mt-5 text-lg text-muted">
          {nightDate(night.startedAt)} · {plural(night.guestCount, "invité", "invités")}
        </p>
        <ul className="mt-8 flex flex-wrap gap-x-3 gap-y-4">
          {night.guests.slice(0, 8).map((g, i) => (
            <motion.li
              key={g.guestId ?? g.deezyId ?? i}
              className="w-14 text-center"
              initial={{ opacity: 0, scale: 0, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ ...POP, delay: 0.25 + i * 0.07 }}
            >
              <DeezyTile person={g} className="h-14 w-14 rounded-[18px]" />
              <p className="mt-1 truncate text-[11px] font-semibold text-white/80">{g.name}</p>
            </motion.li>
          ))}
        </ul>
      </>
    ),
  });

  if (night.peakUnisson != null && night.trackCount > 0) {
    slides.push({
      key: "peak",
      body: (
        <>
          <Eyebrow>Votre pic d&apos;ambiance</Eyebrow>
          <p className="tabular mt-2 font-display text-[148px] font-extrabold leading-[0.82] text-acid">
            <CountUp value={night.peakUnisson} />
            <span className="ml-1 text-3xl font-bold text-white/50">/100</span>
          </p>
          {top && (
            <div className="mt-8 flex items-center gap-4">
              <CoverThumb covers={[top.coverProxy || top.cover]} size={72} />
              <p className="min-w-0 text-lg leading-snug">
                <span className="text-muted">Toute la salle ensemble sur</span>
                <br />
                <span className="block truncate font-extrabold">{top.title}</span>
                <span className="block truncate text-sm text-muted">{top.artist}</span>
              </p>
            </div>
          )}
        </>
      ),
    });
  }

  if (night.topMoments.length > 1) {
    slides.push({
      key: "tracks",
      body: (
        <>
          <Eyebrow>Vos titres phares</Eyebrow>
          <h2 className="mt-2 text-4xl font-extrabold leading-none">Ils vous ont réunis</h2>
          <ol className="mt-6 space-y-3">
            {night.topMoments.slice(0, 5).map((m, i) => (
              <motion.li
                key={`${m.trackId ?? m.title}-${i}`}
                className="flex items-center gap-3"
                initial={{ opacity: 0, x: -18 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.36, ease: EASE_OUT, delay: 0.15 + i * 0.09 }}
              >
                <span className="tabular w-5 font-display text-xl font-extrabold text-white/50">
                  {i + 1}
                </span>
                <CoverThumb covers={[m.coverProxy || m.cover]} size={48} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold leading-tight">{m.title}</span>
                  <span className="block truncate text-sm text-muted">{m.artist}</span>
                </span>
                <span className="tabular rounded-full bg-purple/25 px-2.5 py-1 text-xs font-bold text-white">
                  {m.peakUnisson}
                </span>
              </motion.li>
            ))}
          </ol>
        </>
      ),
    });
  }

  if (replay?.topGenres?.length) {
    slides.push({
      key: "genres",
      body: (
        <>
          <Eyebrow>Le son de la soirée</Eyebrow>
          <h2 className="mt-2 text-4xl font-extrabold leading-none">
            {replay.topGenres[0]?.label} en tête
          </h2>
          <div className="mt-8">
            <GenreBars genres={replay.topGenres} tone="story" />
          </div>
        </>
      ),
    });
  }

  if (replay?.podium?.length) {
    slides.push({
      key: "podium",
      body: (
        <>
          <Eyebrow>Les plus impliqués</Eyebrow>
          <h2 className="mt-2 text-4xl font-extrabold leading-none">Le podium</h2>
          <p className="mt-2 text-sm text-muted">
            Synchro avec le groupe et mouvement, à parts égales
          </p>
          <div className="mt-10">
            <Podium podium={replay.podium} tone="story" />
          </div>
        </>
      ),
    });
  }

  if (photos.length > 0) {
    slides.push({
      key: "photos",
      body: (
        <>
          <Eyebrow>Le Space</Eyebrow>
          <h2 className="mt-2 text-4xl font-extrabold leading-none">
            {plural(photos.length, "photo", "photos")} de la soirée
          </h2>
          <ul className={`mt-6 grid gap-2 ${photos.length > 1 ? "grid-cols-2" : "grid-cols-1"}`}>
            {photos.slice(0, 4).map((c) => (
              <li
                key={c.id}
                className={`overflow-hidden rounded-[24px] bg-surface ${
                  photos.length === 1 ? "aspect-[4/5]" : "aspect-square"
                }`}
              >
                <img
                  src={c.photoUrl ?? ""}
                  alt={c.caption || `Photo de ${c.authorName}`}
                  className="h-full w-full object-cover"
                />
              </li>
            ))}
          </ul>
        </>
      ),
    });
  }

  if (night.reactions.length > 0) {
    slides.push({
      key: "reactions",
      body: (
        <>
          <Eyebrow>Vos réactions</Eyebrow>
          <h2 className="mt-2 text-4xl font-extrabold leading-none">La salle a répondu</h2>
          <ul className="mt-8 flex flex-wrap items-end gap-x-6 gap-y-5">
            {night.reactions.slice(0, 5).map((r, i) => (
              <motion.li
                key={r.emoji}
                className="flex flex-col items-center gap-1.5"
                initial={{ opacity: 0, scale: 0, rotate: -25 }}
                animate={{ opacity: 1, scale: 1, rotate: 0 }}
                transition={{ ...POP, delay: 0.2 + i * 0.1 }}
              >
                <StickerGlyph value={r.emoji} size={i === 0 ? 96 : i < 3 ? 64 : 44} />
                <span className="tabular text-sm font-bold text-white/70">× {r.count}</span>
              </motion.li>
            ))}
          </ul>
        </>
      ),
    });
  }

  return slides;
}

/** Le Wrapped d'une soirée : des stories à faire défiler, puis la carte à partager. */
export function NightWrapped({ id }: { id: string }) {
  const me = useMe();
  const night = useResource<NightDetail>(`night:${id}`, () => memoriesApi.night(id, me.id));
  const data = night.data;
  const reduced = useReducedMotion();
  const storyRef = useRef<HTMLDivElement | null>(null);
  const [index, setIndex] = useState(0);
  const [scale, setScale] = useState(0.7);
  const [exporting, setExporting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [playlistUrl, setPlaylistUrl] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const slides = useMemo(() => (data ? buildSlides(data) : []), [data]);
  const hasFinal = Boolean(data?.replay);
  const total = slides.length + (hasFinal ? 1 : 0);
  const current = Math.min(index, Math.max(0, total - 1));
  const onFinal = hasFinal && current === total - 1;

  useEffect(() => {
    const fit = () => setScale(Math.max(0.5, Math.min(0.9, (window.innerHeight - 330) / 640)));
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);

  useEffect(() => {
    if (reduced || total === 0 || current >= total - 1) return;
    const timer = window.setTimeout(() => setIndex(current + 1), SLIDE_MS);
    return () => window.clearTimeout(timer);
  }, [current, reduced, total]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") setIndex((i) => Math.min(total - 1, i + 1));
      else if (e.key === "ArrowLeft") setIndex((i) => Math.max(0, i - 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [total]);

  if (!data) {
    return (
      <main className="theme-night mx-auto grid min-h-dvh max-w-md place-items-center bg-bg px-4 text-text">
        {night.error ? (
          <LoadError message={night.error} onRetry={() => void night.refresh()} />
        ) : (
          <p className="text-sm text-muted">Préparation du Wrapped…</p>
        )}
      </main>
    );
  }

  const download = async () => {
    if (!storyRef.current) return;
    setExporting(true);
    setNote(null);
    try {
      const url = await toPng(storyRef.current, {
        canvasWidth: 1080,
        canvasHeight: 1920,
        pixelRatio: 1,
        cacheBust: true,
      });
      const a = document.createElement("a");
      a.download = `my-deezer-night-${data.code.toLowerCase()}.png`;
      a.href = url;
      a.click();
    } catch {
      setNote("Export impossible sur cet appareil.");
    } finally {
      setExporting(false);
    }
  };

  const savePlaylist = async () => {
    setSaving(true);
    setNote(null);
    try {
      const res = await fetch(`/api/replays/${encodeURIComponent(data.id)}/deezer-playlist`, {
        method: "POST",
      });
      const body = (await res.json().catch(() => ({}))) as { url?: string; detail?: string };
      if (!res.ok || !body.url) throw new Error(body.detail ?? "Enregistrement impossible");
      setPlaylistUrl(body.url);
    } catch (err) {
      setNote(err instanceof Error ? err.message : "Enregistrement impossible");
    } finally {
      setSaving(false);
    }
  };

  const slide = slides[current];

  return (
    <MotionConfig reducedMotion="user">
      <main className="theme-night relative mx-auto flex h-dvh max-w-md flex-col overflow-hidden bg-bg px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-[max(0.75rem,env(safe-area-inset-top))] text-text">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 transition-opacity duration-scene"
          style={{ background: BACKDROPS[current % BACKDROPS.length] }}
        />

        {/* Progression : une barre par story */}
        <div className="relative z-20 flex items-center gap-3">
          <ol aria-label={`Story ${current + 1} sur ${total}`} className="flex flex-1 gap-1">
            {Array.from({ length: total }, (_, i) => (
              <li key={i} className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/20">
                {i < current || reduced ? (
                  <span className={`block h-full ${i <= current ? "bg-white" : ""}`} />
                ) : i === current ? (
                  <motion.span
                    key={`bar-${current}`}
                    className="block h-full origin-left bg-white"
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: 1 }}
                    transition={{ duration: onFinal ? 0.3 : SLIDE_MS / 1000, ease: "linear" }}
                  />
                ) : null}
              </li>
            ))}
          </ol>
          <Link
            href={`/night/${data.id}`}
            aria-label="Fermer le Wrapped"
            className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white/10 transition-transform duration-quick active:scale-95"
          >
            <CloseIcon size={18} />
          </Link>
        </div>

        {/* Zones d'appui : gauche = précédent, droite = suivant */}
        {!onFinal && (
          <>
            <button
              type="button"
              aria-label="Story précédente"
              onClick={() => setIndex(Math.max(0, current - 1))}
              className="absolute inset-y-16 left-0 z-10 w-[32%] cursor-default"
            />
            <button
              type="button"
              aria-label="Story suivante"
              onClick={() => setIndex(Math.min(total - 1, current + 1))}
              className="absolute inset-y-16 right-0 z-10 w-[68%] cursor-default"
            />
          </>
        )}

        <AnimatePresence mode="wait" initial={false}>
          {onFinal && data.replay ? (
            <motion.section
              key="final"
              aria-label="Carte à partager"
              className="relative z-10 flex min-h-0 flex-1 flex-col items-center justify-center"
              initial={reduced ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={tween.enter}
            >
              <div style={{ width: 360 * scale, height: 640 * scale }}>
                <div
                  style={{ width: 360, transform: `scale(${scale})`, transformOrigin: "top left" }}
                >
                  <StoryCard ref={storyRef} data={data.replay} />
                </div>
              </div>
              <div className="mt-5 flex w-full flex-col gap-2">
                <button
                  type="button"
                  onClick={() => void download()}
                  disabled={exporting}
                  className="h-13 min-h-[52px] w-full rounded-full bg-white text-base font-bold text-black transition-transform duration-quick enabled:active:scale-[0.98] disabled:opacity-60"
                >
                  {exporting ? "Export…" : "Télécharger la story"}
                </button>
                {playlistUrl ? (
                  <a
                    href={playlistUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="grid h-12 w-full place-items-center rounded-full bg-purple text-sm font-bold text-white"
                  >
                    Ouvrir la playlist sur Deezer
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={() => void savePlaylist()}
                    disabled={saving || data.trackCount === 0}
                    className="h-12 w-full rounded-full bg-white/10 text-sm font-bold text-white transition-colors duration-quick hover:bg-white/15 disabled:opacity-50"
                  >
                    {saving ? "Enregistrement…" : "Enregistrer la playlist sur Deezer"}
                  </button>
                )}
                <p role="alert" className="min-h-5 text-center text-sm font-semibold text-orange">
                  {note}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIndex(0)}
                className="text-xs font-semibold text-muted underline-offset-4 hover:underline"
              >
                Revoir depuis le début
              </button>
            </motion.section>
          ) : slide ? (
            <motion.section
              key={slide.key}
              className="pointer-events-none relative flex min-h-0 flex-1 flex-col justify-center pb-10"
              initial={reduced ? false : { opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={tween.enter}
            >
              {slide.body}
            </motion.section>
          ) : null}
        </AnimatePresence>

        {!onFinal && (
          <p className="relative text-center text-sm font-medium text-muted">
            <span className="font-display text-base font-extrabold text-text">Deezy</span> — imaginé
            pour Deezer
          </p>
        )}
      </main>
    </MotionConfig>
  );
}
