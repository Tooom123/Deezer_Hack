"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { AppShell, Cover, Mosaic, ShakerWord } from "@/components/deezer/AppShell";
import { fetchNight, plural, store, useDemoStore, type NightReplay } from "@/components/deezer/data";
import { IconChevronLeft, IconDownload, IconHeartFilled, IconPlay, IconShare, IconShuffle } from "@/components/deezer/icons";
import { Spinner } from "@/components/ui/primitives";

/** Page playlist Deezer de « Notre soirée » (même gabarit qu'une playlist du catalogue). */
export default function NightPlaylist() {
  const { code: raw } = useParams<{ code: string }>();
  const code = raw.toUpperCase();
  const nights = useDemoStore(store.nights);
  const saved = nights?.find((n) => n.code === code);
  const [night, setNight] = useState<NightReplay | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    void fetchNight(code).then((d) => (d ? setNight(d) : setFailed(true)));
  }, [code]);

  return (
    <AppShell>
      <div className="bg-gradient-to-b from-purple-800/70 to-bg px-4 pb-5 pt-[max(1rem,env(safe-area-inset-top))]">
        <Link href="/app/favourites" aria-label="Retour" className="-ml-1 inline-block p-1">
          <IconChevronLeft size={26} />
        </Link>
        <div className="mt-3 flex justify-center">
          <Mosaic covers={saved?.covers ?? night?.playlist.slice(0, 4).map((t) => t.cover ?? null) ?? []} className="h-56 w-56 shadow-2xl" />
        </div>
        <h1 className="mt-5 text-[1.9rem] font-extrabold leading-tight">{saved?.title ?? "Notre soirée"}</h1>
        <p className="mt-1 flex items-center gap-2 text-sm text-muted">
          <ShakerWord live className="text-text" />
          {night ? `${plural(night.playlist.length, "titre")} · ${plural(night.guestCount, "personne")}` : ""}
        </p>
        <div className="mt-4 flex items-center justify-between">
          <div className="flex items-center gap-5 text-muted">
            <IconHeartFilled size={24} className="text-purple" />
            <IconDownload size={24} />
            <IconShare size={24} />
          </div>
          <div className="flex items-center gap-4">
            <IconShuffle size={24} className="text-muted" />
            <a
              href={night?.playlist[0]?.deezerUrl ?? "#"}
              target="_blank"
              rel="noreferrer"
              aria-label="Lecture"
              className="grid h-14 w-14 place-items-center rounded-full bg-purple text-white"
            >
              <IconPlay size={24} />
            </a>
          </div>
        </div>
      </div>

      {saved?.nightId && (
        <div className="mx-4 mb-3 grid grid-cols-2 gap-2">
          <Link href={`/night/${saved.nightId}/wrapped`} className="rounded-beat bg-purple p-3 text-sm font-bold text-white">
            Wrap-up
            <span className="block text-xs font-normal text-white/80">les stories de la soirée</span>
          </Link>
          <Link href={`/night/${saved.nightId}`} className="rounded-beat bg-raised p-3 text-sm font-bold">
            Récap
            <span className="block text-xs font-normal text-muted">moments, photos, invités</span>
          </Link>
        </div>
      )}

      {!night ? (
        <div className="grid place-items-center py-16 text-muted">
          {failed ? "Playlist indisponible pour le moment." : <Spinner label="Chargement" />}
        </div>
      ) : (
        <ul className="px-4">
          {night.playlist.map((t, i) => (
            <li key={`${t.id}-${i}`}>
              <a href={t.deezerUrl} target="_blank" rel="noreferrer" className="flex items-center gap-3 py-2">
                <Cover src={t.cover} className="h-12 w-12" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{t.title}</p>
                  <p className="truncate text-sm text-muted">{t.artist}</p>
                </div>
                <span className="text-right text-xs text-muted">
                  <span className="block tabular font-bold text-accent-text">{Math.round(t.avgUnisson)} %</span>
                  synchro
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </AppShell>
  );
}
