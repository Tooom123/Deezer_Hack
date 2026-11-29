"use client";

import { AnimatePresence, motion } from "framer-motion";
import { QRCodeSVG } from "qrcode.react";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import { ConnectionGate, LiveBadge } from "@/components/ui/ConnectionState";
import { PartyCurve } from "@/components/ui/PartyCurve";
import { Signature } from "@/components/ui/primitives";
import { AnimatedNumber, EASE_IN, EASE_OUT, POP_ITEM } from "@/components/ui/motion";
import { useJoinUrl } from "@/lib/joinUrl";
import { useConnection } from "@/lib/useConnection";
import { usePartyStore } from "@/store/party";
import { stagePlayer, useStagePlayer, type DeezerLoginState } from "@/lib/audio/useStagePlayer";
import { useStageVoice } from "@/lib/voice/tts";
import { useWakeWord } from "@/lib/voice/wakeWord";
import { NowPlaying } from "./NowPlaying";
import { BlindtestOverlay } from "./BlindtestOverlay";
import { BonusOverlays } from "./BonusOverlays";
import { PhotoMoments } from "./PhotoMoments";
import { CharacterSprite } from "@/components/characters/CharacterSprite";
import { CHARACTERS } from "@/components/characters/registry";
import { Stage2D } from "./Stage2D";
import { RoomMic } from "./RoomMic";
import { StageBackdrop } from "./StageBackdrop";
import { useReducedMotion } from "@/lib/useReducedMotion";

// Le canevas 3D est chargé à la demande (pas de rendu serveur, bundle séparé).
const Stage3D = dynamic(() => import("./Stage3D"), { ssr: false, loading: () => null });

export function StageScreen({ code }: { code: string }) {
  useConnection(code, "stage");
  const audio = useStagePlayer();
  useStageVoice(audio.unlocked);
  return (
    <ConnectionGate code={code}>
      <Stage code={code} />
      <SoundGate unlocked={audio.unlocked} unlock={audio.unlock} error={audio.error} />
      <DeezerConnect deezer={audio.deezer} />
    </ConnectionGate>
  );
}

/** PLAYER=sdk : connexion du compte Deezer Premium de la Scène (titres complets). */
function DeezerConnect({ deezer }: { deezer: DeezerLoginState }) {
  if (!deezer.wanted || deezer.connected) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[3vh] z-40 flex justify-center px-4">
      {deezer.canLogin ? (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            deezer.login();
          }}
          className="pointer-events-auto rounded-full bg-purple px-6 py-2.5 font-display text-sm font-extrabold text-white md:text-[2vh]"
        >
          Connecter Deezer (titres complets)
        </button>
      ) : (
        <p
          role="status"
          className="rounded-full bg-white/10 px-6 py-2 text-sm text-white md:text-[1.8vh]"
        >
          Extraits 30 s : ouvrez la Scène sur http://localhost:3000 pour connecter Deezer
        </p>
      )}
    </div>
  );
}

/** Les navigateurs exigent un geste avant de jouer du son : un clic n'importe où suffit. */
function SoundGate({
  unlocked,
  unlock,
  error,
}: {
  unlocked: boolean;
  unlock: () => Promise<void>;
  error: string | null;
}) {
  // Son allumé d'office : la soirée s'ouvre par un clic (« Ouvrir la soirée sur la TV »),
  // le navigateur garde ce geste pour la page (navigation sans rechargement) : on lance le
  // son dès que le lecteur est prêt, sans demander un second clic.
  useEffect(() => {
    if (unlocked) return;
    const nav = navigator as Navigator & { userActivation?: { hasBeenActive: boolean } };
    if (!nav.userActivation?.hasBeenActive) return;
    let tries = 0;
    const id = window.setInterval(() => {
      tries += 1;
      if (stagePlayer() || tries > 40) {
        window.clearInterval(id);
        if (stagePlayer()) void unlock();
      }
    }, 250);
    return () => window.clearInterval(id);
  }, [unlocked, unlock]);

  useEffect(() => {
    if (unlocked) return;
    const go = () => void unlock();
    window.addEventListener("pointerdown", go, { once: true });
    window.addEventListener("keydown", go, { once: true });
    return () => {
      window.removeEventListener("pointerdown", go);
      window.removeEventListener("keydown", go);
    };
  }, [unlocked, unlock]);
  if (unlocked && !error) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-[3vh] z-40 flex justify-center px-4">
      {!unlocked ? (
        <button
          type="button"
          onClick={() => void unlock()}
          className="pointer-events-auto flex min-h-[48px] items-center gap-3 rounded-full bg-white px-6 py-2.5 font-display text-sm font-extrabold text-black shadow-[0_0_0_8px_rgba(162,56,255,0.35)] md:h-[6.5vh] md:px-[2.2vw] md:text-[2.3vh]"
        >
          <span
            aria-hidden
            className="beat-oval inline-block h-5 w-2.5 bg-purple md:h-[3vh] md:w-[1.5vh]"
          />
          Toucher pour lancer le son
        </button>
      ) : (
        <p
          role="status"
          className="rounded-full bg-orange px-6 py-2 text-sm font-bold text-black md:text-[2vh]"
        >
          Extrait indisponible ({error}) — la soirée continue en silence
        </p>
      )}
    </div>
  );
}

