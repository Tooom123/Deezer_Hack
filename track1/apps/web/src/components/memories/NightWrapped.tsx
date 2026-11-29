"use client";

import Link from "next/link";
import { AnimatePresence, motion, MotionConfig } from "framer-motion";
import { toPng } from "html-to-image";
import { useEffect, useMemo, useRef, useState } from "react";
import { StoryCard } from "@/components/replay/StoryCard";
import { StoryBackdrop } from "@/components/replay/StoryBackdrop";
import { brand, tween } from "@/design/tokens";
import { welcomeHref, hasDeezerAccount } from "@/components/deezer/data";
import { guestStorage } from "@/lib/guestStorage";
import { memoriesApi } from "@/lib/memories";
import { useReducedMotion } from "@/lib/useReducedMotion";
import { useMe, useResource } from "./hooks";
import { CloseIcon } from "./icons";
import { buildSlides } from "./NightWrappedSlides";
import { LoadError } from "./parts";
import styles from "./nightWrapped.module.css";
import type { NightDetail } from "./types";

const SLIDE_MS = 5200;
const LOADING_LINES = [
  "On rejoue la soirée…",
  "On retrouve les titres qui ont fait bouger la salle…",
  "On monte tes stories…",
];

/** Attente du wrap-up : le récap de la soirée se calcule à la demande, ça prend quelques secondes. */
function WrappedLoading() {
  const [line, setLine] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setLine((n) => (n + 1) % LOADING_LINES.length), 1800);
    return () => window.clearInterval(timer);
  }, []);
  return (
    <MotionConfig reducedMotion="user">
      <div role="status" className="relative flex flex-col items-center text-center">
        <span
          aria-hidden
          className="absolute -top-10 h-44 w-44 rounded-full opacity-40 blur-3xl"
          style={{ background: brand.purple }}
        />
        <div aria-hidden className="relative flex h-16 items-end gap-1.5">
          {[0, 1, 2, 3, 4].map((i) => (
            <motion.span
              key={i}
              className="h-full w-2.5 origin-bottom rounded-full"
              style={{ background: brand.purple }}
              animate={{ scaleY: [0.25, 1, 0.45, 0.8, 0.25] }}
              transition={{ duration: 1.1, repeat: Infinity, ease: "easeInOut", delay: i * 0.12 }}
            />
          ))}
        </div>
        <p className="relative mt-6 text-2xl font-extrabold">Ton wrap-up arrive</p>
        <AnimatePresence mode="wait">
          <motion.p
            key={line}
            className="relative mt-2 min-h-10 max-w-[28ch] text-sm text-muted"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.25 }}
          >
            {LOADING_LINES[line]}
          </motion.p>
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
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
  // Invité qui n'a pas encore Deezer : la fin du wrap-up l'invite à garder sa soirée
  const [keepHref, setKeepHref] = useState<string | null>(null);
  useEffect(() => {
    if (data && !hasDeezerAccount())
      setKeepHref(
        welcomeHref(data.code, data.id, guestStorage.profile()?.name ?? "", data.hostName ?? ""),
      );
  }, [data]);

  const slides = useMemo(() => (data ? buildSlides(data) : []), [data]);
  const hasFinal = Boolean(data?.replay);
  const total = slides.length + (hasFinal ? 1 : 0);
  const current = Math.max(0, Math.min(index, total - 1));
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
      if (!total) return;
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
          <WrappedLoading />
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
  const scene = onFinal ? "final" : (slide?.key ?? "intro");

  return (
    <MotionConfig reducedMotion="user">
      <main
        data-scene={scene}
        className={`theme-night relative mx-auto flex h-dvh max-w-md flex-col overflow-hidden bg-bg pb-[max(1rem,env(safe-area-inset-bottom))] pt-[max(0.75rem,env(safe-area-inset-top))] ${styles.reader}`}
      >
        <StoryBackdrop key={scene} scene={scene} />
        <header className="relative z-20 mx-5 flex items-center gap-3">
          <ol aria-label={`Story ${current + 1} sur ${total}`} className="flex flex-1 gap-1">
            {Array.from({ length: total }, (_, i) => (
              <li key={i} className="h-[3px] flex-1 overflow-hidden rounded-full bg-current/20">
                {i < current || reduced ? (
                  <span className={`block h-full ${i <= current ? "bg-current" : ""}`} />
                ) : i === current ? (
                  <motion.span
                    key={`bar-${current}`}
                    className="block h-full origin-left bg-current"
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
            className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-current/10 transition-transform duration-quick active:scale-95"
          >
            <CloseIcon size={18} />
          </Link>
        </header>

        <AnimatePresence mode="wait" initial={false}>
          {onFinal && data.replay ? (
            <motion.section
              key="final"
              aria-label="Carte à partager"
              className="relative z-10 flex min-h-0 flex-1 flex-col items-center justify-center-safe overflow-y-auto px-5"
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
                {keepHref && (
                  <Link
                    href={keepHref}
                    className="grid h-13 min-h-[52px] w-full place-items-center rounded-full bg-purple text-base font-bold text-white transition-transform duration-quick active:scale-[0.98]"
                  >
                    Garder ma soirée sur Deezer
                  </Link>
                )}
                <button
                  type="button"
                  onClick={() => void download()}
                  disabled={exporting}
                  className="h-13 min-h-[52px] w-full rounded-full bg-white text-base font-bold text-black transition-transform duration-quick enabled:active:scale-[0.98] disabled:opacity-60"
                >
                  {exporting ? "Export…" : "Télécharger la story"}
                </button>
                {keepHref ? null : playlistUrl ? (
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
              className={styles.frame}
              initial={reduced ? false : { opacity: 0, y: 8, scale: 0.99 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={
                reduced ? { opacity: 1 } : { opacity: 0, y: -5, transition: { duration: 0.12 } }
              }
              transition={tween.enter}
            >
              <div className={`relative ${styles.composition}`}>
                {slide.body}
                <button
                  type="button"
                  aria-label="Story précédente"
                  disabled={current === 0}
                  onClick={() => setIndex(current - 1)}
                  className="absolute inset-y-0 left-0 w-[32%] cursor-default"
                />
                <button
                  type="button"
                  aria-label="Story suivante"
                  disabled={current === total - 1}
                  onClick={() => setIndex(current + 1)}
                  className="absolute inset-y-0 right-0 w-[68%] cursor-default"
                />
              </div>
            </motion.section>
          ) : null}
        </AnimatePresence>

        {!onFinal && (
          <footer className={styles.footer}>
            <span>
              <b className="font-display text-base">Deezy</b> pour Deezer
            </span>
            <span className="tabular tracking-widest" aria-hidden="true">
              {String(current + 1).padStart(2, "0")} / {String(total).padStart(2, "0")}
            </span>
          </footer>
        )}
      </main>
    </MotionConfig>
  );
}
