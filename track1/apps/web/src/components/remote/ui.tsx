"use client";

import type { ReactNode } from "react";
import { usePartyStore } from "@/store/party";

export const fieldBase =
  "min-w-0 flex-1 rounded-field border-2 border-transparent bg-surface px-4 text-base font-medium text-text transition-colors duration-quick placeholder:text-muted focus:border-accent-text focus-visible:outline-none";
export const fieldClass = `h-14 ${fieldBase}`;
export const glass = "bg-white/[0.08] ring-1 ring-inset ring-white/10";
const glassControl = `flex items-center justify-center gap-2 rounded-full font-semibold text-text transition-[background-color,transform] duration-base ease-out hover:bg-white/[0.14] active:scale-[0.98] ${glass}`;
/** bouton secondaire translucide (moment photo, liens du Space) */
export const glassButton = `h-11 px-4 text-sm ${glassControl}`;
export const glassChip = `h-9 px-3 text-xs ${glassControl}`;

/** Gabarit d'écran de la Télécommande : contenu en haut, action principale dans la zone du pouce. */
export function RemoteFrame({
  step,
  total,
  children,
  action,
  onBack,
  backdrop,
  overlay,
  className = "",
  footer,
  corner = false,
}: {
  step?: number;
  total?: number;
  code: string;
  children: ReactNode;
  action?: ReactNode;
  onBack?: () => void;
  backdrop?: ReactNode;
  overlay?: ReactNode;
  className?: string;
  /** barre du bas, toujours visible (Space de la soirée, photo, mon perso) */
  footer?: ReactNode;
  /** pas de bandeau : « Deezy » et le nom de la soirée dans les angles (plus de hauteur) */
  corner?: boolean;
}) {
  return (
    <main
      className={`theme-night relative isolate mx-auto flex h-dvh w-full max-w-md flex-col overflow-hidden px-4 pt-[max(0.5rem,env(safe-area-inset-top))] ${className}`}
    >
      <div
        aria-hidden
        className="pointer-events-none fixed inset-x-0 top-0 -z-10 h-lvh overflow-hidden bg-bg bg-[radial-gradient(100%_55%_at_50%_0%,var(--color-purple-900),transparent)]"
      >
        {backdrop}
      </div>
      {corner && <CornerBrand />}
      <header
        className={`relative h-12 shrink-0 items-center justify-center ${corner ? "hidden" : "flex"}`}
      >
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            aria-label="Étape précédente"
            className="absolute -left-2 top-1 grid h-10 w-10 place-items-center rounded-full transition-colors duration-quick hover:bg-surface"
          >
            <svg
              viewBox="0 0 24 24"
              width="24"
              height="24"
              aria-hidden
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M15 5l-7 7 7 7" />
            </svg>
          </button>
        )}
        {step != null && total ? (
          <ol className="flex items-end gap-1.5" aria-label={`Étape ${step} sur ${total}`}>
            {Array.from({ length: total }, (_, i) => (
              <li
                key={i}
                aria-current={i + 1 === step ? "step" : undefined}
                className={`beat-oval w-2.5 transition-all duration-enter ease-out-quart ${
                  i + 1 < step ? "h-4 bg-purple" : i + 1 === step ? "h-6 bg-text" : "h-4 bg-surface"
                }`}
              />
            ))}
          </ol>
        ) : (
          <span className="font-display text-xl font-extrabold">Deezy</span>
        )}
      </header>
      <div className="rise-in flex min-h-0 flex-1 flex-col overflow-hidden pb-3 pt-3">
        {children}
      </div>
      {action && <div className="safe-bottom shrink-0 pt-2">{action}</div>}
      {footer && <div className="safe-bottom -mx-4 shrink-0 px-4 pt-1">{footer}</div>}
      {overlay}
      <div
        aria-hidden
        className="grain pointer-events-none fixed inset-x-0 top-0 z-50 h-lvh opacity-20 mix-blend-overlay"
      />
    </main>
  );
}

/** « Deezy » en haut à gauche, le nom de la soirée en haut à droite, par-dessus le contenu. */
function CornerBrand() {
  const title = usePartyStore((s) => s.party?.title);
  return (
    <div className="pointer-events-none absolute inset-x-4 top-[max(0.75rem,env(safe-area-inset-top))] z-20 flex items-baseline justify-between gap-3">
      <span className="font-display text-2xl font-extrabold leading-none">Deezy</span>
      {title && (
        <span className="truncate font-display text-sm font-extrabold text-purple-200">
          {title}
        </span>
      )}
    </div>
  );
}

export function StepTitle({ children }: { children: ReactNode }) {
  return <h1 className="text-4xl font-extrabold leading-none">{children}</h1>;
}

export function haptic(ms = 12): void {
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* pas de vibreur */
  }
}

export function MicButton({
  listening,
  onClick,
  label,
}: {
  listening: boolean;
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={listening}
      aria-label={label}
      className={`grid h-12 w-12 shrink-0 place-items-center rounded-full transition-colors duration-quick ${
        listening ? "bg-teal text-black" : "bg-surface text-text hover:bg-line"
      }`}
    >
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden fill="currentColor">
        <rect x="8" y="2" width="8" height="13" rx="4" />
        <path
          d="M5 11a7 7 0 0 0 14 0"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <path d="M12 18v4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      </svg>
    </button>
  );
}
