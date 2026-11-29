"use client";

import { motion } from "framer-motion";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { VoiceBeam, type VoiceBeamMotion } from "voice-glow";
import { GeneratingOrb } from "@/components/ui/GeneratingOrb";
import { AnimatedNumber, EASE_OUT } from "@/components/ui/motion";
import { Button, Spinner } from "@/components/ui/primitives";
import { accent, brand, purple } from "@/design/tokens";
import { choreograph } from "@/lib/choreo";
import { countdown } from "@/lib/timeAgo";
import { beatNow } from "@/lib/usePhase";
import {
  PTT_SAMPLE_RATE,
  pttAudioSupported,
  startPttAudio,
  type PttRecorderHandle,
} from "@/lib/sensors/pttAudio";
import { dictationAvailable, startDictation, type DictationHandle } from "@/lib/voice/dictation";
import type { TrackInfo } from "@/protocol/messages";
import { guestSensors, useSensors } from "@/store/sensors";
import { usePartyStore } from "@/store/party";
import { RemoteFrame, glass } from "./ui";
import { BlindtestRemote } from "./BlindtestRemote";
import { PhotoMoment } from "./PhotoMoment";
import { PhonePanes, PhoneTabBar, useSwipeTabs, type PhoneTab } from "./PhoneTabs";

const DeezySolo3D = dynamic(() => import("@/components/deezy3d/DeezySolo3D"), {
  ssr: false,
  loading: () => null,
});