function Stage({ code }: { code: string }) {
  const guests = usePartyStore((s) => s.guests);
  const tick = usePartyStore((s) => s.tick);
  const party = usePartyStore((s) => s.party);
  const blindtest = usePartyStore((s) => s.blindtest);
  const reduced = useReducedMotion();
  const inBlindtest = blindtest !== null && blindtest.phase !== "idle";
  const { url, reachable } = useJoinUrl(code, party?.publicUrl);
  const [render, setRender] = useState<"3d" | "2d" | null>(null);
  const [fallbackReason, setFallbackReason] = useState<string | null>(null);
  const [wakeOn, setWakeOn] = useState(false);
  const wakeEnabled = wakeOn && (party?.flags?.wake_word ?? true);
  const wake = useWakeWord(wakeEnabled);

  useEffect(() => {
    const forced = new URLSearchParams(window.location.search).get("rendu");
    if (forced === "2d") setRender("2d");
    else {
      import("./Stage3D").then((m) => {
        if (m.webglAvailable()) setRender("3d");
        else {
          setFallbackReason("WebGL indisponible");
          setRender("2d");
        }
      });
    }
  }, []);

  const list = useMemo(
    () => Object.values(guests).filter((g) => g.kind !== "radio" && g.connected),
    [guests],
  );
  const online = useMemo(
    () => Object.values(guests).filter((g) => g.kind === "radio" && g.connected),
    [guests],
  );
  const u = Math.round(tick?.u ?? 0);
  const together = u >= 70;

  if (list.length === 0) return <EmptyStage code={code} url={url} reachable={reachable} />;

  return (
    <main className="theme-night relative h-dvh overflow-hidden bg-black">
      <StageBackdrop reduced={reduced} />
      <LiveBadge />
      {render === "3d" && (
        <div className="absolute inset-0">
          <Stage3D
            guests={list}
            online={online}
            reduced={reduced}
            onFallback={(r) => {
              // ?rendu=3d force la 3D (captures, machines lentes assumées)
              if (new URLSearchParams(window.location.search).get("rendu") === "3d") return;
              setFallbackReason(r);
              setRender("2d");
            }}
          />
        </div>
      )}
      {/* dégradés de lisibilité des surimpressions */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[34vh] bg-gradient-to-b from-black/80 to-transparent"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[26vh] bg-gradient-to-t from-black/90 to-transparent"
      />
      <div className="relative grid h-full w-full grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)_auto] gap-[1vh] p-[3vh_3vw]">
        <header className="flex items-start justify-between">
          <div>
            <p className="font-display text-[2.2vh] font-bold uppercase tracking-[0.14em] text-muted">
              Ambiance{" "}
              <AnimatePresence>
                {together && (
                  <motion.span
                    key="together"
                    variants={POP_ITEM}
                    initial="hidden"
                    animate="show"
                    exit="exit"
                    className="ml-[0.6vw] inline-block rounded-full bg-acid px-[0.8vw] py-[0.2vh] text-black"
                  >
                    tout le monde danse
                  </motion.span>
                )}
              </AnimatePresence>
            </p>
            <p
              className={`tabular font-display font-extrabold leading-[0.82] transition-colors duration-scene ${together ? "text-acid" : "text-white"}`}
              style={{ fontSize: "clamp(5rem, 22vh, 18rem)" }}
              aria-live="off"
            >
              <AnimatedNumber value={u} />
            </p>
            <AnimatePresence mode="wait">
              {tick?.flair && !inBlindtest && (
                <motion.p
                  key={tick.flair}
                  role="status"
                  initial={reduced ? false : { opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0, transition: { duration: 0.3, ease: EASE_OUT } }}
                  exit={{ opacity: 0, y: -6, transition: { duration: 0.15, ease: EASE_IN } }}
                  className="mt-[1.4vh] inline-flex max-w-[48vw] items-center gap-2 rounded-full border border-purple/40 bg-black/70 px-4 py-1.5 text-xs font-semibold text-white/95 backdrop-blur-sm md:text-[1.9vh]"
                >
                  <span
                    aria-hidden
                    className="inline-block h-2 w-2 shrink-0 rounded-full bg-purple"
                  />
                  <span className="truncate">{tick.flair}</span>
                </motion.p>
              )}
            </AnimatePresence>
          </div>
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={inBlindtest ? "code" : "join"}
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0, transition: { duration: 0.3, ease: EASE_OUT } }}
              exit={{ opacity: 0, y: -8, transition: { duration: 0.15, ease: EASE_IN } }}
            >
              {inBlindtest ? (
                <div className="rounded-full border border-teal/40 bg-black/70 px-4 py-1.5 text-right backdrop-blur-sm">
                  <span className="font-mono text-xs font-bold tracking-[0.2em] text-teal md:text-[1.8vh]">
                    CODE {code}
                  </span>
                </div>
              ) : (
                <JoinCard url={url} code={code} reachable={reachable} big={false} />
              )}
            </motion.div>
          </AnimatePresence>
        </header>

        <section className="relative min-h-0" aria-label="Les invités">
          {render === "2d" && <Stage2D guests={list} />}
          <DjSubtitles reduced={reduced} />
        </section>

        <footer className="flex items-end justify-between gap-[3vw]">
          <NowPlaying />
          <div className="shrink-0 space-y-1 text-right">
            {wake.supported && (party?.flags?.wake_word ?? true) && (
              <button
                type="button"
                onClick={() => setWakeOn((v) => !v)}
                className={`mb-1 inline-flex items-center gap-2 rounded-full px-3 py-1 text-[1.6vh] font-bold transition-colors ${
                  wake.listening ? "bg-teal text-black" : "bg-surface/80 text-teal hover:bg-surface"
                }`}
              >
                <span aria-hidden className="inline-block h-2 w-2 rounded-full bg-current" />
                {wake.listening ? "« Hé Deezy » actif" : "Activer « Hé Deezy »"}
              </button>
            )}
            <div>
              <RoomMic />
            </div>
            <PartyCurve compact />
            {fallbackReason && (
              <p className="text-[1.5vh] text-muted">Rendu 2D ({fallbackReason})</p>
            )}
            <Signature className="text-[1.8vh]" />
          </div>
        </footer>
      </div>
      <BlindtestOverlay />
      <BonusOverlays />
      <PhotoMoments />
    </main>
  );
}

