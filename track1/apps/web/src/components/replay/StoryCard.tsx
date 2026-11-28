"use client";

import { forwardRef } from "react";
import { Deezy2D } from "@/components/deezy/Deezy2D";
import { brand } from "@/design/tokens";
import type { ReplayData, ReplayGuest } from "./types";
import { GenreBars, Podium } from "./Wrapped";

/** Resample une courbe arbitraire en ``count`` barres d'égaliseur (ovals). */
export function sampleEqualizer(
  curve: ReplayData["curve"],
  topMoments: ReplayData["topMoments"],
  count: number,
): { u: number; ts: number; trackTitle?: string | null; artist?: string | null }[] {
  if (curve.length >= 2) {
    const out: { u: number; ts: number; trackTitle?: string | null; artist?: string | null }[] = [];
    for (let i = 0; i < count; i++) {
      const idx = Math.round((i / Math.max(1, count - 1)) * (curve.length - 1));
      const pt = curve[idx];
      if (pt) {
        out.push({
          u: pt.u,
          ts: pt.ts,
          trackTitle: pt.trackTitle,
          artist: pt.artist,
        });
      }
    }
    return out;
  }
  if (topMoments.length > 0) {
    return Array.from({ length: count }, (_, i) => {
      const m = topMoments[i % topMoments.length]!;
      const wave = 0.65 + 0.35 * Math.sin((i / count) * Math.PI);
      return {
        u: Math.round(m.peakUnisson * wave),
        ts: m.ts,
        trackTitle: m.title,
        artist: m.artist,
      };
    });
  }
  return Array.from({ length: count }, (_, i) => ({
    u: 35 + Math.round(45 * Math.sin((i / Math.max(1, count - 1)) * Math.PI)),
    ts: i,
  }));
}

