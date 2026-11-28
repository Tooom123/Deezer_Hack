"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { CharacterSprite } from "@/components/characters/CharacterSprite";
import { CHARACTERS } from "@/components/characters/registry";
import { Button, LinkButton, Signature, Spinner } from "@/components/ui/primitives";
import { api } from "@/lib/api";
import { CODE_LENGTH, isCompleteCode, sanitizeCode } from "@/lib/partyCode";

/** Ce que Deezy fait pour la soirée, en trois promesses (pas de jargon). */
const PROMISES = [
  {
    title: "La musique de tout le monde",
    text: "Il mélange les goûts de chacun, sans file d'attente.",
  },
  { title: "Il anime", text: "Il parle à la salle, lance le blind test, fait danser." },
  { title: "Le souvenir", text: "Récap de la soirée et playlist enregistrée sur Deezer." },
];

export default function Home() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [focused, setFocused] = useState(false);
  const codeInput = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState<"join" | "create" | null>(null);
  const [error, setError] = useState<string | null>(null);

  function onCodeInput(raw: string) {
    // pas de maxLength : un collage « Code : 4821 » doit arriver entier ici
    setError(null);
    const next = sanitizeCode(raw);
    setCode(next);
    // code complet (tapé ou collé) : on rejoint tout de suite
    if (isCompleteCode(next) && next !== code) void join(undefined, next);
  }

  // Au montage : curseur dans la 1re case (autoFocus seul ne déclenche pas onFocus avant
  // l'hydratation) et reprise de ce qui a été tapé avant que React soit prêt (téléphone lent).
  useEffect(() => {
    const el = codeInput.current;
    if (!el) return;
    el.focus();
    setFocused(document.activeElement === el);
    if (el.value) onCodeInput(el.value);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function join(e?: React.FormEvent, value: string = code) {
    e?.preventDefault();
    if (!isCompleteCode(value)) {
      setError("Le code de soirée a 4 chiffres, affichés sur la Scène.");
      return;
    }
    if (busy) return;
    setBusy("join");
    setError(null);
    try {
      await api.getParty(value);
      router.push(`/join/${value}`);
    } catch {
      setError(`Aucune soirée « ${value} » en cours. Vérifiez le code sur l'écran de la Scène.`);
      setBusy(null);
    }
  }

  async function create() {
    setBusy("create");
    setError(null);
    try {
      const { code: c } = await api.createParty();
      router.push(`/stage/${c}`);
    } catch {
      setError("Impossible de joindre le serveur Deezy. Est-il lancé (make dev) ?");
      setBusy(null);
    }
  }

  const [left, right] = [CHARACTERS[0]!, CHARACTERS[1] ?? CHARACTERS[0]!];

  return (
    <main className="landing theme-night relative mx-auto flex min-h-dvh max-w-6xl flex-col px-[max(1.25rem,env(safe-area-inset-left))] pt-[max(1rem,env(safe-area-inset-top))]">
      <header className="flex items-center justify-between gap-3">
        <Signature className="min-w-0" />
        <div className="flex shrink-0 gap-2">
          <LinkButton href="/app" tone="light" className="whitespace-nowrap max-sm:px-4">
            Shaker Live
          </LinkButton>
          <LinkButton href="/deezy" tone="ghost" className="whitespace-nowrap max-sm:px-4">
            Mon perso
          </LinkButton>
        </div>
      </header>

      <section className="rise-in flex flex-1 flex-col items-center justify-center py-8 text-center">
        <div aria-hidden className="mb-3 flex items-end gap-1 md:hidden">
          {CHARACTERS.map((c) => (
            <CharacterSprite key={c.id} def={c} className="h-32" />
          ))}
        </div>
        <p className="font-display text-sm font-bold uppercase tracking-[0.22em] text-accent-text sm:text-base">
          Le DJ qui facilite vos soirées
        </p>
        <h1 className="mt-3 text-[clamp(2.6rem,11vw,6.5rem)] font-extrabold leading-[0.92]">
          Vous faites la fête.
          <br />
          <span className="beat-text-glow text-purple">Deezy fait le reste.</span>
        </h1>

        <div className="relative mt-8 flex w-full items-end justify-center gap-[clamp(0.5rem,3vw,3rem)] sm:mt-10">
          <Dancer def={left} side="left" />
          <form onSubmit={join} className="relative z-10 flex flex-col items-center" noValidate>
            <label htmlFor="code" className="font-display text-xl font-extrabold sm:text-2xl">
              Entre le code de la soirée
            </label>
            <p id="code-help" className="mt-1 text-sm text-muted">
              4 chiffres, affichés sur l&apos;écran de la soirée
            </p>
            <div className="relative mt-5 flex gap-[clamp(0.4rem,2vw,0.9rem)]">
              {Array.from({ length: CODE_LENGTH }, (_, i) => {
                const active = focused && i === Math.min(code.length, CODE_LENGTH - 1);
                return (
                  <span
                    key={i}
                    aria-hidden
                    data-testid={`code-box-${i}`}
                    className={`grid h-[clamp(4.5rem,19vw,7.5rem)] w-[clamp(3.6rem,15vw,6rem)] place-items-center rounded-[clamp(14px,3vw,24px)] border-2 font-display text-[clamp(2.4rem,10vw,4.5rem)] font-extrabold tabular transition-[border-color,background-color] duration-quick ${
                      code[i]
                        ? "border-purple bg-purple text-white"
                        : active
                          ? "beat-glow border-white bg-white/10"
                          : "border-white/15 bg-white/[0.06]"
                    }`}
                  >
                    {code[i] ??
                      (active ? (
                        <span className="code-caret h-[45%] w-[3px] rounded-full bg-white" />
                      ) : (
                        ""
                      ))}
                  </span>
                );
              })}
              <input
                ref={codeInput}
                id="code"
                name="code"
                aria-describedby="code-help code-error"
                autoComplete="off"
                autoFocus
                spellCheck={false}
                inputMode="numeric"
                pattern="[0-9]*"
                enterKeyHint="go"
                value={code}
                onFocus={() => setFocused(true)}
                onBlur={() => setFocused(false)}
                onChange={(e) => onCodeInput(e.target.value)}
                className="absolute inset-0 h-full w-full cursor-text bg-transparent text-[16px] text-transparent caret-transparent focus-visible:outline-none"
              />
            </div>
            <Button
              type="submit"
              size="xl"
              className="mt-5 w-full max-w-xs"
              disabled={busy !== null}
            >
              {busy === "join" ? <Spinner label="Recherche de la soirée" /> : "Rejoindre"}
            </Button>
            <p
              id="code-error"
              role="alert"
              className="mt-3 min-h-6 max-w-sm text-sm font-semibold text-orange"
            >
              {error}
            </p>
          </form>
          <Dancer def={right} side="right" />
        </div>

        <ul className="mt-6 grid w-full max-w-4xl gap-3 text-left sm:grid-cols-3">
          {PROMISES.map((p, i) => (
            <li key={p.title} className="flex gap-3 rounded-card bg-white/[0.05] p-4">
              <span
                aria-hidden
                className="beat-eq flex h-9 w-6 shrink-0 items-end gap-[3px] text-purple"
                style={{ ["--eq-min" as string]: `${30 + i * 15}%` }}
              >
                <span className="w-[5px]" />
                <span className="w-[5px]" style={{ ["--eq-amp" as string]: "50%" }} />
                <span className="w-[5px]" style={{ ["--eq-amp" as string]: "30%" }} />
              </span>
              <span>
                <span className="block font-bold">{p.title}</span>
                <span className="block text-sm text-muted">{p.text}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <footer className="safe-bottom flex flex-wrap items-center justify-center gap-x-4 gap-y-2 border-t border-white/10 py-5 text-center">
        <span className="text-sm text-muted">Tu organises la soirée ?</span>
        <Button tone="light" size="lg" onClick={create} disabled={busy !== null}>
          {busy === "create" ? (
            <Spinner label="Création de la soirée" />
          ) : (
            "Ouvrir la soirée sur la TV"
          )}
        </Button>
      </footer>
    </main>
  );
}

/** Un perso qui danse à côté du code (caché sur les petits écrans, où le code prend tout). */
function Dancer({ def, side }: { def: (typeof CHARACTERS)[number]; side: "left" | "right" }) {
  return (
    <div
      aria-hidden
      className={`relative hidden h-[clamp(12rem,32vh,22rem)] shrink-0 md:block ${side === "left" ? "-rotate-3" : "rotate-3"}`}
    >
      <div
        className="beat-halo absolute bottom-[4%] left-1/2 aspect-square h-[70%] -translate-x-1/2 rounded-full blur-2xl"
        style={{ background: `radial-gradient(closest-side, ${def.color}99, transparent)` }}
      />
      <CharacterSprite def={def} className="relative h-full" />
    </div>
  );
}
