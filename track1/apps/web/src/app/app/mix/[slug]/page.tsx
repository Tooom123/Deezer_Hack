"use client";

import { useParams, useRouter } from "next/navigation";
import { AppShell, Cover, Mosaic } from "@/components/deezer/AppShell";
import { plural, resolveMix, store, useCatalogTracks, useDemoStore } from "@/components/deezer/data";
import {
  IconChevronLeft,
  IconDownload,
  IconHeart,
  IconPlay,
  IconShare,
  IconShuffle,
  IconWave,
} from "@/components/deezer/icons";
import { Spinner } from "@/components/ui/primitives";

/** Page d'un mix ou d'une playlist du catalogue (même gabarit que « Notre soirée »). */
export default function MixPage() {
  const { slug } = useParams<{ slug: string }>();
  const router = useRouter();
  const tracks = useCatalogTracks();
  const playing = useDemoStore(store.playing);
  const mix = resolveMix(slug, tracks);

  if (!mix) {
    return (
      <AppShell>
        <div className="grid place-items-center py-24 text-muted">
          {tracks.length ? "Playlist indisponible pour le moment." : <Spinner label="Chargement" />}
        </div>
      </AppShell>
    );
  }

  const first = mix.tracks[0];
  return (
    <AppShell>
      <div className="bg-gradient-to-b from-purple-800/70 to-bg px-4 pb-5 pt-[max(1rem,env(safe-area-inset-top))]">
        <button onClick={() => router.back()} aria-label="Retour" className="-ml-1 inline-block p-1">
          <IconChevronLeft size={26} />
        </button>
        <div className="mt-3 flex justify-center">
          {mix.covers.length > 1 ? (
            <Mosaic covers={mix.covers} className="h-56 w-56 shadow-2xl" />
          ) : (
            <Cover src={mix.covers[0]} className="h-56 w-56 shadow-2xl" />
          )}
        </div>
        <h1 className="mt-5 text-[1.9rem] font-extrabold leading-tight">{mix.title}</h1>
        <p className="mt-1 text-sm text-muted">
          {mix.subtitle} · {plural(mix.tracks.length, "titre")}
        </p>
        <div className="mt-4 flex items-center justify-between">
          <div className="flex items-center gap-5 text-muted">
            <IconHeart size={24} />
            <IconDownload size={24} />
            <IconShare size={24} />
          </div>
          <div className="flex items-center gap-4">
            <IconShuffle size={24} className="text-muted" />
            <button
              onClick={() => first && store.setPlaying(first)}
              aria-label="Lecture"
              className="grid h-14 w-14 place-items-center rounded-full bg-purple text-white"
            >
              <IconPlay size={24} />
            </button>
          </div>
        </div>
      </div>

      <ul className="px-4">
        {mix.tracks.map((t) => {
          const on = playing?.title === t.title && playing.artist === t.artist;
          return (
            <li key={t.id}>
              <button
                onClick={() => store.setPlaying(t)}
                className="flex w-full items-center gap-3 py-2 text-left"
              >
                <Cover src={t.cover} className="h-12 w-12" />
                <span className="min-w-0 flex-1">
                  <span className={`block truncate font-semibold ${on ? "text-accent-text" : ""}`}>
                    {t.title}
                  </span>
                  <span className="block truncate text-sm text-muted">{t.artist}</span>
                </span>
                {on && <IconWave size={20} className="text-accent-text" />}
              </button>
            </li>
          );
        })}
      </ul>
    </AppShell>
  );
}