export function formatPartyDate(ms: number): string {
  try {
    return new Intl.DateTimeFormat("fr-FR", {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(ms));
  } catch {
    return "";
  }
}

function guestDnaForStory(g: ReplayGuest, isMetronome: boolean) {
  const shape = (g.dna?.shape ??
    (g.shape === "goutte" || g.shape === "haricot" ? g.shape : "bulle")) as
    "bulle" | "goutte" | "haricot";
  const primary = g.dna?.primary ?? g.primary ?? brand.purple;
  const acc = new Set(g.dna?.accessories ?? []);
  if (isMetronome && !acc.has("couronne") && !acc.has("casque")) {
    acc.add("couronne");
  }
  return {
    ...g.dna,
    shape,
    primary,
    eye: g.dna?.eye ?? ("rond" as const),
    accessories: [...acc],
  };
}

function StoryCover({ src, title }: { src?: string | null; title: string }) {
  return (
    <div
      className="relative h-9 w-9 shrink-0 overflow-hidden border border-white/15"
      style={{
        borderRadius: "22% / 26%",
        background: `linear-gradient(135deg, ${brand.purple} 0%, #24133D 100%)`,
      }}
      aria-hidden
    >
      {src ? (
        <img src={src} alt={title} crossOrigin="anonymous" className="h-full w-full object-cover" />
      ) : (
        <div className="grid h-full w-full place-items-center text-[10px] font-black text-white/80">
          {title.slice(0, 1).toUpperCase()}
        </div>
      )}
    </div>
  );
}

export const StoryCard = forwardRef<HTMLDivElement, { data: ReplayData }>(function StoryCard(
  { data },
  ref,
) {
  const bars = sampleEqualizer(data.curve, data.topMoments, 24);
  let peakIdx = 0;
  for (let i = 1; i < bars.length; i++) {
    if ((bars[i]?.u ?? 0) >= (bars[peakIdx]?.u ?? 0)) peakIdx = i;
  }
  const genres = data.topGenres ?? [];
  const podium = data.podium ?? [];
  const storyGuests = data.guests.slice(0, 6);
  const metronomeId = data.bestRhythm?.guestId ?? null;
  const dateLabel = formatPartyDate(data.startedAt ?? data.createdAt);

  return (
    <div
      ref={ref}
      className="relative flex aspect-[9/16] w-full max-w-[360px] flex-col justify-between gap-2 overflow-hidden rounded-[28px] p-5 text-white shadow-2xl"
      style={{
        background:
          "radial-gradient(120% 55% at 50% 0%, rgba(162,56,255,0.55) 0%, rgba(22,17,31,0) 62%), radial-gradient(90% 40% at 100% 100%, rgba(255,143,216,0.22) 0%, rgba(22,17,31,0) 70%), linear-gradient(168deg, #120E1A 0%, #1F1236 48%, #0C0A10 100%)",
      }}
    >
      {/* En-tête : titre Wrapped + pic d'unisson */}
      <div>
        <div className="flex items-center justify-between text-[10px] font-extrabold tracking-[0.16em] uppercase text-white/75">
          <span>My Deezer Night</span>
          <span style={{ color: brand.acid }}>#{data.code}</span>
        </div>
        <p className="mt-1.5 font-display text-[24px] leading-[0.95] font-black">
          Ce soir, vous avez
          <br />
          <span style={{ color: brand.acid }}>vibré ensemble.</span>
        </p>
        <div className="mt-1.5 flex items-end justify-between">
          <p className="text-[11px] font-bold text-white/80">
            Pic d&apos;unisson{" "}
            <span
              className="font-display text-[22px] font-black tabular-nums"
              style={{ color: brand.acid }}
            >
              {data.peakUnisson}
            </span>
            <span className="text-white/55">/100</span>
          </p>
          <p className="text-right text-[10px] leading-tight text-white/70">
            {dateLabel && <span className="block font-semibold text-white">{dateLabel}</span>}
            {data.guestCount} invité{data.guestCount > 1 ? "s" : ""}
          </p>
        </div>
      </div>

      {/* Top 3 des genres (sinon : l'égaliseur de la soirée) */}
      <div className="rounded-2xl border border-white/10 bg-black/35 px-3 py-2.5">
        <p className="mb-1.5 text-[9px] font-extrabold tracking-[0.15em] uppercase text-white/60">
          {genres.length ? "Le son de la soirée" : "L'égaliseur de la soirée"}
        </p>
        {genres.length ? (
          <GenreBars genres={genres} tone="story" />
        ) : (
          <div className="flex h-[64px] items-end gap-[4px]">
            {bars.map((b, idx) => (
              <div
                key={idx}
                className="flex-1 rounded-full"
                style={{
                  height: `${Math.max(16, Math.min(100, b.u))}%`,
                  background:
                    b.u >= 70 ? brand.acid : b.u >= 45 ? brand.purple : "rgba(255,255,255,0.24)",
                  boxShadow: idx === peakIdx ? `0 0 10px ${brand.acid}` : undefined,
                }}
              />
            ))}
          </div>
        )}
      </div>

      {/* Podium des plus impliqués (sinon : la troupe des Deezy) */}
      <div className="rounded-2xl border border-white/10 bg-white/[0.05] px-2 pt-2.5">
        <p className="mb-1 px-1 text-[9px] font-extrabold tracking-[0.15em] uppercase text-white/60">
          {podium.length ? "Les plus impliqués" : "La troupe de la soirée"}
        </p>
        {podium.length ? (
          <Podium podium={podium} tone="story" />
        ) : (
          <div className="flex items-end justify-center gap-0.5 pb-2">
            {storyGuests.map((g) => (
              <div key={g.id} className="flex w-[52px] flex-col items-center">
                <Deezy2D
                  dna={guestDnaForStory(g, g.id === metronomeId)}
                  className="h-[54px] w-[46px]"
                  title={g.name}
                />
                <span className="mt-0.5 max-w-full truncate text-[9px] font-bold text-white/80">
                  {g.name}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Top 3 des titres */}
      {data.topMoments.length > 0 && (
        <div className="space-y-1 rounded-2xl border border-white/10 bg-white/[0.06] px-2.5 py-2">
          <p className="text-[9px] font-extrabold tracking-[0.15em] uppercase text-white/60">
            Vos titres à l&apos;unisson
          </p>
          {data.topMoments.slice(0, 3).map((m, idx) => (
            <div key={`${m.title}-${idx}`} className="flex items-center gap-2.5">
              <StoryCover src={m.coverProxy || m.cover} title={m.title} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[12px] leading-tight font-extrabold text-white">
                  {idx + 1}. {m.title}
                </p>
                <p className="truncate text-[10px] text-white/60">{m.artist}</p>
              </div>
              <span
                className="shrink-0 rounded-full px-2 py-0.5 font-mono text-[11px] font-black tabular-nums"
                style={{
                  background:
                    m.peakUnisson >= 70 ? "rgba(252,255,96,0.16)" : "rgba(150,249,243,0.14)",
                  color: m.peakUnisson >= 70 ? brand.acid : brand.teal,
                }}
              >
                {m.peakUnisson}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Signature */}
      <div className="flex items-center justify-between border-t border-white/15 pt-2 text-[10px] font-semibold tracking-wide text-white/70">
        <span>Deezy — imaginé pour Deezer</span>
        {data.blindtestWinner && (
          <span style={{ color: brand.teal }}>🏆 {data.blindtestWinner.name}</span>
        )}
      </div>
    </div>
  );
});
