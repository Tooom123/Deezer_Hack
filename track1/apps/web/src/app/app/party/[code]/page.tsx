"use client";

import { AnimatePresence, motion } from "framer-motion";
import Link from "next/link";
import { useParams } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import { useEffect, useMemo, useState } from "react";
import { AppShell, Avatar, Cover, Mosaic, ShakerWord } from "@/components/deezer/AppShell";
import { fetchNight, nightFromReplay, plural, store, useDemoStore, type NightReplay } from "@/components/deezer/data";
import { IconCheck, IconChevronLeft, IconPhone, IconShare, IconTv } from "@/components/deezer/icons";
import { AnimatedNumber, Bump, EASE_IN, EASE_OUT, POP_ITEM, PRESS } from "@/components/ui/motion";
import { Spinner } from "@/components/ui/primitives";
import { useJoinUrl } from "@/lib/joinUrl";
import { useConnection } from "@/lib/useConnection";
import { usePartyStore } from "@/store/party";

/**
 * La soirée côté hôte (app Deezer) : inviter (QR), voir les goûts de la salle arriver, lancer la
 * musique sur la TV, piloter, puis terminer : chaque invité reçoit playlist, récap et wrap-up.
 */

// Entrée en cascade des blocs (≤ 400 ms) ; `layout="position"` fait glisser la suite quand la liste grandit
const LAYOUT = { duration: 0.25, ease: EASE_OUT };
function enter(i: number) {
  return {
    initial: { opacity: 0, y: 12 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.26, ease: EASE_OUT, delay: Math.min(i, 3) * 0.04, layout: LAYOUT },
  } as const;
}
const ROW_EXIT = { opacity: 0, transition: { duration: 0.15, ease: EASE_IN } };

