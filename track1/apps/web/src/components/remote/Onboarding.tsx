"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button, Spinner } from "@/components/ui/primitives";
import { Deezy2D } from "@/components/deezy/Deezy2D";
import { deezyColors } from "@/design/tokens";
import { api, type ArtistHit } from "@/lib/api";
import { pickMove, poseAt } from "@/lib/dance";
import {
  dictationAvailable,
  splitArtists,
  startDictation,
  type DictationHandle,
} from "@/lib/voice/dictation";
import { guestStorage } from "@/lib/guestStorage";
import type { ArtistRef, GuestPublic } from "@/protocol/messages";
import { guestSensors, useSensors } from "@/store/sensors";
import { usePartyStore } from "@/store/party";
import { MicButton, RemoteFrame, StepTitle, fieldClass, haptic } from "./ui";

const TOTAL = 4;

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

/* ------------------------------------------------------------------ goûts */
/**
 * Les goûts viennent du compte Deezer connecté sur la Scène (favoris) : l'invité ne choisit
 * plus d'artistes préférés. Il peut seulement bannir un artiste pour la soirée (facultatif).
 */
export function StepTastes({
  code,
  guest,
  onDone,
  onBack,
}: {
  code: string;
  guest: GuestPublic | undefined;
  onDone: (liked: ArtistRef[], hated: ArtistRef | null) => void;
  onBack?: () => void;
}) {
  const lang = usePartyStore((s) => s.party?.lang ?? "fr");
  const [hated, setHated] = useState<ArtistRef | null>(guest?.hated ?? null);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<ArtistHit[] | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const [listening, setListening] = useState(false);
  const dict = useRef<DictationHandle | null>(null);

  useEffect(() => {
    if (q.trim().length < 2) {
      setHits(null);
      return;
    }
    setState("loading");
    const t = setTimeout(() => {
      api
        .searchArtists(q)
        .then((r) => {
          setHits(r);
          setState("idle");
        })
        .catch(() => setState("error"));
    }, 250);
    return () => clearTimeout(t);
  }, [q]);

  const pick = useCallback((a: ArtistHit | ArtistRef) => {
    haptic();
    const ref: ArtistRef = { id: a.id || null, name: a.name, picture: a.picture ?? null };
    setHated((h) => (h?.name.toLowerCase() === ref.name.toLowerCase() ? null : ref));
    setQ("");
  }, []);

  function listen() {
    if (listening) {
      dict.current?.stop();
      return;
    }
    dict.current = startDictation({
      lang,
      onPartial: (t) => setQ(t),
      onFinal: async (t) => {
        setQ("");
        const name = splitArtists(t)[0];
        if (!name) return;
        const r = await api.searchArtists(name).catch(() => []);
        pick(r[0] ?? { id: 0, name, picture: null });
      },
      onEnd: () => setListening(false),
      onError: () => setListening(false),
    });
    setListening(dict.current !== null);
  }

  return (
    <RemoteFrame
      code={code}
      step={2}
      total={TOTAL}
      onBack={onBack}
      action={
        <Button size="xl" className="w-full" onClick={() => onDone([], hated)}>
          OK
        </Button>
      }
    >
      <StepTitle>Un artiste à bannir ce soir ?</StepTitle>
      <p className="mt-3 text-muted">
        Deezy connaît déjà vos goûts grâce à votre compte Deezer. Cherche l&apos;artiste qui ne doit
        pas passer, ou appuie sur OK.
      </p>

      <div className="mt-6 flex items-center gap-3">
        <label htmlFor="artist-q" className="sr-only">
          Chercher un artiste à bannir
        </label>
        <input
          id="artist-q"
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Chercher un artiste"
          autoComplete="off"
          className={fieldClass}
        />
        {dictationAvailable() && (
          <MicButton listening={listening} onClick={listen} label="Dire l'artiste à voix haute" />
        )}
      </div>

      <div className="mt-2" aria-live="polite">
        {hated && <BannedArtist a={hated} onRemove={() => setHated(null)} />}
      </div>

      <div className="mt-2">
        {state === "loading" && hits === null && (
          <p className="flex h-14 items-center px-2 text-accent-text">
            <Spinner label="Recherche" />
          </p>
        )}
        {state === "error" && (
          <p className="px-2 py-4 text-sm text-orange">
            Recherche indisponible. Réessaie ou appuie sur OK.
          </p>
        )}
        {hits && hits.length === 0 && (
          <p className="px-2 py-4 text-sm text-muted">Aucun artiste trouvé pour « {q} ».</p>
        )}
        {hits && hits.length > 0 && (
          <ul>
            {hits.map((a) => (
              <li key={`${a.id}-${a.name}`}>
                <button
                  type="button"
                  onClick={() => pick(a)}
                  className="flex h-14 w-full items-center gap-3 rounded-card px-2 text-left transition-colors duration-quick hover:bg-raised"
                >
                  <ArtistPicture src={a.picture} />
                  <span className="min-w-0 flex-1 truncate font-medium">{a.name}</span>
                  <span className="text-sm font-semibold text-muted">Bannir</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </RemoteFrame>
  );
}

function ArtistPicture({ src }: { src?: string | null }) {
  return src ? (
    <img src={src} alt="" className="h-10 w-10 shrink-0 rounded-full object-cover" loading="lazy" />
  ) : (
    <span className="h-10 w-10 shrink-0 rounded-full bg-surface" />
  );
}

function BannedArtist({ a, onRemove }: { a: ArtistRef; onRemove: () => void }) {
  return (
    <div className="flex h-14 items-center gap-3 rounded-card bg-raised pl-2">
      <ArtistPicture src={a.picture} />
      <p className="min-w-0 flex-1 leading-tight">
        <span className="block truncate font-medium">{a.name}</span>
        <span className="block text-sm text-orange">Ne passera pas ce soir</span>
      </p>
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Retirer ${a.name}`}
        className="grid h-12 w-12 shrink-0 place-items-center rounded-full text-muted transition-colors duration-quick hover:text-text"
      >
        <svg
          viewBox="0 0 24 24"
          width="20"
          height="20"
          aria-hidden
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        >
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
    </div>
  );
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
      step={3}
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
      step={4}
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
        Rien n&apos;est enregistré : le mouvement est calculé en direct, seuls des indices de groupe
        vont dans le replay. Tu peux tout couper à tout moment.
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
