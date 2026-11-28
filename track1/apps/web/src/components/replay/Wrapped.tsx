"use client";

/**
 * Blocs « Wrapped » du replay, partagés par la story 9:16 et la page : top 3 des genres et
 * podium des 3 invités les plus impliqués (avec leur Deezy). Palette Deezer (design/tokens).
 */
import { Deezy2D } from "@/components/deezy/Deezy2D";
import { brand, tertiary } from "@/design/tokens";
import type { ReplayGenre, ReplayPodiumGuest } from "./types";

type Tone = "story" | "page";

/** Une couleur Deezer par rang de genre : violet, acide, rose. */
export const GENRE_COLORS = [brand.purple, brand.acid, tertiary.pink] as const;

export function GenreBars({ genres, tone }: { genres: ReplayGenre[]; tone: Tone }) {
  if (!genres.length) return null;
  const max = Math.max(...genres.map((g) => g.share), 1);
  const story = tone === "story";
  return (
    <ol className={story ? "space-y-1.5" : "space-y-3"} aria-label="Top 3 des genres">
      {genres.slice(0, 3).map((g, i) => {
        const color = GENRE_COLORS[i] ?? brand.teal;
        const width = Math.max(18, Math.round((g.share / max) * 100));
        return (
          <li key={g.genre} className="flex items-center gap-2">
            <span
              className={`font-display font-black tabular-nums ${story ? "w-5 text-[16px]" : "w-7 text-2xl"}`}
              style={{ color: story ? color : "#121016" }}
            >
              {i + 1}
            </span>
            <div className="min-w-0 flex-1">
              <div
                className={`flex items-center justify-between rounded-full px-3 font-extrabold ${
                  story ? "h-7 text-[12px]" : "h-11 text-base"
                }`}
                style={{
                  width: `${width}%`,
                  minWidth: story ? 132 : 180,
                  background: color,
                  color: i === 0 ? "#fff" : "#121016",
                }}
              >
                <span className="truncate">{g.label}</span>
                <span className="ml-2 shrink-0 tabular-nums">{g.share}%</span>
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function podiumDna(p: ReplayPodiumGuest) {
  const shape = (p.dna?.shape ??
    (p.shape === "goutte" || p.shape === "haricot" ? p.shape : "bulle")) as
    "bulle" | "goutte" | "haricot";
  const acc = new Set(p.dna?.accessories ?? []);
  if (p.rank === 1) acc.add("couronne");
  return {
    ...p.dna,
    shape,
    primary: p.dna?.primary ?? p.primary ?? brand.purple,
    eye: p.dna?.eye ?? ("rond" as const),
    accessories: [...acc],
  };
}

const STEP = {
  1: { h: 1, label: "1er" },
  2: { h: 0.68, label: "2e" },
  3: { h: 0.48, label: "3e" },
};
const STEP_COLORS: Record<number, string> = { 1: brand.purple, 2: brand.teal, 3: brand.orange };

/** Podium : 2e à gauche, 1er au centre (plus haut, couronné), 3e à droite. */
export function Podium({ podium, tone }: { podium: ReplayPodiumGuest[]; tone: Tone | "stage" }) {
  if (!podium.length) return null;
  const story = tone === "story";
  const stage = tone === "stage";
  const dark = story || stage;
  const order = [2, 1, 3]
    .map((r) => podium.find((p) => p.rank === r))
    .filter((p): p is ReplayPodiumGuest => !!p);
  const stepMax = story ? 30 : 110;
  return (
    <div
      className={`flex items-end justify-center ${story ? "gap-2" : "gap-4"}`}
      role="list"
      aria-label="Podium des invités les plus impliqués"
    >
      {order.map((p) => {
        const step = STEP[p.rank as 1 | 2 | 3];
        const big = p.rank === 1;
        return (
          <div
            key={p.guestId}
            role="listitem"
            aria-label={`${step.label} : ${p.name}, implication ${p.score} sur 100`}
            className="flex min-w-0 flex-col items-center"
            style={{ width: story ? (big ? 104 : 86) : big ? 150 : 120 }}
          >
            <Deezy2D
              dna={podiumDna(p)}
              className={
                story
                  ? big
                    ? "h-[56px] w-[48px]"
                    : "h-[42px] w-[36px]"
                  : big
                    ? "h-28 w-24"
                    : "h-20 w-16"
              }
              title={p.name}
            />
            <p
              className={`max-w-full truncate font-extrabold ${story ? "text-[11px]" : "mt-1 text-sm"} ${
                dark ? "text-white" : "text-[#121016]"
              }`}
            >
              {p.name}
            </p>
            <div
              className={`flex w-full flex-col items-center justify-start rounded-t-2xl ${story ? "mt-0.5 pt-1" : "mt-1 pt-1.5"}`}
              style={{
                height: Math.round(stepMax * step.h) + (story ? 26 : 28),
                background: stage
                  ? `linear-gradient(180deg, ${big ? brand.purple : "#523967"}, rgba(30,0,57,.72))`
                  : STEP_COLORS[p.rank],
              }}
            >
              <span
                className={`font-display leading-none font-black ${story ? "text-[14px]" : "text-2xl"}`}
                style={{ color: stage || big ? "#fff" : "#121016" }}
              >
                {step.label}
              </span>
              <span
                className={`font-mono font-bold tabular-nums ${story ? "text-[10px]" : "text-xs"}`}
                style={{ color: stage || big ? "rgba(255,255,255,0.85)" : "rgba(18,16,22,0.75)" }}
              >
                {p.score}/100
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
