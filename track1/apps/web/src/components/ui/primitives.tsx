"use client";

import Link from "next/link";
import type { ButtonHTMLAttributes, ReactNode } from "react";

type Tone = "purple" | "ghost" | "light" | "acid" | "danger";

const tones: Record<Tone, string> = {
  purple: "bg-purple text-white hover:bg-accent-hover disabled:bg-surface disabled:text-muted",
  ghost: "border border-edge bg-transparent text-text hover:bg-surface",
  light: "bg-white text-black hover:bg-purple-100",
  acid: "bg-acid text-black hover:brightness-95",
  danger: "border border-orange/60 bg-transparent text-orange hover:bg-orange/10",
};

const sizes = {
  md: "h-11 rounded-button px-5 text-sm",
  lg: "h-12 rounded-field px-8 text-base",
  xl: "h-14 rounded-field px-8 text-base",
} as const;

const control =
  "inline-flex select-none items-center justify-center gap-2 font-text font-bold transition-[background-color,border-color,color,filter,transform] duration-base ease-out";

export function Button({
  tone = "purple",
  size = "md",
  className = "",
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: Tone; size?: keyof typeof sizes }) {
  return (
    <button
      {...rest}
      className={`${control} enabled:active:scale-[0.98] ${tones[tone]} ${sizes[size]} ${className}`}
    >
      {children}
    </button>
  );
}

export function LinkButton({
  href,
  tone = "purple",
  size = "md",
  className = "",
  children,
}: {
  href: string;
  tone?: Tone;
  size?: keyof typeof sizes;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      className={`${control} active:scale-[0.98] ${tones[tone]} ${sizes[size]} ${className}`}
    >
      {children}
    </Link>
  );
}

/** Signature imposée par la charte : jamais le logo Deezer. */
export function Signature({
  className = "",
  light = false,
}: {
  className?: string;
  light?: boolean;
}) {
  return (
    <p className={`text-sm font-medium ${light ? "text-[#656367]" : "text-muted"} ${className}`}>
      <span
        className={`font-display text-base font-extrabold ${light ? "text-[#0F0D13]" : "text-text"}`}
      >
        Deezy
      </span>{" "}
      — imaginé pour Deezer
    </p>
  );
}

export function Wordmark({ className = "" }: { className?: string }) {
  return <span className={`font-display font-extrabold ${className}`}>Deezy</span>;
}

export function Spinner({ label = "Chargement" }: { label?: string }) {
  return (
    <span
      role="status"
      aria-live="polite"
      className="inline-flex items-end gap-1"
      aria-label={label}
    >
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="beat-oval block h-5 w-2.5 origin-bottom bg-current motion-safe:animate-[beat-pulse_600ms_ease-in-out_infinite_alternate]"
          style={{ animationDelay: `${i * 120}ms` }}
        />
      ))}
    </span>
  );
}
