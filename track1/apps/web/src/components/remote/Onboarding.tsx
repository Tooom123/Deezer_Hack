"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { Button, Spinner } from "@/components/ui/primitives";
import { Deezy2D } from "@/components/deezy/Deezy2D";
import { deezyColors } from "@/design/tokens";
import { pickMove, poseAt } from "@/lib/dance";
import { dictationAvailable, startDictation, type DictationHandle } from "@/lib/voice/dictation";
import { guestStorage } from "@/lib/guestStorage";
import type { GuestPublic } from "@/protocol/messages";
import { guestSensors, useSensors } from "@/store/sensors";
import { usePartyStore } from "@/store/party";
import { MicButton, RemoteFrame, StepTitle, fieldClass, haptic } from "./ui";

const TOTAL = 3;

/* ------------------------------------------------------------------ prénom */
export function StepName({
  code,
  initial,
  onDone,
}: {
  code: string;
  initial: string;
  onDone: (name: string) => void;
}) {
  const [name, setName] = useState(initial);
  const [listening, setListening] = useState(false);
  const dict = useRef<DictationHandle | null>(null);
  const lang = usePartyStore((s) => s.party?.lang ?? "fr");
  const valid = name.trim().length >= 1;

  function listen() {
    if (listening) {
      dict.current?.stop();
      return;
    }
    dict.current = startDictation({
      lang,
      onPartial: (t) => setName(cleanName(t)),
      onFinal: (t) => setName(cleanName(t)),
      onEnd: () => setListening(false),
      onError: () => setListening(false),
    });
    setListening(dict.current !== null);
  }

  return (
    <RemoteFrame
      code={code}
      step={1}
      total={TOTAL}
      action={
        <Button size="xl" className="w-full" disabled={!valid} form="name-form" type="submit">
          Continuer
        </Button>
      }
    >
      <ShakerInvite />
      <StepTitle>Comment tu t&apos;appelles ?</StepTitle>
      <p className="mt-3 text-muted">Ton prénom s&apos;affichera sous ton Deezy, sur la Scène.</p>
      <form
        id="name-form"
        className="mt-6 flex items-center gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) {
            haptic();
            onDone(name.trim());
          }
        }}
      >
        <label htmlFor="name" className="sr-only">
          Prénom
        </label>
        <input
          id="name"
          autoFocus
          autoComplete="given-name"
          enterKeyHint="next"
          maxLength={24}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Inès"
          className={`${fieldClass} text-lg`}
        />
        {dictationAvailable() && (
          <MicButton listening={listening} onClick={listen} label="Dire mon prénom" />
        )}
      </form>
    </RemoteFrame>
  );
}

