"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import { Deezy2D } from "@/components/deezy/Deezy2D";
import { choreograph } from "@/lib/choreo";
import { beatNow } from "@/lib/usePhase";
import {
  PTT_SAMPLE_RATE,
  pttAudioSupported,
  startPttAudio,
  type PttRecorderHandle,
} from "@/lib/sensors/pttAudio";
import { dictationAvailable, startDictation, type DictationHandle } from "@/lib/voice/dictation";
import { guestSensors, useSensors } from "@/store/sensors";
import { usePartyStore } from "@/store/party";
import { RemoteFrame } from "./ui";
import { BlindtestRemote } from "./BlindtestRemote";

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
  const mine = usePartyStore((s) => (guestId ? s.tick?.perGuest?.[guestId] : undefined));
  const u = usePartyStore((s) => s.tick?.u ?? 0);
  const track = usePartyStore((s) => s.track);
  const conn = usePartyStore((s) => s.conn);
  const lang = usePartyStore((s) => s.party?.lang ?? "fr");
  const sensors = useSensors();
  const [pttActive, setPttActive] = useState(false);
  const [pttText, setPttText] = useState("");
  const [cmdInput, setCmdInput] = useState("");
  const [cmdFeedback, setCmdFeedback] = useState<string | null>(null);
  const [hasMic, setHasMic] = useState(false);
  const [preferBrowserStt, setPreferBrowserStt] = useState(false);
  const dictRef = useRef<DictationHandle | null>(null);
  const recRef = useRef<PttRecorderHandle | null>(null);
  const pressingRef = useRef(false);

  useEffect(() => {
    setHasMic(pttAudioSupported() || dictationAvailable());
    void guestSensors.enableWakeLock();
  }, []);

  useEffect(() => {
    if (!conn) return;
    return conn.on("voice.transcript", (msg) => {
      if (msg.purpose !== "command") return;
      if (msg.engine === "none") {
        // STT Gradium inactif côté serveur : bascule sur la dictée navigateur
        if (dictationAvailable()) setPreferBrowserStt(true);
        setCmdFeedback("STT serveur inactif — utilise le champ texte ou réessaie.");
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
      setCmdFeedback("Transcription…");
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

  const energyPct = Math.round(100 * Math.max(sensors.energy, mine?.energy ?? 0));

  return (
    <RemoteFrame code={code}>
      <div className="flex items-baseline justify-between">
        <h1 className="text-3xl font-extrabold">{guest?.name}</h1>
        <p className="tabular text-sm text-muted">
          Unisson{" "}
          <span className="font-display text-xl font-extrabold text-text">{Math.round(u)}</span>
        </p>
      </div>
      <p className="mt-1 truncate text-sm text-muted">
        {track ? `${track.title} · ${track.artist}` : "La musique démarre dans un instant…"}
      </p>
      <div className="relative mx-auto mt-2 h-[min(36vh,280px)] w-full">
        <DeezySolo3D
          dna={guest?.deezy}
          pose={pose}
          dim={mine?.dropped}
          className="h-full w-full"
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
      {mine?.dropped && (
        <p
          role="status"
          className="rounded-card bg-orange/15 p-3 text-center font-semibold text-orange"
        >
          Ton Deezy s&apos;est assis… bouge un peu pour le relever !
        </p>
      )}

      {(sensors.motion === "off" || sensors.motion === "denied") && (
        <button
          type="button"
          onClick={() => void guestSensors.enableMotion()}
          className="mt-3 w-full rounded-card bg-acid p-3 text-center font-display text-base font-extrabold text-black"
        >
          {sensors.motion === "denied"
            ? "Mouvement refusé — touche pour réessayer"
            : "Touche ici pour que Deezy te voie danser"}
        </button>
      )}

      {guestId && <BlindtestRemote conn={conn} guestId={guestId} />}

      <div className="mt-4 flex flex-col items-center gap-3">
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
          style={{ WebkitTouchCallout: "none", WebkitUserSelect: "none" }}
          className={`relative flex min-h-[156px] w-[42%] min-w-[144px] max-w-[200px] touch-none select-none flex-col items-center justify-center gap-1 rounded-[50%] px-4 font-display text-base font-extrabold uppercase tracking-[0.06em] transition-all duration-150 active:scale-95 ${
            pttActive
              ? "scale-105 bg-teal text-black ring-8 ring-teal/35 shadow-[0_0_40px_rgba(150,249,243,0.45)]"
              : hasMic
                ? "bg-purple text-white shadow-[0_0_28px_rgba(162,56,255,0.35)] hover:bg-purple-700"
                : "border border-line bg-surface text-muted"
          }`}
          title={hasMic ? "Maintenir appuyé pour parler au DJ" : "Micro indisponible sur ce navigateur"}
        >
          {pttActive && (
            <span
              aria-hidden
              className="pointer-events-none absolute inset-0 rounded-[50%] border-2 border-teal motion-safe:animate-ping"
            />
          )}
          <span className="text-lg leading-tight">{pttActive ? "Écoute…" : "Parler"}</span>
          <span className="text-xs font-bold tracking-[0.12em] opacity-85">
            {pttActive ? "Relâcher pour envoyer" : "Maintenir · DJ"}
          </span>
        </button>
        {pttText && <p className="text-center text-sm font-semibold text-teal">« {pttText} »</p>}
        <form
          className="flex w-full gap-2"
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
            placeholder="Commande DJ (ex. blind test, suivant, calmer…)"
            aria-label="Commande texte au DJ"
            className="h-11 min-w-0 flex-1 rounded-full border border-line bg-surface px-4 text-sm text-white placeholder:text-muted focus:border-teal focus:outline-none"
          />
          <button
            type="submit"
            className="h-11 shrink-0 rounded-full bg-teal px-4 font-display text-sm font-extrabold text-black"
          >
            Envoyer
          </button>
        </form>
        {cmdFeedback && (
          <p role="status" className="text-xs font-semibold text-teal">
            {cmdFeedback}
          </p>
        )}
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3">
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

      <div className="mt-4 flex flex-wrap gap-2 text-sm">
        <button
          type="button"
          onClick={onSensors}
          className="h-11 rounded-full bg-surface px-4 font-semibold"
        >
          Capteur : {sensors.motion === "on" ? "mouvement actif" : "mouvement coupé"}
          {sensors.wakeLock === "on" ? " · écran allumé" : ""}
        </button>
        <button
          type="button"
          onClick={onEdit}
          className="h-11 rounded-full bg-surface px-4 font-semibold"
        >
          Modifier mon Deezy
        </button>
      </div>
    </RemoteFrame>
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
      <div className="relative h-12 w-7 overflow-hidden rounded-[50%] bg-line" aria-hidden>
        <div
          className={`absolute inset-x-0 bottom-0 ${color} transition-[height] duration-scene`}
          style={{ height: `${Math.round(fill * 100)}%` }}
        />
      </div>
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.1em] text-muted">{label}</p>
        <p className="tabular font-display text-2xl font-extrabold leading-none">
          {value}
          <span className="ml-1 text-sm font-semibold text-muted">{unit}</span>
        </p>
      </div>
    </div>
  );
}
