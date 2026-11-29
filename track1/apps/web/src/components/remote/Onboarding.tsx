"use client";

import { motion, type Variants } from "framer-motion";
import { useRef, useState } from "react";
import { EASE_OUT, POP, PRESS } from "@/components/ui/motion";
import { Button, Spinner } from "@/components/ui/primitives";
import { CharacterPicker } from "@/components/characters/CharacterPicker";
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
      <ShakerInvite />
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
      step={5}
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

      <motion.div {...rise(0.06)} className="mt-6">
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
                    : "C'est comme ça que Deezy sent si la salle danse."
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
      </motion.div>
      <motion.p {...rise(0.12)} className="mt-4 text-sm text-muted">
        Ton mouvement n&apos;est pas enregistré : il est calculé en direct, seuls des indices de
        groupe vont dans le replay. Ta présence à la soirée, tes photos et tes réactions sont
        gardées dans ton profil. Tu peux tout couper à tout moment.
      </motion.p>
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
      <motion.span
        key={on ? "on" : "off"}
        aria-hidden
        initial={{ scale: on ? 0.85 : 1 }}
        animate={{ scale: 1 }}
        transition={POP}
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
      <span className="rounded-tag bg-acid px-1.5 py-0.5 text-[10px] font-extrabold uppercase text-black">
        Live
      </span>
      <span className="text-muted">{host ? `chez ${host}` : "invitation"} · sans compte</span>
    </p>
  );
}