function EmptyStage({ code, url, reachable }: { code: string; url: string; reachable: boolean }) {
  const reduced = useReducedMotion();
  return (
    <main className="theme-night relative grid h-dvh grid-rows-[1fr_auto] overflow-hidden bg-black p-[4vh_4vw]">
      <StageBackdrop reduced={reduced} />
      <LiveBadge />
      <div className="relative flex flex-col items-center justify-center text-center">
        <p className="rise-in font-display text-[2.4vh] font-bold uppercase tracking-[0.22em] text-accent-text">
          Vous faites la fête, Deezy fait le reste
        </p>
        <h1 className="rise-in mt-[1.5vh] text-[8vh] font-extrabold leading-[0.95]">
          Scannez et entrez dans la soirée
        </h1>
        <div className="mt-[5vh] flex items-end justify-center gap-[3vw]">
          {CHARACTERS.slice(0, 1).map((c) => (
            <CharacterSprite key={c.id} def={c} className="h-[34vh] -rotate-3" />
          ))}
          <div className="flex items-center gap-[3vw] rounded-[4vh] bg-black/55 p-[3vh] backdrop-blur-md beat-glow">
            <div
              className="rounded-[2.4vh] bg-white p-[1.8vh]"
              style={{ width: "34vh", height: "34vh" }}
            >
              <QRCodeSVG
                value={url}
                size={720}
                style={{ width: "100%", height: "100%" }}
                title={`Rejoindre ${url}`}
              />
            </div>
            <div className="text-left">
              <p className="text-[2.2vh] font-semibold uppercase tracking-[0.16em] text-muted">
                ou tapez le code
              </p>
              <p className="tabular beat-bump font-display text-[19vh] font-extrabold leading-none tracking-[0.04em] text-white">
                {code}
              </p>
              <p className="max-w-[28vw] truncate text-[2vh] text-muted">
                {url.replace(/^https?:\/\//, "")}
              </p>
              {!reachable && (
                <p className="max-w-[28vw] text-[1.9vh] font-semibold text-orange">
                  Adresse locale, injoignable par un téléphone : lancez « make tunnel »
                </p>
              )}
            </div>
          </div>
          {CHARACTERS.slice(1, 2).map((c) => (
            <CharacterSprite key={c.id} def={c} className="h-[34vh] rotate-3" />
          ))}
        </div>
        <p className="mt-[4vh] text-[2.6vh] text-white/80">
          Chacun choisit son perso en 20 secondes. La musique démarre dès le premier arrivé.
        </p>
      </div>
      <footer className="relative flex justify-end">
        <Signature className="text-[1.8vh]" />
      </footer>
    </main>
  );
}

function JoinCard({
  url,
  code,
  reachable,
  big,
}: {
  url: string;
  code: string;
  reachable: boolean;
  big: boolean;
}) {
  const size = big ? "min(26vh, 22vw)" : "min(15vh, 12vw)";
  return (
    <div className="flex items-center gap-[1.6vw] rounded-beat bg-raised p-[1.6vh]">
      <div className="rounded-[18px] bg-white p-[1vh]" style={{ width: size, height: size }}>
        <QRCodeSVG
          value={url}
          size={512}
          style={{ width: "100%", height: "100%" }}
          title={`Rejoindre ${url}`}
        />
      </div>
      <div className="pr-[1vw]">
        <p className="text-[1.8vh] font-semibold uppercase tracking-[0.12em] text-muted">Code</p>
        <p className="tabular font-display text-[6vh] font-extrabold leading-none tracking-[0.06em]">
          {code}
        </p>
        <p className="mt-[0.6vh] max-w-[22vw] truncate text-[1.7vh] text-muted">
          {url.replace(/^https?:\/\//, "")}
        </p>
        {!reachable && (
          <p className="mt-[0.6vh] max-w-[22vw] text-[1.6vh] font-semibold text-orange">
            Adresse locale : lancez « make tunnel » (Windows : scripts/tunnel.ps1) pour les
            téléphones
          </p>
        )}
      </div>
    </div>
  );
}

/** Sous-titres du DJ en teal (#96F9F3), lisibles à 4 m. */
function DjSubtitles({ reduced }: { reduced: boolean }) {
  const current = usePartyStore((s) => s.caption);
  const conn = usePartyStore((s) => s.conn);
  const [caption, setCaption] = useState(current);
  useEffect(() => {
    const left = current && conn ? current.untilTs - conn.clock.now() : 0;
    if (!current || left <= 0) {
      setCaption(null);
      return;
    }
    setCaption(current);
    const id = window.setTimeout(() => setCaption(null), left);
    return () => window.clearTimeout(id);
  }, [current, conn]);
  return (
    <div
      aria-live="polite"
      className="pointer-events-none absolute inset-x-0 bottom-[2vh] z-30 flex justify-center px-[4vw]"
    >
      <AnimatePresence mode="wait">
        {caption && (
          <motion.p
            key={caption.id}
            initial={reduced ? false : { opacity: 0, y: 14, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1, transition: { duration: 0.3, ease: EASE_OUT } }}
            exit={reduced ? undefined : { opacity: 0, y: -6, transition: { duration: 0.15, ease: EASE_IN } }}
            className="max-w-[78vw] rounded-full border border-teal/40 bg-black/85 px-[2.4vw] py-[1.2vh] text-center font-display text-[3.4vh] font-extrabold leading-tight text-teal"
          >
            {caption.text}
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}
