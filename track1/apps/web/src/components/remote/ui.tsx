"use client";

import type { ReactNode } from "react";

export const fieldBase =
  "min-w-0 flex-1 rounded-field border-2 border-transparent bg-surface px-4 text-base font-medium text-text transition-colors duration-quick placeholder:text-muted focus:border-accent-text focus-visible:outline-none";
export const fieldClass = `h-14 ${fieldBase}`;
/** bouton secondaire translucide (moment photo, liens du Space) */
export const glassButton =
  "flex h-12 items-center justify-center gap-2 rounded-field border border-white/15 bg-white/10 px-4 text-sm font-semibold text-text backdrop-blur transition-colors duration-quick hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-text";

/** Gabarit d'écran de la Télécommande : contenu en haut, action principale dans la zone du pouce. */
export function RemoteFrame({
  step,
  total,
  code,
  children,
  action,
  onBack,
}: {
  step?: number;
  total?: number;
  code: string;
  children: ReactNode;
  action?: ReactNode;
  onBack?: () => void;
}) {
  return (
    <main className="theme-night mx-auto flex min-h-dvh w-full max-w-md flex-col px-4 pt-[max(0.5rem,env(safe-area-inset-top))]">
      <header className="flex h-12 items-center gap-3">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            aria-label="Étape précédente"
            className="-ml-2 grid h-10 w-10 place-items-center rounded-full transition-colors duration-quick hover:bg-surface"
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
        <p className="tabular ml-auto rounded-tag bg-surface px-2 py-1 text-sm font-semibold">
          <span className="font-medium text-muted">Soirée</span> {code}
        </p>
      </header>
      <div className="rise-in flex flex-1 flex-col pb-4 pt-4">{children}</div>
      {action && (
        <div className="safe-bottom sticky bottom-0 -mx-4 bg-gradient-to-t from-bg via-bg to-transparent px-4 pt-6">
          {action}
        </div>
      )}
    </main>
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
