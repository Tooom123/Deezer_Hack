"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { CharacterSprite } from "@/components/characters/CharacterSprite";
import { CHARACTERS } from "@/components/characters/registry";
import { DiscoBackdrop } from "@/components/ui/DiscoBackdrop";
import { Button, Spinner } from "@/components/ui/primitives";
import { api } from "@/lib/api";

/**
 * Accueil : tout tient sur un écran, sans défilement. Le logo, le slogan, la troupe qui danse
 * sur la piste, et un seul geste : créer la soirée. Les invités, eux, scannent le QR de la Scène.
 */
export default function Home() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function create() {
    setBusy(true);
    setError(null);
    try {
      const { code } = await api.createParty();
      router.push(`/stage/${code}`);
    } catch {
      setError("Impossible de joindre le serveur Deezy. Est-il lancé (make dev) ?");
      setBusy(false);
    }
  }

  return (
    <main className="landing theme-night relative flex h-dvh flex-col items-center overflow-hidden px-[max(1.25rem,env(safe-area-inset-left))] pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-[max(1.5rem,env(safe-area-inset-top))] text-center">
      <DiscoBackdrop />

      <p className="beat-text-glow rise-in font-display text-[clamp(3.5rem,min(16vw,12vh),8rem)] font-extrabold leading-none">
        Deezy
      </p>

      <h1 className="rise-in mt-[2vh] text-[clamp(1.9rem,min(8vw,6vh),4.5rem)] font-extrabold leading-[0.95]">
        Vous faites la fête.
        <br />
        <span className="text-purple">Deezy fait le reste.</span>
      </h1>

      <Troupe />

      <div className="relative z-10 flex w-full flex-col items-center">
        <Button size="xl" className="w-full max-w-sm" onClick={create} disabled={busy}>
          {busy ? <Spinner label="Création de la soirée" /> : "Créer une soirée"}
        </Button>
        <p role="alert" className="mt-2 min-h-5 max-w-sm text-sm font-semibold text-orange">
          {error}
        </p>
      </div>
    </main>
  );
}

/**
 * Tous les persos sur la piste, qui dansent au tempo, dans la hauteur qui reste.
 * Écran large : un rang. Téléphone : deux rangs décalés (trois derrière, deux devant).
 */
function Troupe() {
  const back = CHARACTERS.filter((_, i) => i % 2 === 0);
  const front = CHARACTERS.filter((_, i) => i % 2 === 1);
  return (
    <div
      aria-hidden
      className="relative flex min-h-0 w-full max-w-5xl flex-1 flex-col justify-end pb-[2vh]"
    >
      <div className="beat-halo absolute bottom-[2vh] left-1/2 h-[22%] w-[86%] -translate-x-1/2 rounded-[50%] bg-[radial-gradient(closest-side,rgba(255,79,184,0.45),transparent)] blur-md" />
      <div className="relative hidden h-full items-end justify-center sm:flex">
        {CHARACTERS.map((c, i) => (
          <div
            key={c.id}
            className="relative -mx-[1.5vw] flex h-full max-h-[min(42vh,30rem)] items-end"
            style={{ zIndex: i === Math.floor(CHARACTERS.length / 2) ? 2 : 1 }}
          >
            <CharacterSprite def={c} className="h-[min(100%,38vw)]" title={c.name} />
          </div>
        ))}
      </div>
      <div className="relative flex flex-col items-center sm:hidden">
        <div className="flex justify-center gap-[2vw]">
          {back.map((c) => (
            <CharacterSprite key={c.id} def={c} className="h-[min(22vh,40vw)]" title={c.name} />
          ))}
        </div>
        <div className="-mt-[9vh] flex justify-center gap-[10vw]">
          {front.map((c) => (
            <CharacterSprite key={c.id} def={c} className="h-[min(26vh,48vw)]" title={c.name} />
          ))}
        </div>
      </div>
    </div>
  );
}
