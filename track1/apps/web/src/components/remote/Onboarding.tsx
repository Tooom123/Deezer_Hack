"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button, Chip, Spinner } from "@/components/ui/primitives";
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
import { MicButton, RemoteFrame, StepTitle, haptic } from "./ui";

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
      <StepTitle kicker="Bienvenue">Comment tu t&apos;appelles ?</StepTitle>
      <p className="mt-3 text-muted">Ton prénom s&apos;affichera sous ton Deezy, sur la Scène.</p>
      <form
        id="name-form"
        className="mt-8 flex items-center gap-3"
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
          className="h-16 min-w-0 flex-1 rounded-field bg-surface px-5 font-display text-2xl font-bold placeholder:text-muted/60"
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
export function StepTastes({
  code,
  guest,
  onDone,
}: {
  code: string;
  guest: GuestPublic | undefined;
  onDone: (liked: ArtistRef[], hated: ArtistRef | null) => void;
}) {
  const lang = usePartyStore((s) => s.party?.lang ?? "fr");
  const [mode, setMode] = useState<"liked" | "hated">("liked");
  const [liked, setLiked] = useState<ArtistRef[]>(guest?.liked ?? []);
  const [hated, setHated] = useState<ArtistRef | null>(guest?.hated ?? null);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<ArtistHit[] | null>(null);
  const [suggested, setSuggested] = useState<ArtistHit[] | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const [listening, setListening] = useState(false);
  const dict = useRef<DictationHandle | null>(null);

  useEffect(() => {
    api
      .suggestedArtists(lang)
      .then(setSuggested)
      .catch(() => setSuggested([]));
  }, [lang]);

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

  const isLiked = (a: { id?: number | null; name: string }) =>
    liked.some((l) => (a.id && l.id === a.id) || l.name.toLowerCase() === a.name.toLowerCase());

  const pick = useCallback(
    (a: ArtistHit | ArtistRef) => {
      haptic();
      const ref: ArtistRef = { id: a.id || null, name: a.name, picture: a.picture ?? null };
      if (mode === "liked") {
        if (isLiked(ref))
          setLiked((l) => l.filter((x) => x.name.toLowerCase() !== ref.name.toLowerCase()));
        else if (liked.length < 3) {
          const next = [...liked, ref];
          setLiked(next);
          if (next.length === 3) setMode("hated");
        }
      } else {
        setHated((h) => (h?.name.toLowerCase() === ref.name.toLowerCase() ? null : ref));
      }
      setQ("");
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mode, liked],
  );

  async function listen() {
    if (listening) {
      dict.current?.stop();
      return;
    }
    dict.current = startDictation({
      lang,
      onPartial: (t) => setQ(t),
      onFinal: async (t) => {
        setQ("");
        for (const name of splitArtists(t).slice(0, 3)) {
          const r = await api.searchArtists(name).catch(() => []);
          if (r[0]) pick(r[0]);
          else pick({ id: 0, name, picture: null });
        }
      },
      onEnd: () => setListening(false),
      onError: () => setListening(false),
    });
    setListening(dict.current !== null);
  }

  const list = hits ?? suggested;
  const canSubmit = liked.length >= 1;

  return (
    <RemoteFrame
      code={code}
      step={2}
      total={TOTAL}
      action={
        mode === "liked" ? (
          <Button
            size="xl"
            className="w-full"
            disabled={liked.length === 0}
            onClick={() => setMode("hated")}
          >
            {liked.length === 0
              ? "Choisis au moins un artiste"
              : liked.length < 3
                ? `Continuer avec ${liked.length}`
                : "Continuer"}
          </Button>
        ) : (
          <Button
            size="xl"
            className="w-full"
            disabled={!canSubmit}
            onClick={() => onDone(liked, hated)}
          >
            {hated ? "Valider mes goûts" : "Je n'ai pas d'ennemi musical"}
          </Button>
        )
      }
    >
      <StepTitle kicker="Tes goûts">
        {mode === "liked" ? "3 artistes que tu adores" : "1 artiste que tu ne supportes pas"}
      </StepTitle>
      <p className="mt-3 text-muted">
        {mode === "liked"
          ? "Le DJ mélange les goûts de tout le monde, sans sacrifier personne."
          : "Il ne passera jamais ce soir. Promis."}
      </p>

      <div className="mt-5 flex min-h-12 flex-wrap gap-2" aria-live="polite">
        {liked.map((a) => (
          <SelectedArtist
            key={a.name}
            a={a}
            tone="purple"
            onRemove={() => setLiked((l) => l.filter((x) => x !== a))}
          />
        ))}
        {hated && <SelectedArtist a={hated} tone="orange" onRemove={() => setHated(null)} />}
        {liked.length === 0 && !hated && (
          <p className="self-center text-sm text-muted">
            Aucun artiste choisi pour l&apos;instant.
          </p>
        )}
      </div>

      <div className="mt-4 flex items-center gap-3">
        <label htmlFor="artist-q" className="sr-only">
          Chercher un artiste
        </label>
        <input
          id="artist-q"
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Chercher un artiste"
          autoComplete="off"
          className="h-14 min-w-0 flex-1 rounded-field bg-surface px-5 text-lg placeholder:text-muted/70"
        />
        {dictationAvailable() && (
          <MicButton
            listening={listening}
            onClick={listen}
            label="Dire mes artistes à voix haute"
          />
        )}
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        {list === null && state !== "error" && <Spinner label="Chargement des artistes" />}
        {state === "loading" && hits === null && <Spinner label="Recherche" />}
        {state === "error" && (
          <p className="text-sm text-orange">
            Recherche indisponible. Choisis dans les suggestions ou réessaie.
          </p>
        )}
        {hits && hits.length === 0 && (
          <p className="text-sm text-muted">Aucun artiste trouvé pour « {q} ».</p>
        )}
        {list?.map((a) => (
          <Chip
            key={`${a.id}-${a.name}`}
            tone={mode === "hated" ? "orange" : "purple"}
            active={mode === "liked" ? isLiked(a) : hated?.name === a.name}
            disabled={mode === "liked" && !isLiked(a) && liked.length >= 3}
            onClick={() => pick(a)}
          >
            {a.picture && (
              <img
                src={a.picture}
                alt=""
                className="beat-oval -ml-2 h-8 w-6 object-cover"
                loading="lazy"
              />
            )}
            {a.name}
          </Chip>
        ))}
      </div>
      {mode === "hated" && (
        <button
          type="button"
          onClick={() => setMode("liked")}
          className="mt-6 self-start text-sm font-semibold text-muted underline"
        >
          Revenir à mes artistes préférés
        </button>
      )}
    </RemoteFrame>
  );
}

