"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { toPng } from "html-to-image";
import { Deezy2D } from "@/components/deezy/Deezy2D";
import { Cover } from "@/components/stage/NowPlaying";
import { brand } from "@/design/tokens";
import { useReducedMotion } from "@/lib/useReducedMotion";
import { formatPartyDate, sampleEqualizer, StoryCard } from "./StoryCard";
import { GenreBars, Podium } from "./Wrapped";
import type { ReplayData, ReplayMoment } from "./types";

function formatElapsed(ts: number, startTs: number): string {
  const sec = Math.max(0, Math.round((ts - startTs) / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function ReplayScreen({ id }: { id: string }) {
  const [data, setData] = useState<ReplayData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const [selectedMoment, setSelectedMoment] = useState<number | null>(0);
  const [hoveredBar, setHoveredBar] = useState<number | null>(null);
  const storyRef = useRef<HTMLDivElement | null>(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    let active = true;
    fetch(`/api/replays/${encodeURIComponent(id)}`)
      .then(async (res) => {
        if (!res.ok) throw new Error("Ce replay n'existe pas encore ou la soirée a expiré.");
        return (await res.json()) as ReplayData;
      })
      .then((d) => {
        if (active) setData(d);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : "Erreur de chargement");
      });
    return () => {
      active = false;
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [id]);

  const bars = useMemo(
    () => (data ? sampleEqualizer(data.curve, data.topMoments, 36) : []),
    [data],
  );

  // Associe chaque moment du top 5 à la barre la plus proche sur la courbe
  const momentBarMap = useMemo(() => {
    const map = new Map<number, { momentIdx: number; moment: ReplayMoment }>();
    if (!data || bars.length === 0) return map;
    const usedBars = new Set<number>();
    data.topMoments.slice(0, 5).forEach((m, momentIdx) => {
      let bestBar = 0;
      let bestDist = Infinity;
      for (let i = 0; i < bars.length; i++) {
        if (usedBars.has(i)) continue;
        const b = bars[i]!;
        const dist = Math.abs(b.ts - m.ts);
        if (dist < bestDist) {
          bestDist = dist;
          bestBar = i;
        }
      }
      usedBars.add(bestBar);
      map.set(bestBar, { momentIdx, moment: m });
    });
    return map;
  }, [data, bars]);

  const downloadStory = async () => {
    if (!storyRef.current || !data) return;
    setExporting(true);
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
    } finally {
      setExporting(false);
    }
  };

  const toggleRecapSpeech = () => {
    if (!data || typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const synth = window.speechSynthesis;
    if (speaking) {
      synth.cancel();
      setSpeaking(false);
      return;
    }
    synth.cancel();
    const utt = new SpeechSynthesisUtterance(data.djRecap);
    utt.lang = data.lang === "pt" ? "pt-BR" : "fr-FR";
    utt.rate = 1.04;
    utt.onend = () => setSpeaking(false);
    utt.onerror = () => setSpeaking(false);
    setSpeaking(true);
    synth.speak(utt);
  };

  const saveToDeezer = async () => {
    if (!data || saving) return;
    setSaving(true);
    setSaveError(null);
    try {
      const res = await fetch(`/api/replays/${encodeURIComponent(data.id)}/deezer-playlist`, {
        method: "POST",
      });
      const body = (await res.json().catch(() => ({}))) as {
        id?: string;
        url?: string;
        added?: number;
        detail?: string;
      };
      if (!res.ok || !body.url || !body.id)
        throw new Error(body.detail ?? "Enregistrement impossible");
      setData({ ...data, deezerPlaylist: { id: body.id, url: body.url, added: body.added ?? 0 } });
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : "Enregistrement impossible");
    } finally {
      setSaving(false);
    }
  };

  const copyPlaylist = async () => {
    if (!data) return;
    const text = data.playlist
      .map((t, i) => `${i + 1}. ${t.title} — ${t.artist} (${t.deezerUrl})`)
      .join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2400);
    } catch {
      // presse-papiers indisponible
    }
  };

  if (error) {
    return (
      <main className="theme-day grid min-h-dvh place-items-center bg-[#FAF9F7] p-6 text-[#121016]">
        <div className="max-w-md space-y-4 text-center">
          <h1 className="font-display text-4xl font-black">My Deezer Night</h1>
          <p className="text-sm text-[#5A5566]">{error}</p>
          <Link
            href="/"
            className="inline-flex rounded-full px-6 py-3 text-sm font-bold text-white"
            style={{ background: brand.purple }}
          >
            Retour à l&apos;accueil
          </Link>
        </div>
      </main>
    );
  }

  if (!data) {
    return (
      <main className="theme-day grid min-h-dvh place-items-center bg-[#FAF9F7] p-6 text-[#121016]">
        <p className="font-display text-xl font-bold">Préparation du bilan de la soirée…</p>
      </main>
    );
  }

  const startTs = data.curve[0]?.ts ?? data.startedAt ?? data.createdAt;
  const dateLabel = formatPartyDate(data.startedAt ?? data.createdAt);

  // Distinctions réelles (jamais de tiret vide pour Blindé non joué)
  const distinctions: {
    key: string;
    eyebrow: string;
    title: string;
    sub: string;
    accent: string;
  }[] = [];
  if (data.bestRhythm) {
    distinctions.push({
      key: "rhythm",
      eyebrow: "Plus dans le rythme",
      title: data.bestRhythm.name,
      sub: `${data.bestRhythm.sync} % de synchro`,
      accent: brand.purple,
    });
  }
  if (data.blindtestWinner) {
    distinctions.push({
      key: "blindtest",
      eyebrow: "Vainqueur Blindé",
      title: data.blindtestWinner.name,
      sub: `${data.blindtestWinner.score} points`,
      accent: brand.teal,
    });
  } else if (data.mostEnergetic) {
    distinctions.push({
      key: "energy",
      eyebrow: "Invité le plus énergique",
      title: data.mostEnergetic.name,
      sub: `${data.mostEnergetic.energy} % d'énergie`,
      accent: brand.orange,
    });
  } else if (data.chorusMoment) {
    distinctions.push({
      key: "chorus",
      eyebrow: "Moment chorale",
      title: data.chorusMoment.title,
      sub: `${data.chorusMoment.artist} · ${data.chorusMoment.score} %`,
      accent: brand.teal,
    });
  }
  if (data.mostSung) {
    distinctions.push({
      key: "sung",
      eyebrow: "Titre le plus chanté",
      title: data.mostSung.title,
      sub: data.mostSung.artist,
      accent: "#5A5566",
    });
  }

  // Information affichée dans la barre de lecture de la courbe
  const activeBar =
    hoveredBar !== null
      ? bars[hoveredBar]
      : selectedMoment !== null && data.topMoments[selectedMoment]
        ? {
            u: data.topMoments[selectedMoment]!.peakUnisson,
            ts: data.topMoments[selectedMoment]!.ts,
            trackTitle: data.topMoments[selectedMoment]!.title,
            artist: data.topMoments[selectedMoment]!.artist,
          }
        : null;

  return (
    <main className="theme-day min-h-dvh overflow-x-hidden bg-[#FAF9F7] px-4 py-8 text-[#121016] sm:px-8 sm:py-10">
      <div className="mx-auto max-w-5xl space-y-8 sm:space-y-10">
        {/* En-tête éditorial */}
        <header className="flex flex-wrap items-end justify-between gap-4 border-b border-black/10 pb-6">
          <div className="min-w-0">
            <p
              className="text-xs font-extrabold tracking-[0.16em] uppercase"
              style={{ color: brand.purple }}
            >
              Soirée {data.code} · {data.guestCount} invité{data.guestCount > 1 ? "s" : ""}
              {dateLabel ? ` · ${dateLabel}` : ""}
            </p>
            <h1 className="font-display mt-1 text-4xl font-black tracking-tight sm:text-6xl">
              My Deezer Night
            </h1>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => void downloadStory()}
              disabled={exporting}
              className="rounded-full px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:opacity-90 disabled:opacity-50"
              style={{ background: brand.purple }}
            >
              {exporting ? "Export…" : "Télécharger la Story 9:16"}
            </button>
            <button
              type="button"
              onClick={toggleRecapSpeech}
              aria-pressed={speaking}
              className="rounded-full border border-black/15 px-4 py-2.5 text-sm font-bold transition hover:opacity-90"
              style={{
                background: speaking ? brand.teal : "#FFFFFF",
                color: "#121016",
              }}
            >
              {speaking ? "Arrêter l'écoute" : "Écouter le récap"}
            </button>
            <Link
              href={`/stage/${data.code}`}
              className="rounded-full border border-black/15 px-4 py-2.5 text-sm font-bold text-[#121016] transition hover:bg-black/5"
            >
              Retour à la Scène
            </Link>
          </div>
        </header>

        {/* Troupe des Deezy de la soirée en tête */}
        {data.guests.length > 0 && (
          <section aria-label="Les Deezy de la soirée" className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-extrabold tracking-[0.16em] text-[#6B6578] uppercase">
                La troupe de la soirée
              </h2>
              <span className="text-xs font-semibold text-[#6B6578]">
                Pic d&apos;Unisson {data.peakUnisson}/100
              </span>
            </div>
            <div className="flex flex-wrap items-end justify-center gap-3 rounded-3xl border border-black/10 bg-white px-4 py-4 shadow-sm sm:justify-start sm:gap-5 sm:px-6">
              {data.guests.map((g, idx) => {
                const isMetronome = data.bestRhythm?.guestId === g.id;
                const isWinner = data.blindtestWinner?.guestId === g.id;
                const isEnergetic = !isWinner && data.mostEnergetic?.guestId === g.id;
                const dna = g.dna ?? {
                  shape: (g.shape as "bulle" | "goutte" | "haricot") || "bulle",
                  primary: g.primary || brand.purple,
                };
                const badge = isMetronome
                  ? "Métronome"
                  : isWinner
                    ? "Blindé"
                    : isEnergetic
                      ? "Énergie"
                      : null;
                return (
                  <motion.div
                    key={g.id}
                    initial={reduced ? false : { opacity: 0, y: 18, scaleY: 1.24, scaleX: 0.86 }}
                    animate={{ opacity: 1, y: 0, scaleY: 1, scaleX: 1 }}
                    transition={
                      reduced
                        ? { duration: 0 }
                        : { type: "spring", stiffness: 360, damping: 22, delay: idx * 0.06 }
                    }
                    className="flex w-20 flex-col items-center text-center"
                  >
                    <Deezy2D dna={dna} className="h-16 w-14" title={g.name} />
                    <p className="mt-1 w-full truncate text-xs font-extrabold text-[#121016]">
                      {g.name}
                    </p>
                    {badge && (
                      <span
                        className="mt-0.5 rounded-full px-2 py-0.5 text-[10px] font-bold"
                        style={{
                          background: isMetronome
                            ? `${brand.purple}1A`
                            : isWinner
                              ? `${brand.teal}44`
                              : `${brand.orange}22`,
                          color: "#121016",
                        }}
                      >
                        {badge}
                      </span>
                    )}
                  </motion.div>
                );
              })}
            </div>
          </section>
        )}

        {/* Wrapped : top 3 des genres et podium des plus impliqués */}
        {((data.topGenres?.length ?? 0) > 0 || (data.podium?.length ?? 0) > 0) && (
          <div className="grid gap-4 lg:grid-cols-2">
            {(data.topGenres?.length ?? 0) > 0 && (
              <section
                aria-label="Top 3 des genres"
                className="rounded-3xl border border-black/10 bg-white p-6 shadow-sm"
              >
                <h2 className="font-display text-xl font-black">Le son de la soirée</h2>
                <p className="mb-4 text-xs text-[#6B6578]">Part du temps joué par genre</p>
                <GenreBars genres={data.topGenres ?? []} tone="page" />
              </section>
            )}
            {(data.podium?.length ?? 0) > 0 && (
              <section
                aria-label="Podium des plus impliqués"
                className="rounded-3xl border border-black/10 bg-white p-6 shadow-sm"
              >
                <h2 className="font-display text-xl font-black">Les plus impliqués</h2>
                <p className="mb-4 text-xs text-[#6B6578]">
                  Synchro avec le groupe et mouvement, à parts égales
                </p>
                <Podium podium={data.podium ?? []} tone="page" />
              </section>
            )}
          </div>
        )}

        {/* Courbe complète de l'indice sur toute la soirée — « L'égaliseur des corps » */}
        <section
          aria-label="Courbe de l'indice Unisson sur toute la soirée"
          className="rounded-3xl bg-[#121016] p-5 text-white shadow-lg sm:p-6"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p
                className="text-[11px] font-extrabold tracking-[0.16em] uppercase"
                style={{ color: brand.acid }}
              >
                L&apos;égaliseur des corps
              </p>
              <h2 className="font-display mt-0.5 text-xl font-black sm:text-2xl">
                Courbe de la soirée
              </h2>
            </div>
            <div className="min-w-0 text-right">
              {activeBar ? (
                <>
                  <p className="truncate text-sm font-bold text-white">
                    {activeBar.trackTitle
                      ? `${activeBar.trackTitle}${activeBar.artist ? ` — ${activeBar.artist}` : ""}`
                      : `Temps ${formatElapsed(activeBar.ts, startTs)}`}
                  </p>
                  <p className="font-mono text-xs text-white/70 tabular-nums">
                    Unisson{" "}
                    <span
                      className="font-black"
                      style={{ color: activeBar.u >= 70 ? brand.acid : brand.teal }}
                    >
                      {Math.round(activeBar.u)}/100
                    </span>{" "}
                    · {formatElapsed(activeBar.ts, startTs)}
                  </p>
                </>
              ) : (
                <p className="text-xs text-white/65">
                  Survolez ou cliquez un moment pour inspecter
                </p>
              )}
            </div>
          </div>

          {/* Zone égaliseur en ovals verticaux */}
          <div className="relative mt-5 pt-7">
            {/* Ligne seuil unisson à 70 */}
            <div
              className="pointer-events-none absolute inset-x-0 z-10 border-t border-dashed"
              style={{ bottom: "70%", borderColor: `${brand.acid}55` }}
            >
              <span
                className="absolute -top-3 left-0 rounded bg-[#121016]/90 px-1.5 py-0.5 font-mono text-[10px] font-bold"
                style={{ color: brand.acid }}
              >
                70 · UNISSON
              </span>
            </div>

            <div className="flex h-40 items-end gap-1 sm:h-48 sm:gap-1.5">
              {bars.map((b, idx) => {
                const pinned = momentBarMap.get(idx);
                const isSelected = pinned !== undefined && selectedMoment === pinned.momentIdx;
                const isHovered = hoveredBar === idx;
                const pct = Math.max(12, Math.min(100, b.u));
                const isUnisson = b.u >= 70;
                const bg = isUnisson
                  ? brand.acid
                  : b.u >= 45
                    ? brand.purple
                    : "rgba(255,255,255,0.22)";

                return (
                  <button
                    key={idx}
                    type="button"
                    onMouseEnter={() => setHoveredBar(idx)}
                    onMouseLeave={() => setHoveredBar(null)}
                    onFocus={() => setHoveredBar(idx)}
                    onBlur={() => setHoveredBar(null)}
                    onClick={() => {
                      if (pinned) setSelectedMoment(pinned.momentIdx);
                      else setHoveredBar(idx);
                    }}
                    aria-label={`${b.trackTitle ?? "Instant"} — Unisson ${Math.round(b.u)} sur 100`}
                    className="group relative flex h-full flex-1 flex-col items-center justify-end focus:outline-none"
                  >
                    {pinned && (
                      <span
                        className="mb-1.5 grid h-5 w-5 shrink-0 place-items-center rounded-full font-mono text-[10px] font-black transition-transform"
                        style={{
                          background: isSelected ? brand.acid : brand.purple,
                          color: isSelected ? "#121016" : "#FFFFFF",
                          transform: isSelected ? "scale(1.18)" : undefined,
                          boxShadow: isSelected ? `0 0 12px ${brand.acid}` : undefined,
                        }}
                      >
                        {pinned.momentIdx + 1}
                      </span>
                    )}
                    <span
                      className="block w-full rounded-full transition-all"
                      style={{
                        height: `${pct}%`,
                        background: bg,
                        opacity: isSelected || isHovered ? 1 : 0.88,
                        boxShadow:
                          isSelected || isHovered
                            ? `0 0 14px ${isUnisson ? brand.acid : brand.purple}`
                            : undefined,
                      }}
                    />
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2.5 text-[11px] text-white/60">
            <span>Début de soirée</span>
            <span className="flex items-center gap-3">
              <span>
                <span
                  className="mr-1 inline-block h-2 w-2 rounded-full"
                  style={{ background: brand.acid }}
                />
                Unisson ≥ 70
              </span>
              <span>
                <span
                  className="mr-1 inline-block h-2 w-2 rounded-full"
                  style={{ background: brand.purple }}
                />
                Montée
              </span>
            </span>
            <span>Fin · {formatElapsed(bars[bars.length - 1]?.ts ?? startTs, startTs)}</span>
          </div>
        </section>

        {/* Grille principale : Story 9:16 + Récap, Distinctions & Top 5 */}
        <div className="grid gap-8 lg:grid-cols-[360px_minmax(0,1fr)]">
          {/* Carte Story 9:16 exportable */}
          <div className="flex flex-col items-center">
            <StoryCard ref={storyRef} data={data} />
            <p className="mt-2.5 text-xs text-[#6B6578]">
              Format 9:16 prêt à partager · PNG haute définition
            </p>
          </div>

          {/* Colonne droite */}
          <div className="min-w-0 space-y-6">
            {/* Bulle récap DJ */}
            <section
              aria-label="Mot du DJ"
              className="rounded-3xl border border-black/10 bg-white p-6 shadow-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span
                  className="inline-block rounded-full px-3 py-1 text-[11px] font-bold tracking-[0.12em] uppercase"
                  style={{ background: `${brand.teal}44`, color: "#0B3B3A" }}
                >
                  Le mot de Deezy
                </span>
                <button
                  type="button"
                  onClick={toggleRecapSpeech}
                  className="text-xs font-bold underline decoration-black/25 underline-offset-4 hover:decoration-black"
                >
                  {speaking ? "Arrêter" : "Écouter"}
                </button>
              </div>
              <p className="font-display mt-3 text-xl leading-snug font-bold text-[#121016]">
                « {data.djRecap} »
              </p>
            </section>

            {/* Distinctions (aucun tiret vide) */}
            {distinctions.length > 0 && (
              <section
                aria-label="Distinctions de la soirée"
                className={`grid gap-4 ${distinctions.length === 1 ? "grid-cols-1" : distinctions.length === 2 ? "sm:grid-cols-2" : "sm:grid-cols-3"}`}
              >
                {distinctions.map((d) => (
                  <div
                    key={d.key}
                    className="rounded-2xl border border-black/10 bg-white p-4 shadow-sm"
                  >
                    <p className="text-[11px] font-bold tracking-[0.12em] text-[#6B6578] uppercase">
                      {d.eyebrow}
                    </p>
                    <p className="font-display mt-1 truncate text-xl font-black text-[#121016]">
                      {d.title}
                    </p>
                    <p
                      className="mt-0.5 truncate text-xs font-semibold"
                      style={{ color: d.accent }}
                    >
                      {d.sub}
                    </p>
                  </div>
                ))}
              </section>
            )}

            {/* Top 5 moments d'Unisson — cliquables pour mettre en évidence sur la courbe */}
            <section
              aria-label="Top 5 moments"
              className="rounded-3xl border border-black/10 bg-white p-6 shadow-sm"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-lg font-extrabold">
                  Top 5 moments d&apos;Unisson
                </h2>
                <span className="text-xs text-[#6B6578]">Cliquer pour situer sur la courbe</span>
              </div>
              {data.topMoments.length === 0 ? (
                <p className="mt-3 text-sm text-[#6B6578]">
                  Aucun titre complet enregistré sur cette soirée.
                </p>
              ) : (
                <ol className="mt-4 space-y-2.5">
                  {data.topMoments.map((m, idx) => {
                    const active = selectedMoment === idx;
                    return (
                      <li key={`${m.title}-${idx}`}>
                        <button
                          type="button"
                          onClick={() => setSelectedMoment(idx)}
                          aria-pressed={active}
                          className="flex w-full items-center gap-3 rounded-2xl border px-3.5 py-2.5 text-left transition"
                          style={{
                            background: active ? `${brand.purple}12` : "#FAF9F7",
                            borderColor: active ? brand.purple : "transparent",
                          }}
                        >
                          <span
                            className="grid h-7 w-7 shrink-0 place-items-center rounded-full font-mono text-xs font-black text-white"
                            style={{ background: idx === 0 || active ? brand.purple : "#121016" }}
                          >
                            {idx + 1}
                          </span>
                          <Cover src={m.coverProxy || m.cover} size="40px" />
                          <div className="min-w-0 flex-1">
                            <p className="truncate font-bold">{m.title}</p>
                            <p className="truncate text-xs text-[#6B6578]">{m.artist}</p>
                          </div>
                          <span className="shrink-0 font-mono text-sm font-black tabular-nums">
                            {m.peakUnisson}/100
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ol>
              )}
            </section>
          </div>
        </div>

        {/* Playlist « Notre soirée » */}
        <section
          aria-label="Playlist Notre soirée"
          className="rounded-3xl border border-black/10 bg-white p-6 shadow-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-xl font-black">Playlist « Notre soirée »</h2>
              <p className="text-xs text-[#6B6578]">
                {data.playlist.length} titre{data.playlist.length > 1 ? "s" : ""} joué
                {data.playlist.length > 1 ? "s" : ""} ensemble
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {data.deezerPlaylist?.url ? (
                <a
                  href={data.deezerPlaylist.url}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-full px-4 py-2 text-xs font-bold uppercase tracking-wider text-white"
                  style={{ background: brand.purple }}
                >
                  Ouvrir sur Deezer
                </a>
              ) : (
                <button
                  type="button"
                  onClick={() => void saveToDeezer()}
                  disabled={saving || data.playlist.length === 0}
                  className="rounded-full px-4 py-2 text-xs font-bold uppercase tracking-wider text-white disabled:opacity-50"
                  style={{ background: brand.purple }}
                >
                  {saving ? "Enregistrement…" : "Enregistrer sur Deezer"}
                </button>
              )}
              <button
                type="button"
                onClick={() => void copyPlaylist()}
                className="rounded-full border border-black/15 px-4 py-2 text-xs font-bold uppercase tracking-wider hover:bg-black/5"
              >
                {copied ? "Copié !" : "Copier la playlist"}
              </button>
            </div>
          </div>
          {saveError && (
            <p role="alert" className="mt-2 text-sm font-semibold text-[#C2410C]">
              {saveError}
            </p>
          )}

          <ul className="mt-4 divide-y divide-black/10">
            {data.playlist.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-3 py-3 sm:flex-nowrap">
                <Cover src={t.coverProxy || t.cover} size="44px" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-bold">{t.title}</p>
                  <p className="truncate text-xs text-[#6B6578]">{t.artist}</p>
                </div>
                <span className="font-mono text-xs text-[#6B6578] tabular-nums">
                  Unisson {t.avgUnisson}
                </span>
                <a
                  href={t.deezerUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-full px-3.5 py-1.5 text-xs font-bold text-white"
                  style={{ background: brand.purple }}
                >
                  Écouter sur Deezer
                </a>
              </li>
            ))}
          </ul>
        </section>

        <footer className="pb-4 text-center text-xs text-[#6B6578]">
          <span className="font-semibold text-[#121016]">Deezy</span> — imaginé pour Deezer
        </footer>
      </div>
    </main>
  );
}
