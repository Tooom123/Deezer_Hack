"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CharacterSprite } from "@/components/characters/CharacterSprite";
import { CHARACTERS } from "@/components/characters/registry";
import { DiscoBackdrop } from "@/components/ui/DiscoBackdrop";
import { Spinner } from "@/components/ui/primitives";
import { api } from "@/lib/api";
import { useReducedMotion } from "@/lib/useReducedMotion";

// la piste 3D (persos GLB, dalles LED, boule à facettes) : chargée à la demande
const ClubScene3D = dynamic(() => import("@/components/club/ClubScene3D"), {
  ssr: false,
  loading: () => null,
});

function hasWebgl(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

/**
 * Accueil : tout tient sur un écran, sans défilement. Le logo, le slogan, la troupe qui danse
 * sur la piste 3D, et un seul geste : créer la soirée. Les invités, eux, scannent le QR.
 * Sans WebGL : l'ancien fond (dalles en CSS, planches 2D).
 */
export default function Home() {
  const router = useRouter();
  const reduced = useReducedMotion();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [gl, setGl] = useState<boolean | null>(null);
  useEffect(() => setGl(hasWebgl()), []);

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
    <main className="landing theme-night relative flex h-dvh flex-col items-center overflow-hidden px-[max(1.25rem,env(safe-area-inset-left))] pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(1.5rem,env(safe-area-inset-top))] text-center">
      <DiscoBackdrop floor={gl === false} />
      {gl && (
        <div className="pointer-events-none absolute inset-0">
          <ClubScene3D reduced={reduced} className="!h-full !w-full" />
        </div>
      )}

      <p className="beat-text-glow rise-in relative font-display text-[clamp(3.5rem,min(16vw,12vh),8rem)] font-extrabold leading-none">
        Deezy
      </p>

      <h1 className="rise-in relative mt-[1.5vh] text-[clamp(1.6rem,min(7vw,5vh),3.8rem)] font-extrabold leading-[0.95]">
        Vous faites la fête.
        <br />
        <span className="text-purple">Deezy fait le reste.</span>
      </h1>

      {gl === false ? <Troupe /> : <div className="flex-1" />}

      <div className="relative z-10 flex w-full flex-col items-center">
        <CreateButton busy={busy} onClick={create} />
        <p role="alert" className="mt-2 min-h-5 max-w-sm text-sm font-semibold text-orange">
          {error}
        </p>
      </div>
    </main>
  );
}

/**
 * Le geste unique de l'accueil : une grande pilule blanche, lisible sur la piste colorée,
 * avec un disque violet qui bat sur le temps et une flèche qui avance au survol.
 */
function CreateButton({ busy, onClick }: { busy: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      className="group relative flex h-[4.5rem] items-center gap-4 rounded-full bg-white py-2 pl-2 pr-8 text-black shadow-[0_18px_60px_-12px_rgba(162,56,255,0.9),0_0_0_6px_rgba(255,255,255,0.08)] transition-[transform,box-shadow] duration-base ease-out hover:-translate-y-0.5 hover:shadow-[0_22px_70px_-10px_rgba(162,56,255,1),0_0_0_8px_rgba(255,255,255,0.12)] active:translate-y-0 active:scale-[0.98] disabled:opacity-80"
    >
      <span className="beat-glow grid h-14 w-14 shrink-0 place-items-center rounded-full bg-purple text-white">
        {busy ? (
          <Spinner label="Création de la soirée" />
        ) : (
          <svg
            viewBox="0 0 24 24"
            width="26"
            height="26"
            aria-hidden
            fill="none"
            stroke="currentColor"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="transition-transform duration-base ease-out group-hover:translate-x-0.5"
          >
            <path d="M5 12h14M13 6l6 6-6 6" />
          </svg>
        )}
      </span>
      <span className="font-display text-2xl font-extrabold tracking-tight">
        {busy ? "On prépare la piste…" : "Créer une soirée"}
      </span>
    </button>
  );
}

/** Sans WebGL : les persos en 2D sur la piste en CSS. */
function Troupe() {
  return (
    <div
      aria-hidden
      className="relative flex min-h-0 w-full max-w-5xl flex-1 items-end justify-center pb-[2vh]"
    >
      {CHARACTERS.map((c) => (
        <CharacterSprite
          key={c.id}
          def={c}
          className="-mx-[1.5vw] h-[min(42vh,30vw)]"
          title={c.name}
        />
      ))}
    </div>
  );
}
