"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AppShell, Avatar, Cover, NewBadge, ShakerWord } from "@/components/deezer/AppShell";
import { PLATFORM_COLOR, groupById, store, useCatalogTracks } from "@/components/deezer/data";
import { IconChevronLeft, IconMore, IconPhone, IconPlay, IconShuffle, IconTv, IconWave } from "@/components/deezer/icons";
import { Spinner } from "@/components/ui/primitives";
import { api } from "@/lib/api";

type Tab = "mix" | "live" | "facts" | "members";

export default function ShakerGroupPage() {
  const { group: groupId } = useParams<{ group: string }>();
  const router = useRouter();
  const group = groupById(groupId);
  const tracks = useCatalogTracks();
  const [tab, setTab] = useState<Tab>("mix");
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("tab") === "live") setTab("live");
  }, []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function launch() {
    setBusy(true);
    setError(null);
    try {
      const { code } = await api.createParty(group.host);
      store.setLive({ code, groupId: group.id });
      router.push(`/app/live/${code}`);
    } catch {
      setError("Impossible de lancer la soirée : le serveur Shaker Live ne répond pas.");
      setBusy(false);
    }
  }

  const TABS: { id: Tab; label: string; badge?: boolean }[] = [
    { id: "mix", label: "Mix" },
    { id: "live", label: "Live", badge: true },
    { id: "facts", label: "Fun facts" },
    { id: "members", label: "Membres" },
  ];

  return (
    <AppShell>
      <div className="relative bg-gradient-to-b from-purple-800/80 via-purple-950 to-bg px-4 pb-6 pt-[max(1rem,env(safe-area-inset-top))]">
        <Link href="/app/shaker" aria-label="Retour" className="-ml-1 inline-block p-1">
          <IconChevronLeft size={26} />
        </Link>
        <ShakerWord className="mt-4 block text-sm text-white/70" />
        <h1 className="mt-1 text-[2.4rem] font-extrabold leading-none">{group.name}</h1>
        <div className="mt-4 flex items-center gap-3">
          <div className="flex -space-x-2">
            {group.members.map((m) => (
              <Avatar key={m.name} member={m} size={34} ring />
            ))}
          </div>
          <p className="text-sm text-white/80">
            <span className="font-bold text-white">{group.compat} %</span> compatibles
          </p>
        </div>
      </div>

      <nav className="sticky top-0 z-20 flex gap-1 border-b border-line bg-bg/95 px-2 backdrop-blur" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`relative flex items-center gap-1.5 px-3 py-3 text-sm font-bold ${tab === t.id ? "text-text" : "text-muted"}`}
          >
            {t.label}
            {t.badge && <span className="h-1.5 w-1.5 rounded-full bg-acid" />}
            {tab === t.id && <span className="absolute inset-x-3 bottom-0 h-0.5 rounded-full bg-purple" />}
          </button>
        ))}
      </nav>

      {tab === "mix" && (
        <div className="rise-in">
          <div className="flex items-center justify-between px-4 pt-4">
            <div>
              <p className="font-bold">Mix du groupe</p>
              <p className="text-sm text-muted">{Math.max(tracks.length, 70)} titres · les goûts de {group.members.length} amis</p>
            </div>
            <div className="flex items-center gap-3">
              <IconShuffle size={22} className="text-muted" />
              <span className="grid h-12 w-12 place-items-center rounded-full bg-purple text-white">
                <IconPlay size={20} />
              </span>
            </div>
          </div>

          {/* Le pont vers la nouveauté, au-dessus du mix */}
          <button
            onClick={() => setTab("live")}
            className="mx-4 mt-4 flex w-[calc(100%-2rem)] items-center gap-3 rounded-beat bg-acid p-4 text-left text-black"
          >
            <IconWave size={26} />
            <span className="flex-1">
              <span className="block font-extrabold">C&apos;est pour ce soir ?</span>
              <span className="block text-sm">Passe ce mix en Live : la salle choisit l&apos;ordre.</span>
            </span>
            <NewBadge />
          </button>

          <ul className="mt-3 px-4">
            {tracks.slice(0, 20).map((t, i) => {
              const by = group.members[(i * 7) % group.members.length]!;
              return (
                <li key={t.id} className="flex items-center gap-3 py-2">
                  <Cover src={t.cover} className="h-12 w-12" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{t.title}</p>
                    <p className="truncate text-sm text-muted">{t.artist}</p>
                  </div>
                  <span title={`Dans les goûts de ${by.name}`}>
                    <Avatar member={by} size={22} />
                  </span>
                  <IconMore size={20} className="text-muted" />
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {tab === "live" && (
        <div className="rise-in px-4 pt-5">
          <div className="flex items-center gap-2">
            <ShakerWord live className="text-2xl" />
          </div>
          <h2 className="mt-2 text-[1.9rem] font-extrabold leading-[1.05]">
            Le mix devient une soirée.
          </h2>
          <p className="mt-2 text-muted">
            Plus de file d&apos;attente ni de téléphone qu&apos;on s&apos;arrache. Un DJ vocal part de votre mix et
            le réordonne en direct selon qui bouge ensemble.
          </p>

          <ol className="mt-6 space-y-3">
            {[
              [IconTv, "Diffuse sur la TV ou l'enceinte", "La Scène affiche le QR code et ce qui se passe dans la salle."],
              [IconPhone, "Tes invités scannent", "Un prénom, c'est tout. Pas d'app, pas de compte, même sur Spotify."],
              [IconWave, "La salle choisit", "Les téléphones sentent qui danse ensemble ; le DJ enchaîne en conséquence."],
            ].map(([Icon, title, detail], i) => {
              const I = Icon as typeof IconTv;
              return (
                <li key={i} className="flex gap-3 rounded-beat bg-raised p-4">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-purple/25 text-accent-text">
                    <I size={22} />
                  </span>
                  <span>
                    <span className="block font-bold">{title as string}</span>
                    <span className="block text-sm text-muted">{detail as string}</span>
                  </span>
                </li>
              );
            })}
          </ol>

          <div className="mt-4 rounded-beat border border-line p-4">
            <p className="text-sm text-muted">À la fin</p>
            <p className="mt-1 font-semibold">
              Chaque invité reçoit la playlist de la soirée et son récap, à retrouver sur Deezer.
            </p>
          </div>

          <button
            onClick={launch}
            disabled={busy}
            className="mt-6 flex h-14 w-full items-center justify-center gap-2 rounded-chip bg-purple text-base font-extrabold text-white disabled:opacity-60"
          >
            {busy ? <Spinner label="Lancement" /> : "Lancer la soirée"}
          </button>
          <p role="alert" className="mt-2 min-h-5 text-center text-sm font-semibold text-orange">
            {error}
          </p>
          <p className="text-center text-xs text-muted">Inclus dans Deezer Premium · pour l&apos;hôte uniquement</p>
        </div>
      )}

      {tab === "facts" && (
        <div className="rise-in space-y-3 px-4 pt-5">
          {group.funFacts.map((f) => (
            <div key={f.title} className="rounded-beat bg-raised p-4">
              <p className="text-sm text-muted">{f.title}</p>
              <p className="mt-1 font-display text-2xl font-extrabold">{f.value}</p>
              <p className="mt-1 text-sm text-muted">{f.detail}</p>
            </div>
          ))}
          <div className="rounded-beat border border-dashed border-edge p-4 text-sm text-muted">
            Sur le papier, vous êtes compatibles à {group.compat} %. En Live, on le mesure sur la piste.
          </div>
        </div>
      )}

      {tab === "members" && (
        <ul className="rise-in space-y-2 px-4 pt-5">
          {group.members.map((m) => (
            <li key={m.name} className="flex items-center gap-3 rounded-beat bg-raised p-3">
              <Avatar member={m} size={40} />
              <div className="min-w-0 flex-1">
                <p className="font-bold">
                  {m.name} {m.name === group.host && <span className="text-xs font-semibold text-muted">· organise</span>}
                </p>
                <p className="text-xs text-muted">Écoute surtout {m.topArtist}</p>
              </div>
              <span className="flex items-center gap-1.5 rounded-chip bg-surface px-2.5 py-1 text-xs font-semibold">
                <span className="h-2 w-2 rounded-full" style={{ background: PLATFORM_COLOR[m.platform] }} />
                {m.platform}
              </span>
            </li>
          ))}
        </ul>
      )}
    </AppShell>
  );
}
