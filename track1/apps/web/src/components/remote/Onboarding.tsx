"use client";

import { motion, type Variants } from "framer-motion";
import { useRef, useState } from "react";
import { EASE_OUT, PRESS } from "@/components/ui/motion";
import { Button, Spinner } from "@/components/ui/primitives";
import { CharacterPicker } from "@/components/characters/CharacterPicker";
import { CharacterSprite } from "@/components/characters/CharacterSprite";
import { CHARACTERS, characterOf, type CharacterId } from "@/components/characters/registry";
import { dictationAvailable, startDictation, type DictationHandle } from "@/lib/voice/dictation";
import { guestStorage } from "@/lib/guestStorage";
import type { GuestPublic } from "@/protocol/messages";
import { guestSensors, useSensors } from "@/store/sensors";
import { usePartyStore } from "@/store/party";
import { MicButton, RemoteFrame, StepTitle, fieldClass, haptic } from "./ui";

const TOTAL = 5;

/* entrée en cascade des choix : 400 ms au plus, cascade comprise */
const CHOICES: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.04, delayChildren: 0.04 } },
};
const CHOICE: Variants = {
  hidden: { opacity: 0, y: 10 },
  show: { opacity: 1, y: 0, transition: { duration: 0.24, ease: EASE_OUT } },
};
/** apparition d'un bloc avec un léger décalage (props à étaler sur un `motion.*`) */
const rise = (delay: number) =>
  ({
    initial: { opacity: 0, y: 10 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.26, ease: EASE_OUT, delay },
  }) as const;

/* ---------------------------------------------------------- intention d'arrivée */
export type Intent = NonNullable<GuestPublic["intent"]>;

const INTENTS: { id: Intent; label: string; hint: string }[] = [
  { id: "decompress", label: "Décompresser", hint: "grosse semaine, on démarre en douceur" },
  { id: "friends", label: "Voir les potes", hint: "la musique accompagne, on parle" },
  { id: "meet", label: "Rencontrer du monde", hint: "des classiques que tout le monde connaît" },
  { id: "letgo", label: "Me lâcher", hint: "la piste, tout de suite" },
];

/** Un seul geste : le contexte de l'invité (pas ses goûts). Le DJ part de là où la salle arrive. */
export function StepIntent({
  code,
  onDone,
  onBack,
}: {
  code: string;
  onDone: (intent: Intent | null) => void;
  onBack?: () => void;
}) {
  return (
    <RemoteFrame
      code={code}
      step={2}
      total={TOTAL}
      onBack={onBack}
      action={
        <button
          type="button"
          onClick={() => onDone(null)}
          className="w-full py-2 text-sm font-semibold text-muted"
        >
          Passer
        </button>
      }
    >
      <StepTitle>Ce soir, tu viens pour…</StepTitle>
      <p className="mt-2 text-muted">Le DJ part de là où vous arrivez, puis vous emmène.</p>
      <motion.div
        className="mt-6 flex flex-col gap-3"
        variants={CHOICES}
        initial="hidden"
        animate="show"
      >
        {INTENTS.map((it) => (
          <motion.button
            key={it.id}
            type="button"
            variants={CHOICE}
            {...PRESS}
            onClick={() => {
              haptic();
              onDone(it.id);
            }}
            className="flex flex-col items-start rounded-beat bg-white/[0.08] px-5 py-4 text-left transition-colors duration-quick hover:bg-white/[0.14]"
          >
            <span className="font-display text-xl font-extrabold">{it.label}</span>
            <span className="text-sm text-muted">{it.hint}</span>
          </motion.button>
        ))}
      </motion.div>
    </RemoteFrame>
  );
}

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
      <PartyName />
      <StepTitle>Comment tu t&apos;appelles ?</StepTitle>
      <p className="mt-3 text-muted">Ton prénom s&apos;affichera sous ton perso, sur la Scène.</p>
      <motion.form
        {...rise(0.08)}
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
      </motion.form>
    </RemoteFrame>
  );
}

