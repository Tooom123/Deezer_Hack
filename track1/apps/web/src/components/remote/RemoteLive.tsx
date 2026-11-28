"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { VoiceBeam, type VoiceBeamMotion } from "voice-glow";
import { Deezy2D } from "@/components/deezy/Deezy2D";
import { GeneratingOrb } from "@/components/ui/GeneratingOrb";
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
import { RemoteFrame, glass, glassChip } from "./ui";
import { BlindtestRemote } from "./BlindtestRemote";
import { PhotoMoment } from "./PhotoMoment";

const DeezySolo3D = dynamic(() => import("@/components/deezy3d/DeezySolo3D"), {
  ssr: false,
  loading: () => null,
});

/** La Télécommande pendant la soirée : son Deezy en direct, ses capteurs. */
export function RemoteLive({
  code,
  onEdit,
  onSensors,
}: {
  code: string;
  onEdit: () => void;
  onSensors: () => void;
}) {
  const guestId = usePartyStore((s) => s.guestId);
  const guest = usePartyStore((s) => (guestId ? s.guests[guestId] : undefined));
  const guests = usePartyStore((s) => s.guests);
  const mine = usePartyStore((s) => (guestId ? s.tick?.perGuest?.[guestId] : undefined));
  const u = usePartyStore((s) => s.tick?.u ?? 0);
  const track = usePartyStore((s) => s.track);
  const trackStartTs = usePartyStore((s) => s.trackStartTs);
  const caption = usePartyStore((s) => s.caption);
  const conn = usePartyStore((s) => s.conn);
  const lang = usePartyStore((s) => s.party?.lang ?? "fr");
  const sensors = useSensors();
  const [pttActive, setPttActive] = useState(false);
  const [pttText, setPttText] = useState("");
  const [cmdInput, setCmdInput] = useState("");
  const [cmdFeedback, setCmdFeedback] = useState<string | null>(null);
  const [transcribing, setTranscribing] = useState(false);
  const [djLine, setDjLine] = useState<string | null>(null);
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

  useEffect(() => {
    const left = caption && conn ? caption.untilTs - conn.clock.now() : 0;
    if (!caption || left <= 0) {
      setDjLine(null);
      return;
    }
    setDjLine(caption.text);
    const id = window.setTimeout(() => setDjLine(null), left);
    return () => window.clearTimeout(id);
  }, [caption, conn]);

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
  const present = Object.values(guests).filter((g) => g.connected !== false && g.kind !== "radio");
  const pttStatus = pttActive
    ? pttText
      ? `« ${pttText} »`
      : "Je t'écoute… relâche pour envoyer"
    : transcribing
      ? "Transcription…"
      : (cmdFeedback ??
        (hasMic ? "Maintiens pour parler au DJ" : "Micro indisponible sur ce navigateur"));

  return (
    <RemoteFrame
      code={code}
      className="select-none [-webkit-touch-callout:none] [&_input]:select-text"
      backdrop={<Backdrop cover={track?.cover ?? null} />}
      overlay={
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
      }
    >
      <div className="flex items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="truncate pb-0.5 text-3xl font-extrabold leading-none">{guest?.name}</h1>
          <p className="mt-2 flex items-center gap-2 text-sm text-white/60">
            <span
              className={`flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-semibold text-white ${glass}`}
            >
              <span
                aria-hidden
                className="h-1.5 w-1.5 rounded-full bg-acid motion-safe:animate-pulse"
              />
              En direct
            </span>
            <span aria-hidden className="flex items-end gap-0.5">
              {present.slice(0, 6).map((g) => (
                <span
                  key={g.id}
                  className="beat-oval h-3.5 w-2"
                  style={{ background: g.deezy?.primary ?? "var(--theme-line)" }}
                />
              ))}
            </span>
            <span className="tabular">
              {present.length} {present.length > 1 ? "invités" : "invité"}
            </span>
          </p>
        </div>
        <p className="shrink-0 text-right">
          <span className="block text-xs font-medium text-white/60">Ambiance</span>
          <span className="tabular block font-display text-5xl font-extrabold leading-none">
            {Math.round(u)}
          </span>
        </p>
      </div>

      <div className="relative mx-auto mt-2 h-[min(26vh,220px)] w-full">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-8 bottom-0 top-4 rounded-full transition-opacity duration-scene ease-in-out-quart"
          style={{
            background: "radial-gradient(closest-side, var(--color-purple), transparent)",
            opacity: mine?.dropped ? 0.06 : 0.14 + 0.4 * Math.min(1, u / 100),
          }}
        />
        <DeezySolo3D
          dna={guest?.deezy}
          pose={pose}
          dim={mine?.dropped}
          className="relative h-full w-full"
          title={`Ton Deezy, ${guest?.name ?? ""}`}
        />
        <noscript>
          <Deezy2D
            dna={guest?.deezy}
            pose={pose}
            dim={mine?.dropped}
            tall
            className="h-full w-full"
            title={`Ton Deezy, ${guest?.name ?? ""}`}
          />
        </noscript>
        {djLine && (
          <p
            role="status"
            className="rise-in absolute inset-x-0 bottom-0 line-clamp-3 rounded-field bg-black/45 px-4 py-2.5 text-[15px] leading-snug ring-1 ring-inset ring-white/10 backdrop-blur-xl"
          >
            <span className="font-semibold text-teal">Deezy</span> {djLine}
          </p>
        )}
      </div>

      <NowPlayingCard track={track} startTs={trackStartTs} clock={clock} />

      {mine?.dropped && sensors.motion === "on" && (
        <p
          role="status"
          className="mt-2 rounded-field bg-orange/15 p-3 text-center text-sm font-semibold text-orange ring-1 ring-inset ring-orange/25"
        >
          Ton Deezy s&apos;est assis… bouge un peu pour le relever !
        </p>
      )}

      {(sensors.motion === "off" || sensors.motion === "denied") && (
        <Button
          tone="acid"
          className="mt-2 w-full"
          onClick={() => void guestSensors.enableMotion()}
        >
          {sensors.motion === "denied"
            ? "Mouvement refusé — touche pour réessayer"
            : "Touche ici pour que Deezy te voie danser"}
        </Button>
      )}

      {guestId && <BlindtestRemote conn={conn} guestId={guestId} />}

      <div className="mt-5 flex flex-col items-center">
        <div className="relative grid h-36 w-36 place-items-center">
          <span
            aria-hidden
            className={`pointer-events-none absolute inset-0 rounded-full ${glass}`}
          />
          {pttActive && (
            <>
              <span
                aria-hidden
                className="pointer-events-none absolute inset-2 rounded-full bg-teal motion-safe:animate-[ring-out_1400ms_var(--ease-out)_infinite]"
              />
              <span
                aria-hidden
                className="pointer-events-none absolute inset-2 rounded-full bg-teal opacity-0 [animation-delay:700ms] motion-safe:animate-[ring-out_1400ms_var(--ease-out)_infinite]"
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
            className={`relative grid h-32 w-32 touch-none select-none place-items-center rounded-full transition-[box-shadow,filter,transform] duration-quick ease-out ${
              pttActive
                ? "scale-95 shadow-[0_0_56px_-8px_rgb(150_249_243/0.75)]"
                : hasMic
                  ? "shadow-[0_16px_48px_-12px_rgb(162_56_255/0.7)] hover:brightness-110"
                  : "opacity-50 saturate-0"
            }`}
            title={
              hasMic ? "Maintenir appuyé pour parler au DJ" : "Micro indisponible sur ce navigateur"
            }
          >
            <GeneratingOrb
              size={128}
              speed={pttActive ? 2.2 : 0.5}
              restOpacity={0.85}
              haloColor={pttActive ? brand.teal : purple[100]}
              coreColor={brand.purple}
              haloColorAlt={pttActive ? brand.white : brand.teal}
              coreColorAlt={pttActive ? brand.teal : purple[800]}
              playback={hasMic ? "play" : "pause"}
              className="bg-purple-700"
            >
              <svg viewBox="0 0 24 24" width="44" height="44" fill="currentColor">
                <rect x="8" y="2" width="8" height="13" rx="4" />
                <path
                  d="M5 11a7 7 0 0 0 14 0"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
                <path d="M12 18v4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </GeneratingOrb>
          </button>
        </div>
        <p
          role="status"
          className={`mt-4 flex min-h-5 items-center gap-2 text-center text-sm font-medium ${
            pttActive || transcribing || cmdFeedback ? "text-teal" : "text-white/60"
          }`}
        >
          {transcribing && !pttActive && <Spinner label="Transcription" />}
          {pttStatus}
        </p>
        <form
          className="mt-5 flex w-full items-center gap-2"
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
            placeholder="Ou écris au DJ : blind test, suivant…"
            aria-label="Commande texte au DJ"
            className={`h-12 min-w-0 flex-1 rounded-full px-5 text-base font-medium text-text transition-shadow duration-quick placeholder:text-white/45 focus:ring-white/40 focus-visible:outline-none ${glass}`}
          />
          <button
            type="submit"
            aria-label="Envoyer au DJ"
            className={`grid h-12 w-12 shrink-0 place-items-center rounded-full transition-[background-color,color,transform] duration-quick active:scale-95 ${
              cmdInput.trim() ? "bg-purple text-white" : `text-white/70 ${glass}`
            }`}
          >
            <svg
              viewBox="0 0 24 24"
              width="22"
              height="22"
              aria-hidden
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M12 19V5M5 12l7-7 7 7" />
            </svg>
          </button>
        </form>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2">
        <Meter
          label="Ton énergie"
          value={`${energyPct}`}
          unit="%"
          color="bg-acid"
          fill={energyPct / 100}
        />
        <Meter
          label="Synchronie"
          value={mine?.sync != null ? `${Math.round(mine.sync * 100)}` : "—"}
          unit={mine?.sync != null ? "%" : ""}
          color="bg-purple"
          fill={mine?.sync ?? 0}
        />
      </div>

      <PhotoMoment code={code} />

      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" onClick={onSensors} className={glassChip}>
          Capteur : {sensors.motion === "on" ? "mouvement actif" : "mouvement coupé"}
          {sensors.wakeLock === "on" ? " · écran allumé" : ""}
        </button>
        <button type="button" onClick={onEdit} className={glassChip}>
          Modifier mon Deezy
        </button>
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
      <div className="absolute inset-0 scale-150 opacity-90 will-change-transform motion-safe:animate-[backdrop-drift_40s_ease-in-out_infinite_alternate]">
        {layers.map((src) => (
          <img
            key={src}
            src={src}
            alt=""
            draggable={false}
            onAnimationEnd={() => setLayers((l) => (l[l.length - 1] === src ? [src] : l))}
            className="absolute inset-0 h-full w-full animate-[backdrop-in_1200ms_ease-out_both] object-cover blur-3xl brightness-75 saturate-200"
          />
        ))}
      </div>
      <div className="absolute inset-0 bg-gradient-to-b from-bg/25 via-bg/65 to-bg/95" />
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
    <div className={`mt-3 rounded-field p-2.5 ${glass}`}>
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
        <p className="min-w-0 flex-1 leading-tight">
          <span className="block truncate text-base font-semibold">
            {track ? track.title : "La musique démarre dans un instant…"}
          </span>
          {track && (
            <span className="mt-0.5 block truncate text-sm text-white/60">{track.artist}</span>
          )}
        </p>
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
  unit,
  color,
  fill,
}: {
  label: string;
  value: string;
  unit: string;
  color: string;
  fill: number;
}) {
  return (
    <div className={`flex items-center gap-3 rounded-field p-3 ${glass}`}>
      <div
        className="relative h-10 w-6 shrink-0 overflow-hidden rounded-[50%] bg-white/15"
        aria-hidden
      >
        <div
          className={`absolute inset-x-0 bottom-0 ${color} transition-[height] duration-scene ease-out-quart`}
          style={{ height: `${Math.round(fill * 100)}%` }}
        />
      </div>
      <div>
        <p className="text-xs font-medium text-white/60">{label}</p>
        <p className="tabular font-display text-2xl font-extrabold leading-none">
          {value}
          <span className="ml-1 font-text text-sm font-medium text-white/60">{unit}</span>
        </p>
      </div>
    </div>
  );
}
