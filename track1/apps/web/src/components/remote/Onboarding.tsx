"use client";

import { useRef, useState } from "react";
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
      <PartyName />
      <StepTitle>Comment tu t&apos;appelles ?</StepTitle>
      <p className="mt-3 text-muted">Ton prénom s&apos;affichera sous ton perso, sur la Scène.</p>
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
      step={3}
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
      <div className="mt-2 flex min-h-0 flex-1 flex-col">
        <CharacterPicker
          value={character}
          onChange={(id) => {
            haptic();
            setCharacter(id);
          }}
        />
      </div>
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
      step={4}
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
