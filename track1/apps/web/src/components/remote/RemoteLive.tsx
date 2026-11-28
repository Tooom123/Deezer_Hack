"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { Deezy2D } from "@/components/deezy/Deezy2D";
import { Button, Spinner } from "@/components/ui/primitives";
import { choreograph } from "@/lib/choreo";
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
import { RemoteFrame, fieldBase } from "./ui";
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
    <RemoteFrame code={code}>
      <div className="flex items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-extrabold leading-none">{guest?.name}</h1>
          <p className="mt-2 flex items-center gap-2 text-sm text-muted">
            <span className="rounded-tag bg-purple px-1.5 py-0.5 text-xs font-semibold text-white">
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
          <span className="block text-xs font-medium text-muted">Ambiance</span>
          <span className="tabular block font-display text-4xl font-extrabold leading-none">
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
      </div>

      <NowPlayingCard track={track} startTs={trackStartTs} clock={clock} />

      {djLine && (
        <p role="status" className="rise-in mt-2 rounded-card bg-raised px-3 py-2 text-sm">
          <span className="font-semibold text-teal">Deezy</span> {djLine}
        </p>
      )}

      {mine?.dropped && sensors.motion === "on" && (
        <p
          role="status"
          className="mt-2 rounded-card bg-orange/15 p-3 text-center text-sm font-semibold text-orange"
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

      <div className="mt-4 flex flex-col items-center">
        <div className="relative grid h-32 w-32 place-items-center">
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
            className={`relative grid h-32 w-32 touch-none select-none place-items-center rounded-full transition-[background-color,color,transform] duration-quick ease-out ${
              pttActive
                ? "scale-95 bg-teal text-black"
                : hasMic
                  ? "bg-purple text-white hover:bg-accent-hover"
                  : "bg-surface text-muted"
            }`}
            title={
              hasMic ? "Maintenir appuyé pour parler au DJ" : "Micro indisponible sur ce navigateur"
            }
          >
            <svg viewBox="0 0 24 24" width="40" height="40" aria-hidden fill="currentColor">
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
          </button>
        </div>
        <VoiceBars level={levelRef} active={pttActive} />
        <p
          role="status"
          className={`flex min-h-5 items-center gap-2 text-center text-sm font-medium ${
            pttActive || transcribing || cmdFeedback ? "text-teal" : "text-muted"
          }`}
        >
          {transcribing && !pttActive && <Spinner label="Transcription" />}
          {pttStatus}
        </p>
        <form
          className="mt-4 flex w-full items-center gap-2"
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
            className={`h-12 ${fieldBase}`}
          />
          <button
            type="submit"
            aria-label="Envoyer au DJ"
            className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-surface transition-colors duration-quick hover:bg-line"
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

      <div className="mt-4 flex flex-wrap gap-2">
        <Button tone="ghost" onClick={onSensors}>
          Capteur : {sensors.motion === "on" ? "mouvement actif" : "mouvement coupé"}
          {sensors.wakeLock === "on" ? " · écran allumé" : ""}
        </Button>
        <Button tone="ghost" onClick={onEdit}>
          Modifier mon Deezy
        </Button>
      </div>
    </RemoteFrame>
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
  const duration = track?.durationMs ?? 0;

  useEffect(() => {
    const el = bar.current;
    if (!el) return;
    if (!startTs || duration <= 0) {
      el.style.transform = "scaleX(0)";
      return;
    }
    const tick = () => {
      el.style.transform = `scaleX(${Math.max(0, Math.min(1, (clock() - startTs) / duration))})`;
    };
    tick();
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [startTs, duration, clock]);

  return (
    <div className="relative mt-2 flex h-16 items-center gap-3 overflow-hidden rounded-card bg-raised px-2">
      {track?.cover ? (
        <img
          key={track.id}
          src={track.cover}
          alt=""
          className="rise-in h-12 w-12 shrink-0 rounded-tag object-cover"
        />
      ) : (
        <span className="h-12 w-12 shrink-0 rounded-tag bg-surface" />
      )}
      <p className="min-w-0 flex-1 leading-tight">
        <span className="block truncate text-sm font-semibold">
          {track ? track.title : "La musique démarre dans un instant…"}
        </span>
        {track && <span className="block truncate text-xs text-muted">{track.artist}</span>}
      </p>
      {track && (
        <span aria-hidden className="mr-2 flex h-4 items-end gap-0.5 text-accent-text">
          {[0, 1, 2].map((i) => (
            <span
              key={i}
              className="beat-oval h-full w-1 origin-bottom bg-current motion-safe:animate-[beat-pulse_520ms_ease-in-out_infinite_alternate]"
              style={{ animationDelay: `${i * 160}ms` }}
            />
          ))}
        </span>
      )}
      <span aria-hidden className="absolute inset-x-0 bottom-0 h-0.5 bg-line">
        <span
          ref={bar}
          className="block h-full origin-left bg-purple transition-transform duration-scene ease-linear"
          style={{ transform: "scaleX(0)" }}
        />
      </span>
    </div>
  );
}

const VOICE_BARS = 27;

function VoiceBars({ level, active }: { level: RefObject<number>; active: boolean }) {
  const refs = useRef<(HTMLSpanElement | null)[]>([]);

  useEffect(() => {
    if (!active) return;
    const bars = refs.current;
    const history = new Array<number>(VOICE_BARS).fill(0);
    let raf = 0;
    let last = 0;
    const loop = (t: number) => {
      if (t - last >= 70) {
        last = t;
        history.shift();
        history.push(Math.min(1, level.current * 7));
        history.forEach((v, i) => {
          const el = bars[i];
          if (el) el.style.transform = `scaleY(${0.1 + 0.9 * v})`;
        });
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      bars.forEach((el) => el && (el.style.transform = "scaleY(0.1)"));
    };
  }, [active, level]);

  return (
    <div
      aria-hidden
      className={`my-2 flex h-6 items-center justify-center gap-[3px] transition-opacity duration-base ${
        active ? "opacity-100" : "opacity-0"
      }`}
    >
      {Array.from({ length: VOICE_BARS }, (_, i) => (
        <span
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          className="h-full w-[3px] rounded-full bg-teal"
          style={{ transform: "scaleY(0.1)" }}
        />
      ))}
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
    <div className="flex items-center gap-3 rounded-card bg-raised p-3">
      <div className="relative h-10 w-6 shrink-0 overflow-hidden rounded-[50%] bg-line" aria-hidden>
        <div
          className={`absolute inset-x-0 bottom-0 ${color} transition-[height] duration-scene ease-out-quart`}
          style={{ height: `${Math.round(fill * 100)}%` }}
        />
      </div>
      <div>
        <p className="text-xs font-medium text-muted">{label}</p>
        <p className="tabular font-display text-2xl font-extrabold leading-none">
          {value}
          <span className="ml-1 font-text text-sm font-medium text-muted">{unit}</span>
        </p>
      </div>
    </div>
  );
}