/** La Télécommande pendant la soirée : son Deezy en direct, ses capteurs. */
export function RemoteLive({
  code,
  onSensors,
}: {
  code: string;
  /** gardé pour l'appelant ; on ne modifie plus son perso pendant la soirée */
  onEdit?: () => void;
  onSensors: () => void;
}) {
  const guestId = usePartyStore((s) => s.guestId);
  const guest = usePartyStore((s) => (guestId ? s.guests[guestId] : undefined));
  const mine = usePartyStore((s) => (guestId ? s.tick?.perGuest?.[guestId] : undefined));
  const u = usePartyStore((s) => s.tick?.u ?? 0);
  const track = usePartyStore((s) => s.track);
  const trackStartTs = usePartyStore((s) => s.trackStartTs);
  const conn = usePartyStore((s) => s.conn);
  const lang = usePartyStore((s) => s.party?.lang ?? "fr");
  const sensors = useSensors();
  const [tab, setTab] = useState<PhoneTab>("live");
  const swipe = useSwipeTabs(tab, setTab);
  const [pttActive, setPttActive] = useState(false);
  const [pttText, setPttText] = useState("");
  const [cmdInput, setCmdInput] = useState("");
  const [cmdFeedback, setCmdFeedback] = useState<string | null>(null);
  const [transcribing, setTranscribing] = useState(false);
  const [hasMic, setHasMic] = useState(false);
  const [preferBrowserStt, setPreferBrowserStt] = useState(false);
  const dictRef = useRef<DictationHandle | null>(null);
  const recRef = useRef<PttRecorderHandle | null>(null);
  const pressingRef = useRef(false);
  const levelRef = useRef(0);

  useEffect(() => {
    setHasMic(pttAudioSupported() || dictationAvailable());
    void guestSensors.enableWakeLock();
  }, []);

  useEffect(() => {
    if (!conn) return;
    return conn.on("voice.transcript", (msg) => {
      if (msg.purpose !== "command") return;
      setTranscribing(false);
      if (msg.engine === "none") {
        // STT Gradium inactif côté serveur : bascule sur la dictée navigateur
        if (dictationAvailable()) setPreferBrowserStt(true);
        setCmdFeedback("La reconnaissance vocale ne répond pas — écris ta commande.");
        window.setTimeout(() => setCmdFeedback(null), 3000);
        return;
      }
      if (msg.ok && msg.text) {
        setPttText(msg.text);
        setCmdFeedback(`Entendu : « ${msg.text} »`);
        window.setTimeout(() => setCmdFeedback(null), 2600);
      } else if (msg.error) {
        setCmdFeedback(msg.error);
        window.setTimeout(() => setCmdFeedback(null), 2600);
      }
    });
  }, [conn]);

  useEffect(() => {
    if (!transcribing) return;
    const id = window.setTimeout(() => setTranscribing(false), 8000);
    return () => window.clearTimeout(id);
  }, [transcribing]);

  const sendIntent = useCallback(
    (text: string, source: "ptt" | "text") => {
      const clean = text.trim();
      if (!clean || !conn) return;
      conn.send("intent.text", { text: clean, source });
      setCmdFeedback(`Envoyé : « ${clean} »`);
      window.setTimeout(() => setCmdFeedback(null), 2600);
    },
    [conn],
  );

  const startPtt = async () => {
    if (pressingRef.current || !conn) return;
    pressingRef.current = true;
    void guestSensors.enableWakeLock();
    navigator.vibrate?.([18, 24, 18]);
    setPttText("");
    setCmdFeedback(null);
    setTranscribing(false);
    levelRef.current = 0;

    if (!preferBrowserStt && pttAudioSupported()) {
      setPttActive(true);
      const startedAt = conn.clock.now();
      let uttId = "";
      const handle = await startPttAudio({
        onChunk: (pcm, seq, final) => {
          conn.send("voice.audio", {
            utterance: uttId,
            purpose: "command",
            seq,
            sampleRate: PTT_SAMPLE_RATE,
            pcm,
            final,
            ts: startedAt,
          });
        },
        onLevel: (rms) => {
          levelRef.current = rms;
        },
        onError: (reason) => {
          setPttActive(false);
          pressingRef.current = false;
          setCmdFeedback(
            reason === "denied"
              ? "Micro refusé — autorise le micro ou tape ta commande."
              : "Micro indisponible sur ce navigateur.",
          );
        },
      });
      if (!handle) return;
      uttId = handle.utterance;
      if (!pressingRef.current) {
        handle.stop();
        setPttActive(false);
        return;
      }
      recRef.current = handle;
      return;
    }

    const handle = startDictation({
      lang,
      onPartial: (t) => setPttText(t),
      onFinal: (t) => {
        setPttText(t);
        sendIntent(t, "ptt");
        setPttActive(false);
        pressingRef.current = false;
      },
      onError: () => {
        setPttActive(false);
        pressingRef.current = false;
      },
      onEnd: () => {
        setPttActive(false);
        pressingRef.current = false;
      },
    });
    if (handle) {
      dictRef.current = handle;
      setPttActive(true);
    } else {
      pressingRef.current = false;
    }
  };

  const stopPtt = () => {
    if (!pressingRef.current) return;
    pressingRef.current = false;
    navigator.vibrate?.(12);
    if (recRef.current) {
      recRef.current.stop();
      recRef.current = null;
      setPttActive(false);
      setTranscribing(true);
      return;
    }
    if (dictRef.current) {
      dictRef.current.stop();
      dictRef.current = null;
      setPttActive(false);
    }
  };

  const pose = useCallback(() => {
    const st = beatNow();
    const s = usePartyStore.getState();
    const gid = s.guestId ?? "";
    const pg = s.tick?.perGuest?.[gid];
    return choreograph({
      beats: st.beats,
      bar: st.bar,
      u: s.tick?.u ?? 0,
      sync: pg?.sync,
      energy: Math.max(useSensors.getState().energy, pg?.energy ?? 0.35),
      dropped: !!pg?.dropped,
      moves: s.guests[gid]?.deezy?.moves,
      salt: 0,
    }).pose;
  }, []);

  const clock = useCallback(() => conn?.clock.now() ?? Date.now(), [conn]);
  const voiceLevel = useCallback(() => Math.min(1, Math.sqrt(levelRef.current * 4)), []);
  const beamMotion = useMemo(() => (transcribing ? sweepMotion() : null), [transcribing]);

  const energyPct = Math.round(100 * Math.max(sensors.energy, mine?.energy ?? 0));
  const pttStatus = pttActive
    ? pttText
      ? `« ${pttText} »`
      : "Je t'écoute… relâche pour envoyer"
    : transcribing
      ? "Transcription…"
      : (cmdFeedback ??
        (hasMic
          ? "Maintiens le bouton violet pour parler au DJ"
          : "Micro indisponible sur ce navigateur"));

  return (
    <RemoteFrame
      code={code}
      corner
      className="select-none [-webkit-touch-callout:none] [&_input]:select-text"
      backdrop={<Backdrop cover={track?.cover ?? null} />}
      footer={
        <>
          <PhotoMoment code={code} bar={false} />
          <PhoneTabBar tab={tab} setTab={setTab} />
        </>
      }
      overlay={
        <>
          <PhonePanes tab={tab} setTab={setTab} />
          <div
            aria-hidden
            className="pointer-events-none fixed inset-0 z-40 flex justify-center min-[30rem]:[mask-image:linear-gradient(90deg,transparent_calc(50%-14rem),#000_calc(50%-9rem),#000_calc(50%+9rem),transparent_calc(50%+14rem))]"
          >
            <VoiceBeam
              type="mobile"
              level={voiceLevel}
              motion={beamMotion}
              active={pttActive || transcribing}
              colors={VOICE_COLORS}
              borderRadius={0}
              className="h-full w-full max-w-md"
            >
              <div className="h-full w-full" />
            </VoiceBeam>
          </div>
        </>
      }
    >
      <div className="relative mx-auto flex min-h-0 w-full flex-1 flex-col items-center" {...swipe}>
        <div
          aria-hidden
          className="beat-halo pointer-events-none absolute inset-x-6 bottom-6 top-2 rounded-full"
          style={{
            background: "radial-gradient(closest-side, var(--color-purple), transparent)",
            opacity: mine?.dropped ? 0.1 : 0.3 + 0.4 * Math.min(1, u / 100),
          }}
        />
        <DeezySolo3D
          dna={guest?.deezy}
          pose={pose}
          dim={mine?.dropped}
          className="relative min-h-0 w-full flex-1"
          title={`Ton perso, ${guest?.name ?? ""}`}
        />
        <h1 className="relative -mt-2 truncate font-display text-4xl font-extrabold leading-none">
          {guest?.name}
        </h1>
      </div>

      <div className="mt-3 grid shrink-0 grid-cols-2 gap-2">
        <Meter
          label="Ton énergie"
          value={sensors.motion === "on" ? `${energyPct}` : "—"}
          num={sensors.motion === "on" ? energyPct : undefined}
          unit={sensors.motion === "on" ? "%" : ""}
          color="bg-acid"
          fill={energyPct / 100}
          onClick={onSensors}
        />
        <Meter
          label="Ambiance"
          value={`${Math.round(u)}`}
          num={Math.round(u)}
          unit=""
          color="bg-purple"
          fill={Math.min(1, u / 100)}
        />
      </div>

      {mine?.dropped && sensors.motion === "on" && (
        <motion.p
          role="status"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.24, ease: EASE_OUT }}
          className="mt-2 rounded-field bg-orange/15 p-3 text-center text-sm font-semibold text-orange ring-1 ring-inset ring-orange/25"
        >
          Ton Deezy s&apos;est assis… bouge un peu pour le relever !
        </motion.p>
      )}

      {(sensors.motion === "off" || sensors.motion === "denied") && (
        <Button
          tone="acid"
          className="mt-2 w-full shrink-0"
          onClick={() => void guestSensors.enableMotion()}
        >
          {sensors.motion === "denied"
            ? "Mouvement refusé — touche pour réessayer"
            : "Touche ici pour que Deezy te voie danser"}
        </Button>
      )}

      {guestId && <BlindtestRemote conn={conn} guestId={guestId} />}

      <div className="mt-2 flex shrink-0 flex-col">
        <p
          role="status"
          className={`mb-1.5 flex min-h-5 items-center justify-center gap-2 text-center text-sm font-medium ${
            pttActive || transcribing || cmdFeedback ? "text-teal" : "text-white/60"
          }`}
        >
          {transcribing && !pttActive && <Spinner label="Transcription" />}
          {pttStatus}
        </p>
        <form
          className="flex w-full items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            sendIntent(cmdInput, "text");
            setCmdInput("");
          }}
        >
          <input
            type="text"
            value={cmdInput}
            onChange={(e) => setCmdInput(e.target.value)}
            placeholder="Écris au DJ : blind test, suivant…"
            aria-label="Commande texte au DJ"
            className={`h-14 min-w-0 flex-1 rounded-full px-5 text-base font-medium text-text transition-shadow duration-quick placeholder:text-white/45 focus:ring-white/40 focus-visible:outline-none ${glass}`}
          />
          {/* le bouton violet : maintenir pour parler ; dès qu'on écrit, il devient « envoyer » */}
          {cmdInput.trim() ? (
            <button
              type="submit"
              aria-label="Envoyer au DJ"
              className="grid h-16 w-16 shrink-0 place-items-center rounded-full bg-purple text-white shadow-[0_12px_32px_-10px_rgb(162_56_255/0.8)] transition-transform duration-quick active:scale-95"
            >
              <svg
                viewBox="0 0 24 24"
                width="24"
                height="24"
                aria-hidden
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M12 19V5M5 12l7-7 7 7" />
              </svg>
            </button>
          ) : (
            <span className="relative grid h-16 w-16 shrink-0 place-items-center">
              {pttActive && (
                <>
                  <span
                    aria-hidden
                    className="pointer-events-none absolute inset-0 rounded-full bg-teal motion-safe:animate-[ring-out_1400ms_var(--ease-out)_infinite]"
                  />
                  <span
                    aria-hidden
                    className="pointer-events-none absolute inset-0 rounded-full bg-teal opacity-0 [animation-delay:700ms] motion-safe:animate-[ring-out_1400ms_var(--ease-out)_infinite]"
                  />
                </>
              )}
              <button
                type="button"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture?.(e.pointerId);
                  void startPtt();
                }}
                onPointerUp={stopPtt}
                onPointerCancel={stopPtt}
                onContextMenu={(e) => e.preventDefault()}
                disabled={!hasMic}
                aria-pressed={pttActive}
                aria-label="Parler au DJ"
                style={{ WebkitTouchCallout: "none", WebkitUserSelect: "none" }}
                className={`relative grid h-16 w-16 touch-none select-none place-items-center rounded-full transition-[box-shadow,filter,transform] duration-quick ease-out ${
                  pttActive
                    ? "scale-95 shadow-[0_0_40px_-6px_rgb(150_249_243/0.75)]"
                    : hasMic
                      ? "shadow-[0_12px_32px_-10px_rgb(162_56_255/0.8)] hover:brightness-110"
                      : "opacity-50 saturate-0"
                }`}
                title={
                  hasMic
                    ? "Maintenir appuyé pour parler au DJ"
                    : "Micro indisponible sur ce navigateur"
                }
              >
                <GeneratingOrb
                  size={64}
                  speed={pttActive ? 2.2 : 0.5}
                  restOpacity={0.85}
                  haloColor={pttActive ? brand.teal : purple[100]}
                  coreColor={brand.purple}
                  haloColorAlt={pttActive ? brand.white : brand.teal}
                  coreColorAlt={pttActive ? brand.teal : purple[800]}
                  playback={hasMic ? "play" : "pause"}
                  className="bg-purple-700"
                >
                  <svg viewBox="0 0 24 24" width="26" height="26" fill="currentColor">
                    <rect x="8" y="2" width="8" height="13" rx="4" />
                    <path
                      d="M5 11a7 7 0 0 0 14 0"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                    />
                    <path
                      d="M12 18v4"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                    />
                  </svg>
                </GeneratingOrb>
              </button>
            </span>
          )}
        </form>
      </div>

      <div className="mt-3 shrink-0">
        <NowPlayingCard track={track} startTs={trackStartTs} clock={clock} />
      </div>
    </RemoteFrame>
  );
}

