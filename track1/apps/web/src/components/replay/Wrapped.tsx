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
      className={`relative flex items-end justify-center ${story ? "gap-1" : "gap-2"}`}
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
            <Step3D
              rank={p.rank as 1 | 2 | 3}
              height={Math.round(stepMax * step.h) + (story ? 26 : 28)}
              color={stage ? (big ? brand.purple : "#6B4A8C") : STEP_COLORS[p.rank]!}
              story={story}
              label={step.label}
              score={p.score}
              light={stage || big}
            />
          </div>
        );
      })}
    </div>
  );
}

/** Éclaircit (amt > 0) ou assombrit (amt < 0) une couleur #rrggbb. */
function shade(hex: string, amt: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) =>
    Math.round(amt >= 0 ? v + (255 - v) * amt : v * (1 + amt))
      .toString(16)
      .padStart(2, "0");
  return `#${ch((n >> 16) & 255)}${ch((n >> 8) & 255)}${ch(n & 255)}`;
}

/**
 * Une marche du podium en volume : le dessus vu en perspective (plus clair), la face avant
 * éclairée de biais, l'arête du haut qui accroche la lumière, une ombre portée au sol. Le
 * perso se tient sur le dessus, avec son ombre.
 */
function Step3D({
  rank,
  height,
  color,
  story,
  label,
  score,
  light,
}: {
  rank: 1 | 2 | 3;
  height: number;
  color: string;
  story: boolean;
  label: string;
  score: number;
  light: boolean;
}) {
  const top = story ? 9 : 16;
  // la lumière vient d'en haut à gauche : la marche de droite est plus sombre sur son flanc
  const tilt = rank === 2 ? 0.14 : rank === 3 ? -0.14 : 0;
  return (
    <div className="relative w-full" style={{ marginTop: story ? 2 : 4 }}>
      {/* ombre du perso sur le dessus */}
      <div
        aria-hidden
        className="absolute left-1/2 z-10 -translate-x-1/2 rounded-[50%] bg-black/35 blur-[3px]"
        style={{ top: -top * 0.35, width: "46%", height: top * 0.7 }}
      />
      {/* dessus en perspective */}
      <div
        aria-hidden
        className="absolute inset-x-0 origin-bottom"
        style={{
          top: -top,
          height: top,
          transform: `perspective(${story ? 120 : 220}px) rotateX(52deg)`,
          background: `linear-gradient(180deg, ${shade(color, 0.55)}, ${shade(color, 0.3)})`,
          borderRadius: story ? "6px 6px 0 0" : "10px 10px 0 0",
        }}
      />
      {/* face avant */}
      <div
        className="relative flex w-full flex-col items-center justify-start overflow-hidden"
        style={{
          height,
          paddingTop: story ? 4 : 8,
          background: `linear-gradient(${90 + tilt * 200}deg, ${shade(color, 0.12 + tilt)} 0%, ${color} 45%, ${shade(color, -0.32 + tilt)} 100%)`,
          boxShadow: `inset 0 2px 0 ${shade(color, 0.6)}, inset 0 -${story ? 8 : 18}px ${story ? 12 : 24}px -6px ${shade(color, -0.55)}`,
        }}
      >
        <span
          className={`font-display font-black leading-none ${story ? "text-[14px]" : "text-3xl"}`}
          style={{
            color: light ? "#fff" : "#121016",
            textShadow: light ? `0 2px 0 ${shade(color, -0.45)}` : `0 1px 0 ${shade(color, 0.45)}`,
          }}
        >
          {label}
        </span>
        <span
          className={`font-mono font-bold tabular-nums ${story ? "text-[10px]" : "mt-0.5 text-xs"}`}
          style={{ color: light ? "rgba(255,255,255,0.85)" : "rgba(18,16,22,0.75)" }}
        >
          {score}/100
        </span>
      </div>
      {/* ombre portée au sol */}
      <div
        aria-hidden
        className="absolute inset-x-[6%] -bottom-[6px] -z-10 h-3 rounded-[50%] bg-black/50 blur-md"
      />
    </div>
  );
}
