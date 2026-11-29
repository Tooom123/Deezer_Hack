"use client";

import { AnimatePresence, motion } from "framer-motion";
import { QRCodeSVG } from "qrcode.react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ConnectionGate, LiveBadge } from "@/components/ui/ConnectionState";
import { Signature } from "@/components/ui/primitives";
import { AnimatedNumber, EASE_IN, EASE_OUT, POP_ITEM } from "@/components/ui/motion";
import { tween } from "@/design/tokens";
import { api } from "@/lib/api";
import { useJoinUrl } from "@/lib/joinUrl";
import { useConnection } from "@/lib/useConnection";
import { usePartyStore } from "@/store/party";
import { stagePlayer, useStagePlayer, type DeezerLoginState } from "@/lib/audio/useStagePlayer";
import { useStageVoice } from "@/lib/voice/tts";
import { NowPlaying } from "./NowPlaying";
import { BlindtestOverlay } from "./BlindtestOverlay";
import { BonusOverlays } from "./BonusOverlays";
import { PhotoMoments } from "./PhotoMoments";
import { CharacterSprite } from "@/components/characters/CharacterSprite";
import { CHARACTERS } from "@/components/characters/registry";
import { Stage2D } from "./Stage2D";
import { AmbianceWave } from "./AmbianceWave";
import { LiveMix } from "./LiveMix";
import { StageBackdrop } from "./StageBackdrop";
import { useReducedMotion } from "@/lib/useReducedMotion";

// Le canevas 3D est chargé à la demande (pas de rendu serveur, bundle séparé).
const Stage3D = dynamic(() => import("./Stage3D"), { ssr: false, loading: () => null });
const ClubScene3D = dynamic(() => import("@/components/club/ClubScene3D"), {
  ssr: false,
  loading: () => null,
});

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
      {deezer.canLogin && (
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
      <StageBackdrop reduced={reduced} ball={render !== "3d"} />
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
        </section>

        <footer className="flex items-end justify-between gap-[3vw]">
          <NowPlaying />
          <div className="relative z-20 shrink-0 space-y-1 text-right">
            <LiveMix />
            {fallbackReason && (
              <p className="text-[1.5vh] text-muted">Rendu 2D ({fallbackReason})</p>
            )}
            <Signature className="text-[1.8vh]" />
            <div>
              <EndPartyButton code={code} />
            </div>
          </div>
        </footer>
      </div>
      <AmbianceWave reduced={reduced} />
      <DjSubtitles reduced={reduced} />
      <BlindtestOverlay />
      <BonusOverlays />
      <PhotoMoments />
    </main>
  );
}

/** Fin de soirée depuis la TV : deux appuis (pas de fin par erreur), puis l'écran de fin de l'hôte. */
function EndPartyButton({ code }: { code: string }) {
  const router = useRouter();
  const conn = usePartyStore((s) => s.conn);
  const replayId = usePartyStore((s) => s.lastReplayId);
  const [step, setStep] = useState<"idle" | "confirm" | "ending">("idle");

  useEffect(() => {
    if (step !== "confirm") return;
    const back = setTimeout(() => setStep("idle"), 4000);
    return () => clearTimeout(back);
  }, [step]);

  useEffect(() => {
    if (step === "ending" && replayId)
      router.push(`/app/party/${code}?night=${encodeURIComponent(replayId)}`);
  }, [step, replayId, code, router]);

  function press() {
    if (step === "idle") setStep("confirm");
    else if (step === "confirm" && conn) {
      setStep("ending");
      conn.send("console.command", { cmd: "replay.build", args: {} });
    }
  }

  return (
    <button
      type="button"
      onClick={press}
      disabled={step === "ending"}
      className={`inline-flex items-center rounded-full px-3 py-1 text-[1.6vh] font-bold transition-colors ${
        step === "idle" ? "bg-surface/80 text-white hover:bg-surface" : "bg-white text-black"
      }`}
    >
      {step === "idle"
        ? "Terminer la soirée"
        : step === "confirm"
          ? "Appuie encore pour terminer"
          : "Clôture…"}
    </button>
  );
}

/**
 * Accueil de la Scène, avant le premier invité : l'écran coupé en deux. À gauche « Deezy »,
 * le nom de la soirée (modifiable ici, affiché sur tous les téléphones) et le QR ; à droite,
 * Nuit qui danse sur sa piste.
 */