const VOICE_COLORS = [
  brand.teal,
  brand.purple,
  accent.text,
  purple[200],
  brand.teal,
  purple[700],
  purple[700],
];

function sweepMotion(): () => VoiceBeamMotion {
  const t0 = performance.now();
  return () => {
    const t = performance.now() - t0;
    return {
      gather: Math.min(1, t / 450),
      offset: 0.6 * Math.sin(t / 420),
      stretch: 0.35,
      heldLevel: 0.55,
    };
  };
}

function Backdrop({ cover }: { cover: string | null }) {
  const [layers, setLayers] = useState<string[]>([]);

  useEffect(() => {
    if (cover) setLayers((l) => (l[l.length - 1] === cover ? l : [...l.slice(-1), cover]));
  }, [cover]);

  return (
    <>
      {/* couleurs Deezer qui respirent sur le temps, même sans pochette */}
      <div className="absolute inset-0 overflow-hidden">
        <span className="beat-halo absolute -left-1/4 -top-1/4 h-[70%] w-[90%] rounded-full bg-[radial-gradient(closest-side,rgba(162,56,255,0.85),transparent)] blur-2xl motion-safe:animate-[site-drift-a_18s_ease-in-out_infinite_alternate]" />
        <span className="beat-halo absolute -right-1/4 top-1/4 h-[60%] w-[80%] rounded-full bg-[radial-gradient(closest-side,rgba(255,143,216,0.55),transparent)] blur-2xl motion-safe:animate-[site-drift-b_22s_ease-in-out_infinite_alternate]" />
        <span className="beat-halo absolute -bottom-1/4 left-0 h-[55%] w-[80%] rounded-full bg-[radial-gradient(closest-side,rgba(150,249,243,0.35),transparent)] blur-2xl motion-safe:animate-[site-drift-a_26s_ease-in-out_infinite_alternate-reverse]" />
      </div>
      <div className="absolute inset-0 scale-150 opacity-70 mix-blend-screen will-change-transform motion-safe:animate-[backdrop-drift_40s_ease-in-out_infinite_alternate]">
        {layers.map((src) => (
          <img
            key={src}
            src={src}
            alt=""
            draggable={false}
            onAnimationEnd={() => setLayers((l) => (l[l.length - 1] === src ? [src] : l))}
            className="absolute inset-0 h-full w-full animate-[backdrop-in_1200ms_ease-out_both] object-cover blur-3xl brightness-90 saturate-200"
          />
        ))}
      </div>
      <div className="absolute inset-0 bg-gradient-to-b from-transparent via-bg/30 to-bg/85" />
    </>
  );
}