function cleanName(t: string): string {
  const s = t.replace(/^(je m'appelle|moi c'est|c'est|eu sou|meu nome é)\s+/i, "").trim();
  return (s.charAt(0).toUpperCase() + s.slice(1)).slice(0, 24);
}

/* -------------------------------------------------------------- personnage */
export function StepDeezy({
  code,
  guest,
  onDone,
  onBack,
}: {
  code: string;
  guest: GuestPublic | undefined;
  onDone: (character: CharacterId) => void;
  onBack?: () => void;
}) {
  const stored = guestStorage.profile();
  const [character, setCharacter] = useState<CharacterId>(
    stored?.character ?? characterOf(guest?.deezy).id,
  );
  const def = CHARACTERS.find((c) => c.id === character) ?? CHARACTERS[0]!;

  return (
    <RemoteFrame
      code={code}
      step={4}
      total={TOTAL}
      onBack={onBack}
      action={
        <Button size="xl" className="w-full" onClick={() => onDone(character)}>
          Je danse avec {def.name}
        </Button>
      }
    >
      <StepTitle>Choisis ton perso</StepTitle>
      <p className="mt-3 text-muted">
        Il danse pour toi sur la Scène, au rythme de la musique et de tes mouvements.
      </p>
      <motion.div {...rise(0.08)} className="mt-2 flex min-h-0 flex-1 flex-col">
        <CharacterPicker
          value={character}
          onChange={(id) => {
            haptic();
            setCharacter(id);
          }}
        />
      </motion.div>
    </RemoteFrame>
  );
}

/* --------------------------------------------------------------- capteurs */
/**
 * Dernière étape, sur le modèle des trois premières : un titre, une image, un bouton.
 * Le détail (confidentialité, état du capteur) tient en une ligne sous l'image.
 */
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
  const on = s.motion === "on";
  const canEnable = s.motion === "off" || s.motion === "denied";
  const guest = usePartyStore((st) => (st.guestId ? st.guests[st.guestId] : undefined));
  const def = characterOf(guest?.deezy);

  const join = () => {
    void guestSensors.enableWakeLock();
    onDone();
  };

  const note = on
    ? "C'est bon, garde-le en main."
    : s.motion === "denied"
      ? "Refusé : autorise « Mouvement » dans les réglages du navigateur."
      : s.motion === "unsupported" || s.motion === "silent"
        ? "Pas de capteur ici : tu peux danser quand même."
        : "Rien n'est enregistré.";

  return (
    <RemoteFrame
      code={code}
      step={5}
      total={TOTAL}
      onBack={onBack}
      action={
        on || !canEnable ? (
          <Button size="xl" className="w-full" onClick={join}>
            Je rejoins la soirée
          </Button>
        ) : (
          <div className="flex flex-col gap-2">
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
            <button
              type="button"
              onClick={join}
              className="h-11 text-sm font-semibold text-muted transition-colors hover:text-text"
            >
              Plus tard
            </button>
          </div>
        )
      }
    >
      <StepTitle>Bouge avec ton téléphone</StepTitle>
      <p className="mt-3 text-muted">Plus la salle bouge ensemble, plus Deezy monte le son.</p>
      <div className="relative mt-4 flex min-h-0 flex-1 items-end justify-center">
        <div
          aria-hidden
          className={`beat-halo absolute bottom-[6%] h-[18%] w-[70%] rounded-[50%] blur-md transition-opacity duration-scene ${on ? "opacity-100" : "opacity-40"}`}
          style={{ background: `radial-gradient(closest-side, ${def.color}, transparent)` }}
        />
        <CharacterSprite
          def={def}
          className="relative h-full max-h-[22rem]"
          groove={on ? 0.6 : 0.2}
        />
      </div>
      <p
        role="status"
        className={`mt-3 text-center text-sm font-semibold ${on ? "text-acid" : s.motion === "denied" ? "text-orange" : "text-muted"}`}
      >
        {note}
      </p>
    </RemoteFrame>
  );
}

/** En tête de l'onboarding : le nom de la soirée choisi sur la TV (sinon, celui de l'hôte). */
function PartyName() {
  const title = usePartyStore((s) => s.party?.title);
  const host = usePartyStore((s) => s.party?.hostName);
  const label = title || (host ? `La soirée de ${host}` : null);
  if (!label) return null;
  return (
    <p className="mb-4 truncate font-display text-lg font-extrabold text-purple-200">{label}</p>
  );
}
