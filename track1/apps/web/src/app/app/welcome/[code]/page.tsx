"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AppShell, Cover, Mosaic, ShakerWord } from "@/components/deezer/AppShell";
import { AppleLogo, GoogleLogo } from "@/components/deezer/brands";
import { fetchNight, plural, store, type NightReplay } from "@/components/deezer/data";
import { IconCheck, IconClose } from "@/components/deezer/icons";
import { Spinner } from "@/components/ui/primitives";

/**
 * Fin de soirée côté invité (souvent pas sur Deezer) : la soirée lui revient, et pour la garder
 * il crée un compte Deezer gratuit. C'est le moment de conversion de Shaker Live.
 */
export default function ShakerLiveWelcome() {
  const { code: raw } = useParams<{ code: string }>();
  const code = raw.toUpperCase();
  const router = useRouter();
  const [night, setNight] = useState<NightReplay | null>(null);
  const [failed, setFailed] = useState(false);
  const [q, setQ] = useState<{ night: string | null; name: string; host: string }>({
    night: null,
    name: "",
    host: "",
  });
  const [sheet, setSheet] = useState(false);
  const [name, setName] = useState("");

  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const v = { night: p.get("night"), name: p.get("name") ?? "", host: p.get("host") ?? "" };
    setQ(v);
    setName(v.name);
    void fetchNight(code).then((d) => (d ? setNight(d) : setFailed(true)));
  }, [code]);

  const hostName = q.host || night?.hostName || "";
  const host = hostName || "tes amis";
  const title =
    night?.title && !/^Soirée \d+$/.test(night.title)
      ? night.title
      : hostName
        ? `Notre soirée chez ${hostName}`
        : `Notre soirée ${code}`;
  const me = night?.guests.find((g) => g.name === q.name);

  function signup(e?: React.FormEvent) {
    e?.preventDefault();
    if (!night) return;
    store.setAccount({
      name: name.trim() || "Moi",
      plan: "free",
      createdAt: Date.now(),
      via: title,
    });
    store.setLive(null);
    store.saveNight({
      code,
      nightId: q.night,
      host,
      title,
      savedAt: Date.now(),
      covers: night.playlist
        .slice(0, 4)
        .map((t) => t.cover ?? null)
        .filter((c): c is string => !!c),
      trackCount: night.playlist.length,
      peak: Math.round(night.peakUnisson),
    });
    router.push("/app/favourites");
  }

  if (!night) {
    return (
      <AppShell tabs={false} player={false}>
        <div className="grid min-h-dvh place-items-center px-6 text-center text-muted">
          {failed ? (
            "Cette soirée n'est plus disponible."
          ) : (
            <Spinner label="Chargement de la soirée" />
          )}
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell tabs={false} player={false}>
      <div className="relative overflow-hidden bg-gradient-to-b from-purple-700 via-purple-950 to-bg px-5 pb-8 pt-[max(1.5rem,env(safe-area-inset-top))]">
        <ShakerWord live className="text-base text-white/80" />
        <h1 className="mt-6 text-[2.5rem] font-extrabold leading-[0.98]">
          {q.name ? `${q.name}, ta` : "Ta"} soirée t&apos;attend.
        </h1>
        <p className="mt-3 max-w-[30ch] text-white/80">
          {plural(night.playlist.length, "titre")} choisi{night.playlist.length > 1 ? "s" : ""} par
          la salle, chez {host}. Garde-les, réécoute-les, partage-les.
        </p>
        <div className="mt-6 flex items-center gap-4">
          <Mosaic
            covers={night.playlist.slice(0, 4).map((t) => t.cover ?? null)}
            className="h-28 w-28 shadow-2xl"
          />
          <div>
            <p className="font-bold">{title}</p>
            <p className="text-sm text-white/70">{plural(night.guestCount, "personne")}</p>
            <p className="mt-2 font-display text-3xl font-extrabold text-acid">
              {Math.round(night.peakUnisson)} %
            </p>
            <p className="text-xs text-white/70">au plus fort de la soirée</p>
          </div>
        </div>
      </div>

      <section className="px-5">
        <div className="grid grid-cols-2 gap-2">
          {night.mostSung && (
            <div className="rounded-beat bg-raised p-4">
              <p className="text-xs text-muted">Le plus chanté</p>
              <p className="mt-1 font-bold leading-tight">{night.mostSung.title}</p>
              <p className="text-xs text-muted">{night.mostSung.artist}</p>
            </div>
          )}
          {night.bestRhythm && (
            <div className="rounded-beat bg-raised p-4">
              <p className="text-xs text-muted">Dans le rythme</p>
              <p className="mt-1 font-bold leading-tight">{night.bestRhythm.name}</p>
              <p className="text-xs text-muted">{Math.round(night.bestRhythm.sync)} % de synchro</p>
            </div>
          )}
          {night.blindtestWinner && (
            <div className="rounded-beat bg-raised p-4">
              <p className="text-xs text-muted">Roi du blind test</p>
              <p className="mt-1 font-bold leading-tight">{night.blindtestWinner.name}</p>
              <p className="text-xs text-muted">{night.blindtestWinner.score} points</p>
            </div>
          )}
          {me && (
            <div className="rounded-beat bg-raised p-4">
              <p className="text-xs text-muted">Toi</p>
              <p className="mt-1 font-bold leading-tight">{me.name}</p>
              <p className="text-xs text-muted">dans le récap de la soirée</p>
            </div>
          )}
        </div>

        <ContextHeritage night={night} me={me} />

        <h2 className="mt-7 text-lg font-extrabold">Les titres qui ont fait bouger la salle</h2>
        <ul className="mt-2">
          {[...night.playlist]
            .sort((a, b) => b.avgUnisson - a.avgUnisson)
            .slice(0, 5)
            .map((t) => (
              <li key={t.id} className="flex items-center gap-3 py-2">
                <Cover src={t.cover} className="h-12 w-12" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{t.title}</p>
                  <p className="truncate text-sm text-muted">{t.artist}</p>
                </div>
                <span className="tabular text-sm font-bold text-accent-text">
                  {Math.round(t.avgUnisson)} %
                </span>
              </li>
            ))}
        </ul>
      </section>

      <div className="sticky bottom-0 mt-6 bg-gradient-to-t from-bg via-bg to-transparent px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-6">
        <button
          onClick={() => setSheet(true)}
          className="flex h-14 w-full items-center justify-center rounded-chip bg-purple text-base font-extrabold text-white"
        >
          Garder ma soirée sur Deezer
        </button>
        <p className="mt-2 text-center text-xs text-muted">Gratuit · sans carte bancaire</p>
        {q.night && (
          <div className="mt-3 flex justify-center gap-5 text-sm font-semibold text-accent-text">
            <Link href={`/night/${q.night}/wrapped`}>Revoir le wrap-up</Link>
            <Link href={`/night/${q.night}`}>Récap de la soirée</Link>
          </div>
        )}
      </div>

      {sheet && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/60"
          onClick={() => setSheet(false)}
        >
          <form
            onSubmit={signup}
            onClick={(e) => e.stopPropagation()}
            className="rise-in w-full max-w-[440px] rounded-t-[28px] bg-raised px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-5"
          >
            <div className="flex items-center justify-between">
              <p className="text-xl font-extrabold">Crée ton compte gratuit</p>
              <button
                type="button"
                aria-label="Fermer"
                onClick={() => setSheet(false)}
                className="p-1 text-muted"
              >
                <IconClose size={22} />
              </button>
            </div>
            <ul className="mt-3 space-y-1.5 text-sm text-muted">
              {["La playlist de la soirée dans tes favoris", "Ton Flow démarre avec ce que la soirée a appris de toi", "Lance ta propre soirée quand tu veux"].map((x) => (
                <li key={x} className="flex items-center gap-2">
                  <IconCheck size={16} className="text-acid" /> {x}
                </li>
              ))}
            </ul>
            <label htmlFor="su-name" className="mt-5 block text-sm font-semibold text-muted">
              Prénom
            </label>
            <input
              id="su-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoComplete="given-name"
              className="mt-2 h-12 w-full rounded-field bg-surface px-4 text-base font-semibold outline-none focus-visible:ring-2 focus-visible:ring-accent-text"
            />
            <div className="mt-4 space-y-2">
              <button
                type="submit"
                className="flex h-12 w-full items-center justify-center gap-2.5 rounded-chip bg-white font-bold text-black"
              >
                <AppleLogo size={20} />
                Continuer avec Apple
              </button>
              <button
                type="submit"
                className="flex h-12 w-full items-center justify-center gap-2.5 rounded-chip bg-surface font-bold"
              >
                <GoogleLogo size={20} />
                Continuer avec Google
              </button>
              <button
                type="submit"
                className="flex h-12 w-full items-center justify-center rounded-chip border border-edge font-bold"
              >
                Continuer avec mon e-mail
              </button>
            </div>
          </form>
        </div>
      )}
    </AppShell>
  );
}