function NowPlayingCard({
  track,
  startTs,
  clock,
}: {
  track: TrackInfo | null;
  startTs: number | null;
  clock: () => number;
}) {
  const bar = useRef<HTMLSpanElement>(null);
  const elapsed = useRef<HTMLSpanElement>(null);
  const remaining = useRef<HTMLSpanElement>(null);
  const duration = track?.durationMs ?? 0;

  useEffect(() => {
    const paint = (ms: number) => {
      if (bar.current) bar.current.style.transform = `scaleX(${duration > 0 ? ms / duration : 0})`;
      if (elapsed.current) elapsed.current.textContent = countdown(ms);
      if (remaining.current)
        remaining.current.textContent = duration > 0 ? `-${countdown(duration - ms)}` : "";
    };
    if (!startTs || duration <= 0) {
      paint(0);
      return;
    }
    const tick = () => paint(Math.max(0, Math.min(duration, clock() - startTs)));
    tick();
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [startTs, duration, clock]);

  return (
    <div className={`rounded-field p-2.5 ${glass}`}>
      <div className="flex items-center gap-3">
        {track?.cover ? (
          <img
            key={track.id}
            src={track.cover}
            alt=""
            draggable={false}
            className="rise-in h-12 w-12 shrink-0 rounded-card object-cover shadow-[0_8px_20px_-6px_rgb(0_0_0/0.7)]"
          />
        ) : (
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-card bg-white/[0.08] text-white/40">
            <svg
              viewBox="0 0 24 24"
              width="20"
              height="20"
              aria-hidden
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M9 18V5l12-2v13" />
              <circle cx="6" cy="18" r="3" />
              <circle cx="18" cy="16" r="3" />
            </svg>
          </span>
        )}
        <div className="min-w-0 flex-1 leading-tight">
          <h1 className="truncate text-base font-semibold">
            {track ? track.title : "La musique démarre dans un instant…"}
          </h1>
          {track && <p className="mt-0.5 truncate text-sm text-white/60">{track.artist}</p>}
        </div>
        {track && (
          <span aria-hidden className="mr-1 flex h-4 items-end gap-0.5 text-white/90">
            {[0, 1, 2].map((i) => (
              <span
                key={i}
                className="beat-oval h-full w-1 origin-bottom bg-current motion-safe:animate-[beat-pulse_520ms_ease-in-out_infinite_alternate]"
                style={{ animationDelay: `${i * 160}ms` }}
              />
            ))}
          </span>
        )}
      </div>
      <div
        aria-hidden
        className="tabular mt-2.5 flex items-center gap-2 text-[11px] font-medium leading-none text-white/50"
      >
        <span ref={elapsed} className="w-7">
          0:00
        </span>
        <span className="h-1 flex-1 overflow-hidden rounded-full bg-white/15">
          <span
            ref={bar}
            className="block h-full origin-left rounded-full bg-white/90 transition-transform duration-scene ease-linear"
            style={{ transform: "scaleX(0)" }}
          />
        </span>
        <span ref={remaining} className="w-7 text-right" />
      </div>
    </div>
  );
}

function Meter({
  label,
  value,
  num,
  unit,
  color,
  fill,
  onClick,
}: {
  label: string;
  value: string;
  /** valeur numérique : le chiffre glisse vers la nouvelle valeur */
  num?: number;
  unit: string;
  color: string;
  fill: number;
  onClick?: () => void;
}) {
  const body = (
    <>
      <span className="relative h-14 w-7 shrink-0 overflow-hidden rounded-[50%] bg-white/15">
        <span
          className={`absolute inset-x-0 bottom-0 ${color} transition-[height] duration-scene`}
          style={{ height: `${Math.round(Math.max(0, Math.min(1, fill)) * 100)}%` }}
        />
      </span>
      <span className="min-w-0 text-left">
        <span className="block truncate text-sm font-medium text-white/65">{label}</span>
        <span className="tabular mt-0.5 block font-display text-[2.75rem] font-extrabold leading-none">
          {num != null ? <AnimatedNumber value={num} duration={0.4} /> : value}
          <span className="text-xl">{unit}</span>
        </span>
      </span>
    </>
  );
  const cls = `flex items-center gap-3 rounded-field px-3.5 py-3 ${glass}`;
  return onClick ? (
    <button type="button" onClick={onClick} className={cls}>
      {body}
    </button>
  ) : (
    <div className={cls}>{body}</div>
  );
}