function SelectedArtist({
  a,
  tone,
  onRemove,
}: {
  a: ArtistRef;
  tone: "purple" | "orange";
  onRemove: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onRemove}
      aria-label={`Retirer ${a.name}`}
      className={`inline-flex h-11 items-center gap-2 rounded-full pl-1.5 pr-4 font-semibold ${
        tone === "orange" ? "bg-orange text-black" : "bg-purple text-white"
      }`}
    >
      {a.picture ? (
        <img src={a.picture} alt="" className="beat-oval h-9 w-7 object-cover" />
      ) : (
        <span className="beat-oval h-9 w-7 bg-black/25" />
      )}
      {tone === "orange" && <span aria-hidden>✕</span>}
      {a.name}
    </button>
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
}: {
  code: string;
  guest: GuestPublic | undefined;
  onDone: (shape: (typeof SHAPES)[number]["id"], primary: string) => void;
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
      action={
        <Button size="xl" className="w-full" onClick={() => onDone(shape, primary)}>
          C&apos;est moi !
        </Button>
      }
    >
      <StepTitle kicker="Ton Deezy">Voilà ton double sur la piste</StepTitle>
      <p className="mt-3 text-muted">
        Ses couleurs et sa façon de danser viennent de tes goûts
        {guest?.deezy?.genres?.length ? ` (${guest.deezy.genres.join(", ")})` : ""}.
      </p>
      <div className="mx-auto mt-2 h-[min(30vh,250px)] w-full">
        <Deezy2D
          dna={dna}
          pose={pose}
          className="h-full w-full"
          tall
          title={`Ton Deezy, ${guest?.name ?? ""}`}
        />
      </div>
      <fieldset className="mt-2">
        <legend className="font-display font-bold">Silhouette</legend>
        <div className="mt-2 grid grid-cols-3 gap-2">
          {SHAPES.map((s) => (
            <button
              key={s.id}
              type="button"
              aria-pressed={shape === s.id}
              onClick={() => {
                haptic();
                setShape(s.id);
              }}
              className={`flex h-24 flex-col items-center justify-center rounded-card ${
                shape === s.id ? "bg-purple-900 ring-2 ring-inset ring-white" : "bg-surface"
              }`}
            >
              <Deezy2D
                dna={{ ...dna, shape: s.id, accessories: [] }}
                className="h-14 w-14"
                title={s.label}
              />
              <span className="text-sm font-semibold">{s.label}</span>
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset className="mt-4">
        <legend className="font-display font-bold">Couleur dominante</legend>
        <div className="mt-2 flex flex-wrap gap-2.5">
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
              className={`beat-oval h-14 w-10 ${primary === c ? "ring-[3px] ring-white ring-offset-2 ring-offset-black" : ""}`}
              style={{ background: c }}
            />
          ))}
        </div>
      </fieldset>
    </RemoteFrame>
  );
}

