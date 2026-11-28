import type { CSSProperties, ReactNode } from "react";
import type { StoryScene } from "@/components/replay/StoryBackdrop";
import { Podium } from "@/components/replay/Wrapped";
import { nightDate } from "@/lib/timeAgo";
import { CountUp } from "./motion";
import { CoverThumb, DeezyTile, StickerGlyph } from "./parts";
import type { NightDetail } from "./types";
import styles from "./nightWrapped.module.css";

interface Slide {
  key: Exclude<StoryScene, "final">;
  body: ReactNode;
}

function plural(n: number, one: string, many: string) {
  return `${n} ${n > 1 ? many : one}`;
}

function delay(index: number): CSSProperties {
  return { animationDelay: `${120 + index * 65}ms` };
}

export function buildSlides(night: NightDetail): Slide[] {
  const { replay, topMoments, reactions } = night;
  const top = topMoments[0];
  const photos = night.cards.filter((c) => c.kind === "photo" && c.photoUrl);
  const slides: Slide[] = [
    {
      key: "intro",
      body: (
        <>
          <p className={styles.label}>My Deezer Night</p>
          <h1 className={styles.title}>
            Soirée <span className={styles.code}>{night.code}</span>
          </h1>
          <p className={styles.detail}>
            {nightDate(night.startedAt)} · {plural(night.guestCount, "invité", "invités")}
          </p>
          {!!night.guests.length && (
            <ul className={styles.guests}>
              {night.guests.slice(0, 8).map((g, i) => (
                <li key={g.guestId ?? g.deezyId ?? i} className={styles.reveal} style={delay(i)}>
                  <DeezyTile
                    person={g}
                    className="mx-auto aspect-square w-full max-w-11 rounded-full"
                  />
                  <span className="mt-1 block truncate text-center text-xs">{g.name}</span>
                </li>
              ))}
            </ul>
          )}
        </>
      ),
    },
  ];

  if (night.peakUnisson != null && night.trackCount > 0) {
    slides.push({
      key: "peak",
      body: (
        <>
          <h2 className={styles.label}>Votre pic d’Unisson</h2>
          <p className={styles.score}>
            <CountUp value={night.peakUnisson} />
            <span>/100</span>
          </p>
          {top && (
            <div className={styles.peakTrack}>
              <CoverThumb
                covers={[top.coverProxy || top.cover]}
                size={64}
                fallback={<span className="m-auto">♪</span>}
              />
              <div className="min-w-0">
                <p className="text-sm text-white/70">Toute la salle ensemble sur</p>
                <p className="line-clamp-2 text-xl font-extrabold leading-tight">{top.title}</p>
                <p className="truncate text-sm text-white/80">{top.artist}</p>
              </div>
            </div>
          )}
        </>
      ),
    });
  }

  if (topMoments.length > 1) {
    slides.push({
      key: "tracks",
      body: (
        <>
          <h2 className={styles.title}>
            Vos titres
            <br />
            phares.
          </h2>
          <ol className={styles.tracks}>
            {topMoments.slice(0, 5).map((m, i) => (
              <li key={`${m.trackId ?? m.title}-${i}`} className={styles.reveal} style={delay(i)}>
                <span className={styles.rank}>{String(i + 1).padStart(2, "0")}</span>
                <CoverThumb
                  covers={[m.coverProxy || m.cover]}
                  size={42}
                  fallback={<span className="m-auto text-white">♪</span>}
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-extrabold leading-tight">{m.title}</p>
                  <p className="truncate text-sm opacity-75">{m.artist}</p>
                </div>
                <span
                  className="tabular text-sm font-bold"
                  aria-label={`Unisson ${m.peakUnisson} sur 100`}
                >
                  {m.peakUnisson}
                </span>
              </li>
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
          <p className={styles.label}>Le son de la soirée</p>
          <h2 className={styles.title}>
            {replay.topGenres[0]?.label}
            <br />
            <em>en tête.</em>
          </h2>
          <ol className={styles.genres} aria-label="Top 3 des genres">
            {replay.topGenres.slice(0, 3).map((g, i) => (
              <li key={g.genre} className={styles.reveal} style={delay(i)}>
                <p className="flex items-baseline justify-between gap-3">
                  <strong>{g.label}</strong>
                  <span className="tabular">{g.share} %</span>
                </p>
                <div className={styles.meter}>
                  <span style={{ width: `${Math.max(0, Math.min(100, g.share))}%`, ...delay(i) }} />
                </div>
              </li>
            ))}
          </ol>
        </>
      ),
    });
  }

  if (replay?.podium?.length) {
    slides.push({
      key: "podium",
      body: (
        <>
          <p className={styles.label}>Les plus impliqués</p>
          <h2 className={styles.title}>Le podium.</h2>
          <div className={styles.podium}>
            <Podium podium={replay.podium} tone="stage" />
          </div>
          <p className={styles.podiumNote}>Synchro avec le groupe et mouvement, à parts égales.</p>
        </>
      ),
    });
  }

  if (photos.length) {
    slides.push({
      key: "photos",
      body: (
        <>
          <p className={styles.label}>Le Space</p>
          <h2 className={styles.title}>
            {plural(photos.length, "photo", "photos")}
            <br />
            <em>de la soirée.</em>
          </h2>
          <ul className={styles.prints} data-count={Math.min(4, photos.length)}>
            {photos.slice(0, 4).map((c, i) => (
              <li key={c.id} className={styles.reveal} style={delay(i)}>
                <img src={c.photoUrl!} alt={c.caption || `Photo de ${c.authorName}`} />
              </li>
            ))}
          </ul>
        </>
      ),
    });
  }

  if (reactions.length) {
    slides.push({
      key: "reactions",
      body: (
        <>
          <p className={styles.label}>Vos réactions</p>
          <h2 className={styles.title}>
            La salle
            <br />
            <em>a répondu.</em>
          </h2>
          <ul className={styles.stickers}>
            {reactions.slice(0, 5).map((r, i) => (
              <li key={r.emoji} className={styles.reveal} style={delay(i)}>
                <StickerGlyph value={r.emoji} size={i === 0 ? 80 : 42} />
                <span className="tabular text-sm font-bold">× {r.count}</span>
              </li>
            ))}
          </ul>
        </>
      ),
    });
  }
  return slides;
}