function cleanName(t: string): string {
  const s = t.replace(/^(je m'appelle|moi c'est|c'est|eu sou|meu nome é)\s+/i, "").trim();
  return (s.charAt(0).toUpperCase() + s.slice(1)).slice(0, 24);
}

/* ------------------------------------------------------------------ Deezy */
const SHAPES = [
  { id: "bulle", label: "Bulle" },
  { id: "haricot", label: "Haricot" },
  { id: "goutte", label: "Goutte" },
] as const;

export function StepDeezy({
  code,
  guest,
  onDone,
  onBack,
}: {
  code: string;
  guest: GuestPublic | undefined;
  onDone: (shape: (typeof SHAPES)[number]["id"], primary: string) => void;
  onBack?: () => void;
}) {
  const stored = guestStorage.profile();
  const [shape, setShape] = useState<(typeof SHAPES)[number]["id"]>(
    stored?.shape ?? guest?.deezy?.shape ?? "bulle",
  );
  const [primary, setPrimary] = useState<string>(
    stored?.primary ?? guest?.deezy?.primary ?? deezyColors[0],
  );
  const t0 = useRef(performance.now());
  const dna = useMemo(
    () => ({ ...(guest?.deezy ?? {}), shape, primary }),
    [guest?.deezy, shape, primary],
  );
  const pose = useCallback(() => {
    const beats = ((performance.now() - t0.current) / 60000) * 118;
    return poseAt(pickMove(guest?.deezy?.moves, Math.floor(beats / 4), 1), beats, 0.75);
  }, [guest?.deezy?.moves]);

  return (
    <RemoteFrame
      code={code}
      step={2}
      total={TOTAL}
      onBack={onBack}
      action={
        <Button size="xl" className="w-full" onClick={() => onDone(shape, primary)}>
          C&apos;est moi !
        </Button>
      }
    >
      <StepTitle>Voilà ton double sur la piste</StepTitle>
      <p className="mt-3 text-muted">
        Ses couleurs et sa façon de danser viennent de tes goûts
        {guest?.deezy?.genres?.length ? ` (${guest.deezy.genres.join(", ")})` : ""}.
      </p>
      <div className="mx-auto mt-2 h-[min(26vh,220px)] w-full">
        <Deezy2D
          dna={dna}
          pose={pose}
          className="h-full w-full"
          tall
          title={`Ton Deezy, ${guest?.name ?? ""}`}
        />
      </div>
      <fieldset className="mt-2">
        <legend className="font-bold">Silhouette</legend>
        <div className="mt-3 grid grid-cols-3 gap-2">
          {SHAPES.map((s) => (
            <button
              key={s.id}
              type="button"
              aria-pressed={shape === s.id}
              onClick={() => {
                haptic();
                setShape(s.id);
              }}
              className={`flex h-24 flex-col items-center justify-center rounded-card border-2 transition-colors duration-quick ${
                shape === s.id ? "border-accent-text bg-surface" : "border-transparent bg-raised"
              }`}
            >
              <Deezy2D
                dna={{ ...dna, shape: s.id, accessories: [] }}
                className="h-14 w-14"
                title={s.label}
              />
              <span className="text-sm font-medium">{s.label}</span>
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset className="mt-6">
        <legend className="font-bold">Couleur dominante</legend>
        <div className="mt-3 flex flex-wrap gap-3">
          {deezyColors.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={`Couleur ${c}`}
              aria-pressed={primary === c}
              onClick={() => {
                haptic();
                setPrimary(c);
              }}
              className={`h-11 w-11 rounded-full transition-shadow duration-quick ${primary === c ? "ring-2 ring-text ring-offset-2 ring-offset-bg" : ""}`}
              style={{ background: c }}
            />
          ))}
        </div>
      </fieldset>
    </RemoteFrame>
  );
}

/* --------------------------------------------------------------- capteurs */
export function StepSensors({
  code,
  onDone,
  onBack,
}: {
  code: string;
  onDone: () => void;
  onBack?: () => void;
}) {
  const s = useSensors();
  const [busy, setBusy] = useState(false);
  const canEnable = s.motion === "off" || s.motion === "denied";

  const join = () => {
    void guestSensors.enableWakeLock();
    onDone();
  };

  return (
    <RemoteFrame
      code={code}
      step={3}
      total={TOTAL}
      onBack={onBack}
      action={
        s.motion === "on" ? (
          <Button size="xl" className="w-full" onClick={join}>
            Je rejoins la soirée
          </Button>
        ) : (
          <div className="flex flex-col gap-2">
            {canEnable && (
              <Button
                size="xl"
                className="w-full"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  await guestSensors.enableMotion();
                  setBusy(false);
                  haptic(20);
                }}
              >
                {busy ? <Spinner /> : "Autoriser le mouvement"}
              </Button>
            )}
            <Button
              tone={canEnable ? "ghost" : "purple"}
              size={canEnable ? "lg" : "xl"}
              className="w-full"
              onClick={join}
            >
              Continuer sans capteur
            </Button>
          </div>
        )
      }
    >
      <StepTitle>Deezy sent quand vous bougez ensemble</StepTitle>
      <p className="mt-3 text-muted">
        On mesure si les invités bougent <strong className="text-text">au même moment</strong> : pas
        ta performance, juste l&apos;énergie partagée de la salle.
      </p>

      <div className="mt-6">
        <SensorRow
          color="bg-acid"
          title="Mouvement du téléphone"
          desc={
            s.motion === "on"
              ? "Actif. Garde le téléphone en main — l'écran reste allumé."
              : s.motion === "silent"
                ? "Aucun mouvement reçu : cet appareil n'a peut-être pas d'accéléromètre."
                : s.motion === "denied"
                  ? "Refusé. Autorise « Mouvement et orientation » dans les réglages du navigateur."
                  : s.motion === "unsupported"
                    ? "Ce navigateur ne donne pas accès à l'accéléromètre."
                    : "Le moteur de l'indice Unisson (mouvement de groupe + rythme)."
          }
          on={s.motion === "on"}
          action={
            s.motion === "on" && (
              <Button tone="ghost" onClick={() => guestSensors.disableMotion()}>
                Couper
              </Button>
            )
          }
        />
      </div>
      <p className="mt-4 text-sm text-muted">
        Ton mouvement n&apos;est pas enregistré : il est calculé en direct, seuls des indices de
        groupe vont dans le replay. Ta présence à la soirée, tes photos et tes réactions sont
        gardées dans ton profil. Tu peux tout couper à tout moment.
      </p>
    </RemoteFrame>
  );
}

function SensorRow({
  color,
  title,
  desc,
  on,
  action,
  error,
}: {
  color: string;
  title: string;
  desc: string;
  on: boolean;
  action?: React.ReactNode;
  error?: string | null;
}) {
  return (
    <div className="flex items-center gap-4 rounded-card bg-raised p-4">
      <span
        aria-hidden
        className={`beat-oval h-10 w-6 shrink-0 transition-colors duration-base ${on ? color : "bg-line"}`}
      />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{title}</p>
        <p className="text-sm text-muted">{desc}</p>
        {error && <p className="text-sm font-semibold text-orange">{error}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

/** Bandeau d'invitation : on arrive dans la soirée Shaker Live de l'hôte, sans compte. */
function ShakerInvite() {
  const host = usePartyStore((s) => s.party?.hostName);
  return (
    <p className="mb-4 inline-flex items-center gap-2 rounded-chip bg-surface px-3 py-1.5 text-sm font-semibold">
      <span className="font-display font-extrabold">Shaker</span>
      <span className="rounded-tag bg-acid px-1.5 py-0.5 text-[10px] font-extrabold uppercase text-black">Live</span>
      <span className="text-muted">{host ? `chez ${host}` : "invitation"} · sans compte</span>
    </p>
  );
}