export default function PartyHost() {
  const { code: raw } = useParams<{ code: string }>();
  const code = raw.toUpperCase();
  useConnection(code, "console");
  const live = useDemoStore(store.live);

  const conn = usePartyStore((s) => s.conn);
  const status = usePartyStore((s) => s.status);
  const party = usePartyStore((s) => s.party);
  const title = party?.title || (live?.code === code ? live.title : `Soirée ${code}`);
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
  // Le mix de la salle : les artistes de chacun, les plus partagés d'abord
  const mix = useMemo(() => {
    const count = new Map<string, { name: string; picture?: string | null; fans: string[] }>();
    for (const g of guests)
      for (const a of g.liked ?? []) {
        const k = a.name.toLowerCase();
        const e = count.get(k) ?? { name: a.name, picture: a.picture, fans: [] };
        e.fans.push(g.name);
        count.set(k, e);
      }
    return [...count.values()].sort((a, b) => b.fans.length - a.fans.length);
  }, [guests]);
  const withTastes = guests.filter((g) => g.onboarded).length;
  const { url, reachable } = useJoinUrl(code, party?.publicUrl);
  const started = Boolean(track);

  const [ending, setEnding] = useState(false);
  const [night, setNight] = useState<NightReplay | null>(null);
  const [nightId, setNightId] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ url: string } | null>(null);
  const [saving, setSaving] = useState(false);
  // Soirée terminée depuis la TV (bouton de la Scène) : on arrive ici avec ?night=<id>
  const [endedId, setEndedId] = useState<string | null>(null);
  useEffect(() => setEndedId(new URLSearchParams(window.location.search).get("night")), []);
  const replayId = endedId ?? (ending ? lastReplayId : null);

  // Fin de soirée : le serveur archive la soirée et prévient chaque téléphone (replay.ready).
  useEffect(() => {
    if (!replayId) return;
    let alive = true;
    void fetchNight(code).then((data) => {
      if (!alive || !data) return;
      setNight(data);
      setNightId(replayId);
      store.saveNight(
        nightFromReplay(data, {
          code,
          nightId: replayId,
          host: party?.hostName ?? "moi",
          groupName: title,
        }),
      );
      store.setLive(null);
    });
    return () => {
      alive = false;
    };
  }, [replayId, code, party?.hostName, title]);

  function end() {
    if (!conn) return;
    setEnding(true);
    conn.send("console.command", { cmd: "replay.build", args: {} });
  }

  async function share() {
    try {
      if (navigator.share)
        await navigator.share({ title, text: `Rejoins ${title} (code ${code})`, url });
      else await navigator.clipboard.writeText(url);
    } catch {
      /* partage annulé */
    }
  }

  async function saveToDeezer() {
    if (!night) return;
    setSaving(true);
    try {
      const r = await fetch(`/api/replays/${encodeURIComponent(night.id)}/deezer-playlist`, {
        method: "POST",
      });
      if (r.ok) setSaved((await r.json()) as { url: string });
    } finally {
      setSaving(false);
    }
  }

  /* ------------------------------------------------------------- après la soirée */
  if (night) {
    return (
      <AppShell player={false}>
        <div className="rise-in px-4 pt-[max(1.5rem,env(safe-area-inset-top))]">
          <ShakerWord live className="text-lg" />
          <h1 className="mt-3 text-[2.2rem] font-extrabold leading-[1.02]">
            C&apos;était une sacrée soirée.
          </h1>
          <p className="mt-2 text-muted">
            Playlist, récap et wrap-up sont partis sur le téléphone de{" "}
            {plural(night.guestCount, "invité")}.
          </p>

          {nightId && (
            <Link
              href={`/night/${nightId}/wrapped`}
              className="mt-5 block overflow-hidden rounded-beat bg-gradient-to-br from-purple-600 via-purple-900 to-black p-5"
            >
              <p className="text-xs font-bold uppercase tracking-wide text-accent-text">
                My Deezer Night
              </p>
              <p className="mt-1 font-display text-[1.9rem] font-extrabold leading-tight">
                Le wrap-up de la soirée
              </p>
              <p className="mt-1 text-sm text-white/75">
                Pic à {Math.round(night.peakUnisson)} %, le son de la soirée, le podium, vos titres
                à l&apos;unisson.
              </p>
              <span className="mt-4 inline-flex h-11 items-center rounded-chip bg-white px-5 text-sm font-extrabold text-black">
                Regarder les stories
              </span>
            </Link>
          )}

          <div className="mt-3 grid grid-cols-2 gap-2">
            {nightId && (
              <Link href={`/night/${nightId}`} className="rounded-beat bg-raised p-4">
                <p className="font-bold">Récap de la soirée</p>
                <p className="mt-1 text-xs text-muted">Titres, moments, photos et invités</p>
              </Link>
            )}
            <Link
              href={`/app/playlist/${code}`}
              className="flex items-center gap-3 rounded-beat bg-raised p-4"
            >
              <Mosaic
                covers={night.playlist.slice(0, 4).map((t) => t.cover ?? null)}
                className="h-11 w-11 shrink-0"
              />
              <span>
                <span className="block font-bold">Playlist</span>
                <span className="block text-xs text-muted">
                  {plural(night.playlist.length, "titre")}
                </span>
              </span>
            </Link>
          </div>

          <button
            onClick={() => void saveToDeezer()}
            disabled={saving || !!saved}
            className="mt-4 flex h-12 w-full items-center justify-center rounded-chip border border-edge font-bold disabled:opacity-70"
          >
            {saved ? (
              "Enregistrée dans tes playlists Deezer"
            ) : saving ? (
              <Spinner label="Enregistrement" />
            ) : (
              "Enregistrer la playlist sur mon compte"
            )}
          </button>
          {saved && (
            <a
              href={saved.url}
              target="_blank"
              rel="noreferrer"
              className="mt-2 block text-center text-sm font-semibold text-accent-text"
            >
              Voir sur deezer.com
            </a>
          )}
          <Link href="/app/party" className="mt-4 block text-center text-sm text-muted">
            Retour à Soirée
          </Link>
        </div>
      </AppShell>
    );
  }

  /* ------------------------------------------------------------- avant / pendant */
  return (
    <AppShell player={false}>
      <header className="flex items-center justify-between px-4 pt-[max(1rem,env(safe-area-inset-top))]">
        <Link href="/app/party" aria-label="Retour" className="-ml-1 p-1">
          <IconChevronLeft size={26} />
        </Link>
        <span className="flex items-center gap-2 rounded-chip bg-raised px-3 py-1 text-xs font-bold">
          <span className={`h-2 w-2 rounded-full ${status === "open" ? "bg-acid" : "bg-orange"}`} />
          {status !== "open" ? "Connexion…" : started ? "En direct" : "Salon ouvert"}
        </span>
      </header>

      <div className="px-4 pt-3">
        <ShakerWord live className="text-sm text-muted" />
        <h1 className="mt-1 text-[2.1rem] font-extrabold leading-none">{title}</h1>
      </div>

      {/* 1. Inviter */}
      <motion.section {...enter(0)} className="mx-4 mt-5 rounded-beat bg-white p-4 text-black lg:p-8">
        <div className="flex items-center gap-4 lg:gap-10">
          <QRCodeSVG value={url} size={116} marginSize={0} className="lg:h-[260px] lg:w-[260px]" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-black/60 lg:text-xl">Code de la soirée</p>
            <p className="font-display text-5xl font-extrabold tabular tracking-wider lg:text-[7.5rem] lg:leading-none">{code}</p>
            <motion.button {...PRESS} onClick={() => void share()} className="mt-1 flex items-center gap-1.5 text-sm font-bold text-purple-700 lg:mt-3 lg:text-lg">
              <IconShare size={16} /> Envoyer le lien
            </motion.button>
          </div>
        </div>
        {!reachable && (
          <p className="mt-3 rounded-card bg-orange/15 px-3 py-2 text-xs font-semibold text-[#B2361A]">
            Ouvre cette page via l&apos;adresse du réseau local ou le tunnel pour que les téléphones
            puissent scanner.
          </p>
        )}
      </motion.section>

      {/* 2. Les goûts de la salle */}
      <motion.section {...enter(1)} className="mx-4 mt-3 rounded-beat bg-raised p-4">
        <div className="flex items-baseline justify-between">
          <p className="font-bold">Dans la salle</p>
          <p className="text-sm text-muted">
            <Bump value={withTastes} />/<Bump value={guests.length} /> goûts ajoutés
          </p>
        </div>
        <ul className="mt-3 space-y-2">
          <AnimatePresence initial={false}>
            {guests.map((g) => (
              <motion.li
                key={g.id}
                layout="position"
                initial={{ opacity: 0, y: 10, scale: 0.96 }}
                animate={{ opacity: g.connected === false ? 0.4 : 1, y: 0, scale: 1 }}
                exit={ROW_EXIT}
                transition={{ duration: 0.26, ease: EASE_OUT, layout: LAYOUT }}
                className="flex items-center gap-3"
              >
                <Avatar member={{ name: g.name, color: g.deezy?.primary ?? "#A238FF" }} size={36} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold">{g.name}</p>
                  <p className="truncate text-xs text-muted">
                    {g.liked?.length ? g.liked.map((a) => a.name).join(", ") : "choisit ses goûts…"}
                  </p>
                </div>
                <AnimatePresence initial={false}>
                  {g.onboarded && (
                    <motion.span
                      key="ok"
                      variants={POP_ITEM}
                      initial="hidden"
                      animate="show"
                      exit="exit"
                      className="grid h-6 w-6 place-items-center rounded-full bg-acid text-black"
                    >
                      <IconCheck size={14} />
                    </motion.span>
                  )}
                </AnimatePresence>
              </motion.li>
            ))}
          </AnimatePresence>
          {guests.length === 0 && <li className="text-sm text-muted">En attente des premiers scans…</li>}
        </ul>
        <Link
          href={`/join/${code}`}
          className="mt-4 flex h-11 items-center justify-center gap-2 rounded-chip bg-surface text-sm font-bold"
        >
          <IconPhone size={18} /> Ajouter mes goûts et danser aussi
        </Link>
      </motion.section>

      {mix.length > 0 && (
        <motion.section {...enter(2)} layout="position" className="mx-4 mt-3 rounded-beat bg-raised p-4">
          <p className="font-bold">Le mix de la salle</p>
          <p className="text-xs text-muted">Le DJ choisit ce qui plaît à tout le monde à la fois</p>
          <ul className="mt-3 flex flex-wrap gap-2">
            <AnimatePresence initial={false}>
              {mix.slice(0, 14).map((a) => (
                <motion.li
                  key={a.name}
                  layout="position"
                  variants={POP_ITEM}
                  initial="hidden"
                  animate="show"
                  exit="exit"
                  transition={{ layout: LAYOUT }}
                  className={`rounded-chip px-3 py-1.5 text-sm font-semibold ${a.fans.length > 1 ? "bg-purple text-white" : "bg-surface"}`}
                  title={a.fans.join(", ")}
                >
                  {a.name}
                  {a.fans.length > 1 && (
                    <span className="ml-1 text-white/75">
                      <Bump value={a.fans.length}>×{a.fans.length}</Bump>
                    </span>
                  )}
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
        </motion.section>
      )}

      {/* 3. La musique : la Scène (TV, enceinte) joue les titres complets */}
      <motion.a
        {...enter(3)}
        {...PRESS}
        layout="position"
        href={`/stage/${code}`}
        target="_blank"
        rel="noreferrer"
        className="mx-4 mt-4 flex h-14 items-center justify-center gap-2 rounded-chip bg-purple text-base font-extrabold text-white"
      >
        <IconTv size={22} /> Lancer la musique sur la TV
      </motion.a>
      {started && (
        <>
          <motion.section {...enter(0)} layout="position" className="mx-4 mt-3 rounded-beat bg-raised p-4">
            <p className="text-sm font-semibold text-muted">L&apos;ambiance de la salle</p>
            <p className="mt-1 font-display text-6xl font-extrabold leading-none tabular text-purple">
              <AnimatedNumber value={u} />
            </p>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-surface">
              <div
                className="h-full rounded-full bg-purple transition-[width] duration-scene"
                style={{ width: `${u}%` }}
              />
            </div>
            <AnimatePresence mode="wait" initial={false}>
              {flair && (
                <motion.p
                  key={flair}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0, transition: { duration: 0.24, ease: EASE_OUT } }}
                  exit={ROW_EXIT}
                  className="mt-3 text-sm"
                >
                  {flair}
                </motion.p>
              )}
            </AnimatePresence>
          </motion.section>

          <motion.section {...enter(1)} layout="position" className="mx-4 mt-3 rounded-beat bg-raised p-4">
            <p className="text-sm font-semibold text-muted">{mode === "blindtest" ? "Blind test en cours" : "En ce moment"}</p>
            <AnimatePresence mode="wait" initial={false}>
              {track && (
                <motion.div
                  key={`${track.title}·${track.artist}`}
                  initial={{ opacity: 0, x: 12 }}
                  animate={{ opacity: 1, x: 0, transition: { duration: 0.26, ease: EASE_OUT } }}
                  exit={{ opacity: 0, x: -12, transition: { duration: 0.15, ease: EASE_IN } }}
                  className="mt-2 flex items-center gap-3"
                >
                  <Cover src={track.cover} className="h-14 w-14" />
                  <div className="min-w-0">
                    <p className="truncate font-bold">{track.title}</p>
                    <p className="truncate text-sm text-muted">{track.artist}</p>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
            {nextTrack && (
              <p className="mt-3 border-t border-line pt-3 text-sm">
                <span className="text-muted">Ensuite : </span>
                <span className="font-semibold">
                  {nextTrack.title} · {nextTrack.artist}
                </span>
                {queueReason && <span className="block text-xs text-muted">{queueReason}</span>}
              </p>
            )}
          </motion.section>

        </>
      )}

      <motion.div {...enter(3)} layout="position" className="mx-4 mt-5 grid grid-cols-2 gap-2">
        <motion.button
          {...PRESS}
          onClick={() => conn?.send("console.command", { cmd: mode === "blindtest" ? "blindtest.stop" : "blindtest.start", args: {} })}
          disabled={!started}
          className="h-12 rounded-chip bg-surface text-sm font-bold disabled:opacity-40"
        >
          {mode === "blindtest" ? "Arrêter le blind test" : "Lancer un blind test"}
        </motion.button>
        <motion.button
          {...PRESS}
          onClick={end}
          disabled={ending || !conn}
          className="h-12 rounded-chip bg-white text-sm font-bold text-black disabled:opacity-60"
        >
          {ending ? <Spinner label="Clôture" /> : "Terminer la soirée"}
        </motion.button>
      </motion.div>
      <motion.p layout="position" transition={{ layout: LAYOUT }} className="mx-4 mt-2 text-center text-xs text-muted">
        À la fin, chacun reçoit la playlist, le récap et le wrap-up de la soirée.
      </motion.p>
    </AppShell>
  );
}
