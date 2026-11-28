"use client";

import { forwardRef } from "react";
import { Deezy2D } from "@/components/deezy/Deezy2D";
import { brand } from "@/design/tokens";
import type { ReplayData, ReplayGuest } from "./types";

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

  const storyGuests = data.guests.slice(0, 6);
  const metronomeId = data.bestRhythm?.guestId ?? null;
  const dateLabel = formatPartyDate(data.startedAt ?? data.createdAt);

  // Distinctions réelles (jamais de tiret vide)
  const badges: { label: string; value: string; accent: string }[] = [];
  if (data.bestRhythm) {
    badges.push({
      label: "Métronome",
      value: `${data.bestRhythm.name} · ${data.bestRhythm.sync}%`,
      accent: brand.acid,
    });
  }
  if (data.blindtestWinner) {
    badges.push({
      label: "Vainqueur Blindé",
      value: `${data.blindtestWinner.name} · ${data.blindtestWinner.score} pts`,
      accent: brand.teal,
    });
  } else if (data.mostEnergetic) {
    badges.push({
      label: "Énergie max",
      value: `${data.mostEnergetic.name} · ${data.mostEnergetic.energy}%`,
      accent: brand.orange,
    });
  }
  if (data.mostSung) {
    badges.push({
      label: "Plus chanté",
      value: data.mostSung.title,
      accent: brand.teal,
    });
  }
  if (data.chorusMoment) {
    badges.push({
      label: "Moment chorale",
      value: `${data.chorusMoment.title} · ${data.chorusMoment.score}%`,
      accent: brand.purple,
    });
  }

  return (
    <div
      ref={ref}
      className="relative flex aspect-[9/16] w-full max-w-[360px] flex-col justify-between overflow-hidden rounded-[28px] p-5 text-white shadow-2xl"
      style={{
        background:
          "radial-gradient(120% 55% at 50% 0%, rgba(162,56,255,0.42) 0%, rgba(22,17,31,0) 60%), linear-gradient(168deg, #120E1A 0%, #1F1236 48%, #0C0A10 100%)",
      }}
    >
      {/* Bande 1 : En-tête + Pic d'Unisson géant */}
      <div>
        <div className="flex items-center justify-between text-[10px] font-extrabold tracking-[0.16em] uppercase text-white/75">
          <span>My Deezer Night</span>
          <span style={{ color: brand.acid }}>#{data.code}</span>
        </div>

        <div className="mt-2.5 flex items-end justify-between gap-2">
          <div>
            <p className="text-[10px] font-bold tracking-[0.16em] uppercase text-white/60">
              Pic d&apos;Unisson
            </p>
            <p
              className="font-display text-[68px] leading-[0.88] font-black tracking-tight tabular-nums"
              style={{ color: brand.acid }}
            >
              {data.peakUnisson}
              <span className="ml-0.5 text-[22px] font-bold text-white/55">/100</span>
            </p>
          </div>
          <div className="pb-1 text-right text-[11px] leading-tight text-white/75">
            {dateLabel && <p className="font-semibold text-white">{dateLabel}</p>}
            <p className="mt-0.5 font-mono text-[10px] uppercase tracking-wider text-white/65">
              {data.guestCount} invité{data.guestCount > 1 ? "s" : ""}
            </p>
          </div>
        </div>
      </div>

      {/* Bande 2 : Courbe égaliseur en ovals + Arc des Deezy */}
      <div className="rounded-2xl border border-white/10 bg-black/35 px-3 pt-3 pb-2">
        <div className="mb-1.5 flex items-center justify-between text-[9px] font-bold tracking-[0.14em] uppercase text-white/55">
          <span>L&apos;égaliseur de la soirée</span>
          <span style={{ color: brand.acid }}>● ≥ 70 unisson</span>
        </div>

        {/* Rangée d'ovals verticaux (beat-ovals) */}
        <div className="relative flex h-[74px] items-end gap-[4px] px-0.5">
          {bars.map((b, idx) => {
            const pct = Math.max(16, Math.min(100, b.u));
            const isPeak = idx === peakIdx;
            const isUnisson = b.u >= 70;
            const fill = isUnisson
              ? brand.acid
              : b.u >= 45
                ? brand.purple
                : "rgba(255,255,255,0.24)";
            return (
              <div
                key={idx}
                className="relative flex h-full flex-1 flex-col items-center justify-end"
              >
                {isPeak && (
                  <span
                    className="mb-1 h-1.5 w-1.5 rounded-full"
                    style={{
                      background: brand.acid,
                      boxShadow: `0 0 8px ${brand.acid}`,
                    }}
                  />
                )}
                <div
                  className="w-full rounded-full"
                  style={{
                    height: `${pct}%`,
                    background: fill,
                    boxShadow: isPeak ? `0 0 10px ${brand.acid}` : undefined,
                  }}
                />
              </div>
            );
          })}
        </div>

        {/* Arc des Deezy 2D de la soirée */}
        {storyGuests.length > 0 && (
          <div className="mt-2 flex items-end justify-center gap-0.5 border-t border-white/10 pt-2">
            {storyGuests.map((g, i) => {
              const mid = (storyGuests.length - 1) / 2;
              const dist = Math.abs(i - mid);
              const lift = Math.round((mid - dist) * 5);
              const isMetronome = g.id === metronomeId;
              return (
                <div
                  key={g.id}
                  className="flex flex-col items-center"
                  style={{
                    transform: `translateY(${-lift}px)`,
                    width: `${Math.floor(100 / Math.max(storyGuests.length, 3))}%`,
                    maxWidth: 56,
                  }}
                >
                  <Deezy2D
                    dna={guestDnaForStory(g, isMetronome)}
                    className="h-[54px] w-[46px]"
                    title={g.name}
                  />
                  <span
                    className="mt-0.5 max-w-full truncate text-[9px] font-bold"
                    style={{ color: isMetronome ? brand.acid : "rgba(255,255,255,0.8)" }}
                  >
                    {g.name}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Bande 3 : Top 3 titres avec pochettes « carré de disque » + Distinctions */}
      <div className="space-y-2.5">
        {data.topMoments.length > 0 && (
          <div className="space-y-1.5 rounded-2xl border border-white/10 bg-white/[0.06] p-2.5">
            <p className="text-[9px] font-extrabold tracking-[0.15em] uppercase text-white/60">
              Top {Math.min(3, data.topMoments.length)} titres phares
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

        {badges.length > 0 && (
          <div className="grid grid-cols-2 gap-1.5">
            {badges.slice(0, 4).map((b) => (
              <div
                key={b.label}
                className="rounded-xl border border-white/10 bg-white/[0.06] px-2.5 py-1.5"
              >
                <p
                  className="text-[9px] font-extrabold tracking-[0.12em] uppercase"
                  style={{ color: b.accent }}
                >
                  {b.label}
                </p>
                <p className="truncate text-[11px] font-bold text-white">{b.value}</p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Bande 4 : Signature */}
      <div className="border-t border-white/15 pt-2 text-center text-[10px] font-semibold tracking-wide text-white/70">
        Deezy — imaginé pour Deezer
      </div>
    </div>
  );
});
