"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BeatRow, type BeatItem } from "@/components/ui/BeatRow";
import { Button, LinkButton, Signature, Spinner } from "@/components/ui/primitives";
import { brand, purple, tertiary } from "@/design/tokens";
import { api } from "@/lib/api";
import { CODE_LENGTH, isCompleteCode, sanitizeCode } from "@/lib/partyCode";
import { useReducedMotion } from "@/lib/useReducedMotion";

const BPM = 122;
const CYCLE_BARS = 8; // désordre puis unisson, toutes les 8 mesures

const DEMO_GUESTS = [
  { name: "Inès", color: brand.purple },
  { name: "Lucas", color: brand.acid },
  { name: "Camila", color: tertiary.pink },
  { name: "Yanis", color: brand.teal },
  { name: "Léa", color: purple[200] },
  { name: "Thiago", color: brand.orange },
  { name: "Manon", color: tertiary.blue },
  { name: "Sofiane", color: brand.purple },
];

export default function Home() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [focused, setFocused] = useState(false);
  const codeInput = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState<"join" | "create" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reduced = useReducedMotion();
  const t0 = useRef(typeof performance !== "undefined" ? performance.now() : 0);
  const [unison, setUnison] = useState(0);

  // Cycle de démonstration : les ovals passent du désordre à l'unisson.
  useEffect(() => {
    if (reduced) {
      setUnison(1);
      return;
    }
    const id = setInterval(() => {
      const beats = ((performance.now() - t0.current) / 60000) * BPM;
      const cyc = (beats / (CYCLE_BARS * 4)) % 1;
      setUnison(cyc < 0.45 ? cyc / 0.45 : cyc < 0.85 ? 1 : 1 - (cyc - 0.85) / 0.15);
    }, 250);
    return () => clearInterval(id);
  }, [reduced]);

  const phase = useCallback(() => (((performance.now() - t0.current) / 60000) * BPM) % 1, []);

  const items: BeatItem[] = useMemo(
    () =>
      DEMO_GUESTS.map((g, i) => ({
        id: g.name,
        label: g.name,
        color: g.color,
        energy: 0.45 + 0.55 * (unison * 0.85 + (1 - unison) * (((i * 37) % 10) / 10)),
        phaseOffset: (1 - unison) * (((i * 0.37) % 1) - 0.5),
      })),
    [unison],
  );
  const index = Math.round(18 + unison * 76);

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

  return (
    <main className="landing theme-night relative mx-auto grid min-h-dvh max-w-[max(90rem,80vw)] grid-rows-[1fr_auto] pl-[max(var(--gutter),env(safe-area-inset-left))] pr-[max(var(--gutter),env(safe-area-inset-right))] [--gutter:1rem] [--title-fit:calc(43vh_-_14.8rem)] sm:[--gutter:2.5rem] lg:[--gutter:4rem] low:[--title-fit:calc(43vh_-_12.25rem)]">
      <div className="grid grid-rows-[auto_1fr] pt-[max(1rem,env(safe-area-inset-top))] duo:pt-[clamp(0.75rem,2.6vh,1.5rem)] low:min-h-dvh">
        <header className="flex items-center justify-between gap-3">
          <Signature className="min-w-0" />
          <div className="flex shrink-0 gap-2">
            <LinkButton href="/app" tone="light" className="whitespace-nowrap max-sm:px-4">
              Shaker Live
            </LinkButton>
            <LinkButton href="/deezy" tone="ghost" className="whitespace-nowrap max-sm:px-4">
              Mon Deezy
            </LinkButton>
          </div>
        </header>

        <div className="grid items-center gap-10 py-7 duo:grid-cols-[1.05fr_1fr] duo:gap-[clamp(1.5rem,4.4vw,4rem)] duo:py-[clamp(0.75rem,3.5vh,2rem)]">
          <section className="rise-in @container">
            <h1 className="text-[clamp(3.25rem,17vw,6.5rem)] font-extrabold leading-[0.9] whitespace-nowrap duo:text-[length:clamp(3.25rem,min(26cqw,var(--title-fit)),15rem)]">
              La soirée
              <br />
              <span className="text-purple">à l&apos;unisson.</span>
            </h1>
            <p className="mt-5 max-w-[34ch] text-lg leading-snug text-muted sm:text-xl duo:mt-[clamp(0.625rem,2.6vh,1.5rem)] short:hidden">
              Deezy est le DJ qui écoute la salle : il sent quand vous dansez ensemble et choisit la
              suite avec les goûts de tous. 100&nbsp;% vrais artistes.
            </p>

            <form
              onSubmit={join}
              className="mt-7 max-w-md duo:mt-[clamp(0.875rem,4.4vh,2.5rem)]"
              noValidate
            >
              <label htmlFor="code" className="text-xl font-bold">
                Rejoindre une soirée
              </label>
              <p id="code-help" className="mt-1 text-sm text-muted">
                Le code à 4 chiffres s&apos;affiche sur l&apos;écran de la Scène.
              </p>
              <div className="mt-4 flex items-center gap-3">
                <div className="relative flex min-w-0 gap-2">
                  {Array.from({ length: CODE_LENGTH }, (_, i) => (
                    <span
                      key={i}
                      aria-hidden
                      data-testid={`code-box-${i}`}
                      className={`grid h-14 w-16 min-w-0 place-items-center rounded-field bg-surface font-display text-3xl font-extrabold tabular transition-shadow duration-quick sm:w-12 ${
                        focused && i === Math.min(code.length, CODE_LENGTH - 1)
                          ? "ring-2 ring-inset ring-accent-text"
                          : ""
                      }`}
                    >
                      {code[i] ??
                        (focused && i === code.length ? (
                          <span className="code-caret h-7 w-0.5 rounded-full bg-accent-text" />
                        ) : (
                          ""
                        ))}
                    </span>
                  ))}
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
                    className="absolute inset-0 h-full w-full cursor-text rounded-field bg-transparent text-[16px] text-transparent caret-transparent focus-visible:outline-none"
                  />
                </div>
                <Button
                  type="submit"
                  size="xl"
                  className="min-w-28 shrink-0"
                  disabled={busy !== null}
                >
                  {busy === "join" ? <Spinner label="Recherche de la soirée" /> : "Entrer"}
                </Button>
              </div>
              <p
                id="code-error"
                role="alert"
                className="mt-3 min-h-6 text-sm font-semibold text-orange"
              >
                {error}
              </p>
            </form>

            <div className="mt-4 flex flex-wrap items-center gap-3 duo:mt-[clamp(0.25rem,2.6vh,1.5rem)] @[26rem]:flex-nowrap">
              <Button
                tone="light"
                size="lg"
                className="shrink-0"
                onClick={create}
                disabled={busy !== null}
              >
                {busy === "create" ? <Spinner label="Création de la soirée" /> : "Ouvrir une Scène"}
              </Button>
              <span className="text-sm text-muted">
                sur la TV ou l&apos;ordinateur qui diffuse la musique
              </span>
            </div>
          </section>

          <section aria-label="Démonstration de l'indice Unisson" className="relative">
            <div className="@container rounded-beat bg-raised p-6 [--beat-h:clamp(5.5rem,min(50cqw,30vh),12rem)] lg:p-10 duo:[--beat-h:clamp(5.5rem,min(50cqw,30vh),26rem)]">
              <div className="flex items-baseline justify-between">
                <p className="text-sm font-semibold text-muted">Indice Unisson</p>
                <p className="tabular text-sm text-muted">{BPM} BPM</p>
              </div>
              <p className="tabular font-display text-[clamp(3.5rem,min(30cqw,20vh),8rem)] duo:text-[length:clamp(3.5rem,min(34cqw,20vh,calc(var(--title-fit)*1.2)),16rem)] font-extrabold leading-none">
                {index}
              </p>
              <BeatRow
                items={items}
                phase={phase}
                maxHeight="var(--beat-h)"
                width="calc(var(--beat-h) / 5.6)"
                gap="calc(var(--beat-h) / 19)"
                className="mt-6"
                ariaLabel="Huit invités représentés par des ovals qui se calent peu à peu sur le même temps"
              />
              <div className="mt-4 flex justify-between text-sm text-muted">
                <span>
                  {unison > 0.9 ? "Tout le monde sur le même temps" : "Chacun son rythme…"}
                </span>
                <span>8 invités</span>
              </div>
            </div>
          </section>
        </div>
      </div>

      <footer className="safe-bottom flex flex-wrap items-center justify-between gap-2 border-t border-line py-5 text-sm text-muted">
        <span>
          On ne prétend pas que votre cœur suit le tempo : on mesure si vous bougez au même moment.
        </span>
      </footer>
    </main>
  );
}