/* --------------------------------------------------------------- capteurs */
export function StepSensors({ code, onDone }: { code: string; onDone: () => void }) {
  const s = useSensors();
  const [busy, setBusy] = useState<"motion" | "ble" | null>(null);

  return (
    <RemoteFrame
      code={code}
      step={4}
      total={TOTAL}
      action={
        <Button size="xl" className="w-full" onClick={onDone}>
          {s.motion === "on" ? "C'est parti" : "Continuer sans capteur"}
        </Button>
      }
    >
      <StepTitle kicker="Avant de danser">Deezy sent quand vous bougez ensemble</StepTitle>
      <p className="mt-3 text-muted">
        On mesure si les invités réagissent <strong className="text-text">au même moment</strong> :
        pas ta performance, et on ne prétend pas que ton cœur suit le tempo.
      </p>

      <div className="mt-6 space-y-3">
        <SensorRow
          color="bg-acid"
          title="Mouvement du téléphone"
          desc={
            s.motion === "on"
              ? "Actif. Garde le téléphone en poche ou en main."
              : s.motion === "silent"
                ? "Aucun mouvement reçu : cet appareil n'a peut-être pas d'accéléromètre."
                : s.motion === "denied"
                  ? "Refusé. Autorise « Mouvement et orientation » dans les réglages du navigateur."
                  : s.motion === "unsupported"
                    ? "Ce navigateur ne donne pas accès à l'accéléromètre."
                    : "Le cœur de l'indice Unisson (55 %)."
          }
          on={s.motion === "on"}
          action={
            s.motion === "on" ? (
              <Button tone="ghost" onClick={() => guestSensors.disableMotion()}>
                Couper
              </Button>
            ) : (
              <Button
                tone="acid"
                disabled={busy !== null || s.motion === "unsupported"}
                onClick={async () => {
                  setBusy("motion");
                  await guestSensors.enableMotion();
                  setBusy(null);
                  haptic(20);
                }}
              >
                {busy === "motion" ? <Spinner /> : "Autoriser"}
              </Button>
            )
          }
        />
        <SensorRow
          color="bg-orange"
          title="Pouls (facultatif)"
          desc={
            s.hr === "ble"
              ? `Connecté : ${s.hrDevice ?? "capteur"}${s.bpm ? ` · ${s.bpm} bpm` : ""}`
              : s.hr === "sim"
                ? "Pouls simulé (démo)."
                : s.ios
                  ? "Le Bluetooth web n'existe pas sur iPhone (Safari). Tu peux utiliser le simulateur."
                  : s.bleAvailable
                    ? "Ceinture cardio ou montre qui diffuse son pouls (Bluetooth)."
                    : "Bluetooth web indisponible sur ce navigateur (Chrome Android ou ordinateur requis)."
          }
          error={s.hrError}
          on={s.hr !== "off"}
          action={
            s.hr !== "off" ? (
              <Button tone="ghost" onClick={() => guestSensors.stopHr()}>
                Couper
              </Button>
            ) : (
              <div className="flex flex-col gap-2">
                {s.bleAvailable && (
                  <Button
                    tone="light"
                    disabled={busy !== null}
                    onClick={async () => {
                      setBusy("ble");
                      await guestSensors.connectBle();
                      setBusy(null);
                    }}
                  >
                    {busy === "ble" ? <Spinner /> : "Connecter"}
                  </Button>
                )}
                <Button tone="ghost" onClick={() => guestSensors.startSimHr()}>
                  Simuler
                </Button>
              </div>
            )
          }
        />
      </div>
      <p className="mt-6 text-sm leading-relaxed text-muted">
        Rien n&apos;est enregistré : le pouls reste en mémoire le temps de la soirée, seuls des
        indices de groupe vont dans le replay. Tu peux tout couper à tout moment.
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
  action: React.ReactNode;
  error?: string | null;
}) {
  return (
    <div className="flex items-center gap-4 rounded-card bg-raised p-4">
      <span aria-hidden className={`beat-oval h-10 w-6 shrink-0 ${on ? color : "bg-line"}`} />
      <div className="min-w-0 flex-1">
        <p className="font-display font-bold">{title}</p>
        <p className="text-sm text-muted">{desc}</p>
        {error && <p className="text-sm font-semibold text-orange">{error}</p>}
      </div>
      <div className="shrink-0">{action}</div>
    </div>
  );
}
