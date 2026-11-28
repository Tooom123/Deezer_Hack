"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import { useEffect, useMemo, useState } from "react";
import { AppShell, Avatar, Cover, Mosaic, ShakerWord } from "@/components/deezer/AppShell";
import { fetchNight, groupById, nightFromReplay, plural, store, useDemoStore, type NightReplay } from "@/components/deezer/data";
import { IconChevronLeft, IconPhone, IconTv } from "@/components/deezer/icons";
import { Spinner } from "@/components/ui/primitives";
import { joinUrl } from "@/lib/joinUrl";
import { useConnection } from "@/lib/useConnection";
import { usePartyStore } from "@/store/party";

/**
 * Pilotage de la soirée depuis l'app Deezer de l'hôte : QR pour la salle, Scène à ouvrir sur la TV,
 * compatibilité mesurée en direct, et fin de soirée (la playlist part chez chaque invité).
 */
export default function ShakerLiveHost() {
  const { code: raw } = useParams<{ code: string }>();
  const code = raw.toUpperCase();
  useConnection(code, "console");
  const live = useDemoStore(store.live);
  const group = groupById(live?.groupId ?? "anniv-lea");

  const conn = usePartyStore((s) => s.conn);
  const status = usePartyStore((s) => s.status);
  const party = usePartyStore((s) => s.party);
  const guestsMap = usePartyStore((s) => s.guests);
  const track = usePartyStore((s) => s.track);
  const nextTrack = usePartyStore((s) => s.nextTrack);
  const queueReason = usePartyStore((s) => s.queueReason);
  const u = usePartyStore((s) => Math.round(s.tick?.u ?? 0));
  const flair = usePartyStore((s) => s.tick?.flair ?? null);
  const mode = usePartyStore((s) => s.mode);
  const lastReplayId = usePartyStore((s) => s.lastReplayId);

  const guests = useMemo(
    () => Object.values(guestsMap).filter((g) => g.kind !== "replay" && g.kind !== "radio"),
    [guestsMap],
  );
  const { url, reachable } = joinUrl(code, party?.publicUrl);

  const [ending, setEnding] = useState(false);
  const [night, setNight] = useState<NightReplay | null>(null);
  const [saved, setSaved] = useState<{ url: string } | null>(null);
  const [saving, setSaving] = useState(false);

  // Fin de soirée : le serveur archive la soirée et prévient chaque téléphone (replay.ready).
  useEffect(() => {
    if (!ending || !lastReplayId) return;
    let alive = true;
    void fetchNight(code).then((data) => {
      if (!alive || !data) return;
      setNight(data);
      store.saveNight(nightFromReplay(data, { code, nightId: lastReplayId, host: group.host, groupName: group.name }));
      store.setLive(null);
    });
    return () => {
      alive = false;
    };
  }, [ending, lastReplayId, code, group.host, group.name]);

  function end() {
    if (!conn) return;
    setEnding(true);
    conn.send("console.command", { cmd: "replay.build", args: {} });
  }

  async function saveToDeezer() {
    if (!night) return;
    setSaving(true);
    try {
      const r = await fetch(`/api/replays/${encodeURIComponent(night.id)}/deezer-playlist`, { method: "POST" });
      if (r.ok) setSaved((await r.json()) as { url: string });
    } finally {
      setSaving(false);
    }
  }

  if (night) {
    return (
      <AppShell player={false}>
        <div className="rise-in px-4 pt-[max(1.5rem,env(safe-area-inset-top))]">
          <ShakerWord live className="text-lg" />
          <h1 className="mt-3 text-[2.2rem] font-extrabold leading-[1.02]">C&apos;était une sacrée soirée.</h1>
          <div className="mt-5 flex items-center gap-4 rounded-beat bg-raised p-4">
            <Mosaic covers={night.playlist.slice(0, 4).map((t) => t.cover ?? null)} className="h-20 w-20" />
            <div className="min-w-0">
              <p className="truncate font-bold">Notre soirée · {group.name}</p>
              <p className="text-sm text-muted">
                {plural(night.playlist.length, "titre")} · pic de compatibilité {Math.round(night.peakUnisson)} %
              </p>
            </div>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <div className="rounded-beat bg-raised p-4">
              <p className="font-display text-4xl font-extrabold">{night.guestCount}</p>
              <p className="text-sm text-muted">{night.guestCount > 1 ? "invités ont" : "invité a"} reçu la playlist</p>
            </div>
            <div className="rounded-beat bg-raised p-4">
              <p className="font-display text-4xl font-extrabold text-acid">
                {night.playlist.length}
              </p>
              <p className="text-sm text-muted">{night.playlist.length > 1 ? "titres choisis" : "titre choisi"} par la salle</p>
            </div>
          </div>
          <div className="mt-6 space-y-3">
            <Link
              href={`/app/playlist/${code}`}
              className="flex h-12 items-center justify-center rounded-chip bg-white font-bold text-black"
            >
              Ouvrir la playlist
            </Link>
            <button
              onClick={saveToDeezer}
              disabled={saving || !!saved}
              className="flex h-12 w-full items-center justify-center rounded-chip border border-edge font-bold disabled:opacity-70"
            >
              {saved ? "Enregistrée dans tes playlists Deezer" : saving ? <Spinner label="Enregistrement" /> : "Enregistrer sur mon compte Deezer"}
            </button>
            {saved && (
              <a href={saved.url} target="_blank" rel="noreferrer" className="block text-center text-sm font-semibold text-accent-text">
                Voir sur deezer.com
              </a>
            )}
            <Link href="/app" className="block pt-2 text-center text-sm text-muted">
              Retour à l&apos;accueil
            </Link>
          </div>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell player={false}>
      <header className="flex items-center justify-between px-4 pt-[max(1rem,env(safe-area-inset-top))]">
        <Link href={`/app/shaker/${group.id}`} aria-label="Retour" className="-ml-1 p-1">
          <IconChevronLeft size={26} />
        </Link>
        <span className="flex items-center gap-2 rounded-chip bg-raised px-3 py-1 text-xs font-bold">
          <span className={`h-2 w-2 rounded-full ${status === "open" ? "bg-acid" : "bg-orange"}`} />
          {status === "open" ? "En direct" : "Connexion…"}
        </span>
      </header>

      <div className="px-4 pt-3">
        <ShakerWord live className="text-sm text-muted" />
        <h1 className="mt-1 text-[2.1rem] font-extrabold leading-none">{group.name}</h1>
      </div>

      {/* Inviter la salle */}
      <section className="mx-4 mt-5 rounded-beat bg-white p-4 text-black">
        <div className="flex items-center gap-4">
          <QRCodeSVG value={url} size={116} marginSize={0} />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-black/60">Code de la soirée</p>
            <p className="font-display text-5xl font-extrabold tabular tracking-wider">{code}</p>
            <p className="mt-1 text-xs leading-snug text-black/70">
              Scanner, un prénom, c&apos;est tout. Pas d&apos;app, pas de compte.
            </p>
          </div>
        </div>
        {!reachable && (
          <p className="mt-3 rounded-card bg-orange/15 px-3 py-2 text-xs font-semibold text-[#B2361A]">
            Ouvre cette page via l&apos;adresse du réseau local ou le tunnel pour que les téléphones puissent scanner.
          </p>
        )}
      </section>

      <div className="mx-4 mt-3 grid grid-cols-2 gap-2">
        <a
          href={`/stage/${code}`}
          target="_blank"
          rel="noreferrer"
          className="flex items-center gap-2 rounded-beat bg-raised p-3 text-sm font-bold"
        >
          <IconTv size={22} className="text-accent-text" /> Diffuser sur la TV
        </a>
        <Link href={`/join/${code}`} className="flex items-center gap-2 rounded-beat bg-raised p-3 text-sm font-bold">
          <IconPhone size={22} className="text-accent-text" /> Danser aussi
        </Link>
      </div>

      {/* Compatibilité : sur le papier (Shaker) contre mesurée sur la piste (Live) */}
      <section className="mx-4 mt-5 rounded-beat bg-raised p-4">
        <p className="text-sm font-semibold text-muted">Compatibilité du groupe</p>
        <div className="mt-2 flex items-end gap-6">
          <div>
            <p className="font-display text-6xl font-extrabold leading-none tabular text-purple">{u}</p>
            <p className="mt-1 text-xs text-muted">sur la piste, en direct</p>
          </div>
          <div className="pb-1">
            <p className="font-display text-3xl font-extrabold leading-none tabular text-muted">{group.compat}</p>
            <p className="mt-1 text-xs text-muted">sur le papier</p>
          </div>
        </div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-surface">
          <div className="h-full rounded-full bg-purple transition-[width] duration-scene" style={{ width: `${u}%` }} />
        </div>
        {flair && <p className="mt-3 text-sm">{flair}</p>}
      </section>

      {/* Ce que joue le DJ, et pourquoi */}
      <section className="mx-4 mt-3 rounded-beat bg-raised p-4">
        <p className="text-sm font-semibold text-muted">{mode === "blindtest" ? "Blind test en cours" : "En ce moment"}</p>
        {track ? (
          <div className="mt-2 flex items-center gap-3">
            <Cover src={track.cover} className="h-14 w-14" />
            <div className="min-w-0">
              <p className="truncate font-bold">{track.title}</p>
              <p className="truncate text-sm text-muted">{track.artist}</p>
            </div>
          </div>
        ) : (
          <p className="mt-2 text-sm text-muted">La musique démarre quand la Scène est ouverte sur la TV.</p>
        )}
        {nextTrack && (
          <p className="mt-3 border-t border-line pt-3 text-sm">
            <span className="text-muted">Ensuite : </span>
            <span className="font-semibold">
              {nextTrack.title} · {nextTrack.artist}
            </span>
            {queueReason && <span className="block text-xs text-muted">{queueReason}</span>}
          </p>
        )}
      </section>

      <section className="mx-4 mt-3 rounded-beat bg-raised p-4">
        <p className="text-sm font-semibold text-muted">
          Dans la salle · {guests.length} {guests.length > 1 ? "personnes" : "personne"}
        </p>
        <div className="mt-3 flex flex-wrap gap-3">
          {guests.map((g) => (
            <span key={g.id} className={`flex flex-col items-center gap-1 ${g.connected === false ? "opacity-40" : ""}`}>
              <Avatar member={{ name: g.name, color: g.deezy?.primary ?? "#A238FF" }} size={40} />
              <span className="max-w-14 truncate text-xs">{g.name}</span>
            </span>
          ))}
          {guests.length === 0 && <span className="text-sm text-muted">En attente des premiers scans…</span>}
        </div>
      </section>

      <div className="mx-4 mt-5 grid grid-cols-2 gap-2">
        <button
          onClick={() => conn?.send("console.command", { cmd: mode === "blindtest" ? "blindtest.stop" : "blindtest.start", args: {} })}
          className="h-12 rounded-chip bg-surface text-sm font-bold"
        >
          {mode === "blindtest" ? "Arrêter le blind test" : "Lancer un blind test"}
        </button>
        <button
          onClick={end}
          disabled={ending || !conn}
          className="h-12 rounded-chip bg-purple text-sm font-bold text-white disabled:opacity-60"
        >
          {ending ? <Spinner label="Clôture" /> : "Terminer la soirée"}
        </button>
      </div>
      <p className="mx-4 mt-2 text-center text-xs text-muted">
        À la fin, chaque invité reçoit la playlist et son récap sur son téléphone.
      </p>
    </AppShell>
  );
}
