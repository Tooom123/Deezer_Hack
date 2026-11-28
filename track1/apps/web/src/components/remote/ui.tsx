"use client";

import type { ReactNode } from "react";

/** Gabarit d'écran de la Télécommande : contenu en haut, action principale dans la zone du pouce. */
export function RemoteFrame({
  step,
  total,
  code,
  children,
  action,
}: {
  step?: number;
  total?: number;
  code: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <main className="theme-night mx-auto flex min-h-dvh w-full max-w-md flex-col px-5 pt-[max(1.25rem,env(safe-area-inset-top))]">
      <header className="flex h-10 items-center justify-between">
        {step != null && total ? (
          <ol className="flex items-end gap-1.5" aria-label={`Étape ${step} sur ${total}`}>
            {Array.from({ length: total }, (_, i) => (
              <li
                key={i}
                aria-current={i + 1 === step ? "step" : undefined}
                className={`beat-oval w-2.5 transition-all duration-enter ${
                  i + 1 < step
                    ? "h-4 bg-purple"
                    : i + 1 === step
                      ? "h-6 bg-white"
                      : "h-4 bg-surface"
                }`}
              />
            ))}
          </ol>
        ) : (
          <span className="font-display text-lg font-extrabold">Deezy</span>
        )}
        <span className="tabular rounded-full bg-surface px-3 py-1 text-sm font-bold tracking-[0.08em]">
          {code}
        </span>
      </header>
      <div className="warp-in flex flex-1 flex-col pb-4 pt-6">{children}</div>
      {action && (
        <div className="safe-bottom sticky bottom-0 -mx-5 bg-gradient-to-t from-black via-black to-black/0 px-5 pt-6">
          {action}
        </div>
      )}
    </main>
  );
}

export function StepTitle({ kicker, children }: { kicker?: string; children: ReactNode }) {
  return (
    <div>
      {kicker && (
        <p className="font-display text-sm font-bold uppercase tracking-[0.12em] text-acid">
          {kicker}
        </p>
      )}
      <h1 className="mt-2 text-[2.4rem] font-extrabold leading-[0.95]">{children}</h1>
    </div>
  );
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
      className={`beat-oval grid h-16 w-12 shrink-0 place-items-center transition-colors ${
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