function EmptyStage({ code, url, reachable }: { code: string; url: string; reachable: boolean }) {
  const reduced = useReducedMotion();
  const nuit = CHARACTERS.find((c) => c.id === "nuit") ?? CHARACTERS[0]!;
  const [gl, setGl] = useState(false);
  // la soirée doit avoir un nom avant d'ouvrir ses portes : le QR reste verrouillé jusque-là
  const named = Boolean(usePartyStore((s) => s.party?.title));
  useEffect(() => {
    void import("./Stage3D").then((m) => setGl(m.webglAvailable()));
  }, []);
  return (
    <main className="theme-night relative grid h-dvh grid-cols-2 overflow-hidden bg-black">
      <StageBackdrop reduced={reduced} ball={false} />
      <section className="relative z-10 flex flex-col gap-[4.5vh] pb-[6vh] pl-[7vw] pr-[3vw] pt-[7vh]">
        <p className="beat-text-glow rise-in font-display text-[15vh] font-extrabold leading-[0.8]">
          Deezy
        </p>
        <PartyTitle code={code} autoFocus={!named} />
        <div className="flex items-center gap-[2.4vw]">
          <div
            className={`relative shrink-0 overflow-hidden rounded-[3vh] p-[1.8vh] transition-[background-color,box-shadow] duration-scene ${named ? "beat-glow bg-white" : "bg-white/10 ring-2 ring-inset ring-white/20"}`}
            style={{ width: "min(36vh, 30vw)", height: "min(36vh, 30vw)" }}
          >
            {named ? (
              <QRCodeSVG
                value={url}
                size={720}
                style={{ width: "100%", height: "100%" }}
                title={`Rejoindre ${url}`}
              />
            ) : (
              <div className="grid h-full w-full place-items-center text-white/70">
                <svg
                  viewBox="0 0 24 24"
                  aria-hidden
                  className="h-[9vh] w-[9vh]"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <rect x="4" y="10.5" width="16" height="10" rx="2.5" />
                  <path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" />
                </svg>
              </div>
            )}
          </div>
          <div className="min-w-0">
            <p className="font-display text-[5.4vh] font-extrabold leading-[0.95]">
              {named ? (
                <>
                  Scannez
                  <br />
                  pour entrer
                </>
              ) : (
                <>
                  Nommez
                  <br />
                  la soirée
                </>
              )}
            </p>
            <p className="mt-[1.4vh] text-[2.2vh] font-medium text-white/60">
              {named ? "Un prénom, et vous dansez." : "Le QR s'affiche dès qu'elle a un nom."}
            </p>
            {!reachable && (
              <p className="mt-[1.4vh] max-w-[22vw] text-[1.7vh] font-semibold text-orange">
                Adresse locale : lancez « make tunnel » pour les téléphones
              </p>
            )}
          </div>
        </div>
      </section>
      <section
        aria-hidden
        className="relative flex items-end justify-center [mask-image:linear-gradient(90deg,transparent,#000_30%),linear-gradient(transparent,#000_25%)] [mask-composite:intersect]"
      >
        {gl ? (
          <ClubScene3D ids={["nuit"]} framing="solo" ball={false} reduced={reduced} />
        ) : (
          <CharacterSprite def={nuit} className="relative mb-[6vh] h-[82vh]" groove={0.5} />
        )}
      </section>
    </main>
  );
}

/** Le nom de la soirée, saisi sur la TV : il s'affiche en tête de chaque téléphone. */
function PartyTitle({ code, autoFocus = false }: { code: string; autoFocus?: boolean }) {
  const saved = usePartyStore((s) => s.party?.title ?? "");
  const [value, setValue] = useState(saved);
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    if (!editing) setValue(saved);
  }, [saved, editing]);
  const save = () => {
    setEditing(false);
    if (value.trim() !== saved) void api.setPartyTitle(code, value).catch(() => undefined);
  };
  return (
    <form
      className="w-full max-w-[38vw]"
      onSubmit={(e) => {
        e.preventDefault();
        (document.activeElement as HTMLElement | null)?.blur();
      }}
    >
      <label
        htmlFor="party-title"
        className="mb-[1vh] block font-display text-[1.9vh] font-bold uppercase tracking-[0.16em] text-white/70"
      >
        Nom de la soirée
      </label>
      <div className="flex items-center gap-[1vw] rounded-[2vh] border-2 border-white/30 bg-white/[0.12] px-[1.4vw] py-[1.2vh] backdrop-blur-md transition-colors focus-within:border-purple focus-within:bg-black/50 hover:border-white/50">
        <input
          id="party-title"
          autoFocus={autoFocus}
          value={value}
          maxLength={40}
          onFocus={() => setEditing(true)}
          onBlur={save}
          onChange={(e) => setValue(e.target.value)}
          onPointerDown={(e) => e.stopPropagation()}
          placeholder="Ex. : Anniv de Léa"
          className="min-w-0 flex-1 bg-transparent font-display text-[4.4vh] font-extrabold leading-tight text-white placeholder:text-white/40 focus-visible:outline-none"
        />
        {editing && value.trim() ? (
          <button
            type="submit"
            onPointerDown={(e) => e.stopPropagation()}
            className="shrink-0 rounded-full bg-purple px-[1.4vw] py-[0.8vh] font-display text-[2.2vh] font-extrabold text-white"
          >
            Valider
          </button>
        ) : (
          <svg
            viewBox="0 0 24 24"
            aria-hidden
            className="h-[3.4vh] w-[3.4vh] shrink-0 text-white/70"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
          </svg>
        )}
      </div>
    </form>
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

/** Paroles du DJ, façon karaoké : la police d'affichage, en blanc, mot par mot, lisibles à 4 m. */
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
      className="pointer-events-none absolute inset-x-0 bottom-[12vh] z-30 flex justify-center"
    >
      <AnimatePresence mode="wait">
        {caption && (
          <motion.div
            key={caption.id}
            initial={reduced ? false : { opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? undefined : { opacity: 0, y: -10, filter: "blur(6px)" }}
            transition={tween.enter}
            className="flex max-w-[46vw] flex-col items-center text-center"
          >
            <span className="mb-[1.2vh] inline-flex items-center gap-[0.6vw] rounded-full bg-teal px-[1vw] py-[0.4vh] font-display text-[1.9vh] font-extrabold uppercase tracking-[0.16em] text-black">
              <span aria-hidden className="beat-oval inline-block h-[1.8vh] w-[0.9vh] bg-black" />
              Deezy
            </span>
            <p
              className="font-display text-[4.8vh] font-extrabold leading-[1.02] tracking-[-0.01em] text-white"
              style={{ textShadow: "0 0.4vh 3vh rgba(0,0,0,0.85), 0 0 5vh rgba(150,249,243,0.35)" }}
            >
              {caption.text.split(/\s+/).map((w, i) => (
                <motion.span
                  key={i}
                  className="inline-block"
                  initial={reduced ? false : { opacity: 0, y: "0.35em" }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: reduced ? 0 : i * 0.07, duration: 0.28, ease: "easeOut" }}
                >
                  {w}&nbsp;
                </motion.span>
              ))}
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