type Guest = NightReplay["guests"][number];

const INTENT_LINE: Record<NonNullable<Guest["intent"]>, string> = {
  decompress: "Tu étais là pour décompresser",
  friends: "Tu étais là pour voir les potes",
  meet: "Tu étais là pour rencontrer du monde",
  letgo: "Tu étais là pour te lâcher",
};

function clock(ts: number): string {
  const d = new Date(ts);
  return `${d.getHours()} h ${String(d.getMinutes()).padStart(2, "0")}`;
}

/**
 * La soirée est le démarrage à froid de Deezer : le nouveau compte gratuit ne part pas vide,
 * il hérite du contexte mesuré pendant la soirée (intention d'arrivée, titre où l'invité a décollé,
 * ses titres les plus dansés) et le traduit en deux Flow datés.
 */
function ContextHeritage({ night, me }: { night: NightReplay; me: Guest | undefined }) {
  const byRoom = [...night.playlist].sort((a, b) => b.avgUnisson - a.avgUnisson);
  const mine = me?.topTracks?.length ? me.topTracks : byRoom.slice(0, 3).map((t) => ({ ...t, trackId: t.id }));
  const calm = [...byRoom].reverse().slice(0, 4);
  const takeoff = me?.takeoff;
  const intro = [
    me?.intent ? INTENT_LINE[me.intent] : null,
    takeoff ? `tu as décollé à ${clock(takeoff.ts)} sur « ${takeoff.title} »` : null,
  ]
    .filter(Boolean)
    .join(", ");
  if (mine.length === 0) return null;

  return (
    <div className="mt-7 rounded-beat bg-gradient-to-br from-purple-700/70 to-raised p-4">
      <p className="text-xs font-bold uppercase tracking-[0.14em] text-acid">Ton Deezer démarre avec ta soirée</p>
      {intro && (
        <p className="mt-2 font-bold leading-snug">
          {intro.charAt(0).toUpperCase() + intro.slice(1)}.
        </p>
      )}
      <ul className="mt-4 space-y-3">
        <li className="flex items-center gap-3">
          <Mosaic covers={calm.map((t) => t.cover ?? null)} className="h-14 w-14 shrink-0" />
          <div className="min-w-0">
            <p className="text-xs text-muted">Demain, 11 h</p>
            <p className="font-bold leading-tight">Ton Flow du lendemain</p>
            <p className="truncate text-xs text-muted">en douceur, avec {calm.map((t) => t.artist).slice(0, 2).join(", ")}</p>
          </div>
        </li>
        <li className="flex items-center gap-3">
          <Mosaic covers={mine.map((t) => t.cover ?? null)} className="h-14 w-14 shrink-0" />
          <div className="min-w-0">
            <p className="text-xs text-muted">Vendredi, 19 h</p>
            <p className="font-bold leading-tight">Ton échauffement</p>
            <p className="truncate text-xs text-muted">les titres qui t&apos;ont fait bouger : {mine.map((t) => t.title).slice(0, 2).join(", ")}</p>
          </div>
        </li>
      </ul>
    </div>
  );
}
