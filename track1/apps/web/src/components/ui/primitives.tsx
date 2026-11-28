"use client";

import Link from "next/link";
import type { ButtonHTMLAttributes, ReactNode } from "react";

type Tone = "purple" | "ghost" | "light" | "acid" | "danger";

const tones: Record<Tone, string> = {
  purple: "bg-purple text-white hover:bg-purple-700 disabled:bg-purple-900 disabled:text-white/50",
  ghost: "bg-transparent text-text ring-2 ring-inset ring-line hover:ring-purple-200",
  light: "bg-white text-black hover:bg-purple-100",
  acid: "bg-acid text-black hover:brightness-95",
  danger: "bg-transparent text-orange ring-2 ring-inset ring-orange/60 hover:bg-orange/10",
};

const sizes = {
  md: "h-12 px-6 text-base",
  lg: "h-16 px-8 text-lg",
  xl: "h-20 px-10 text-xl",
} as const;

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
      className={`inline-flex select-none items-center justify-center gap-2 rounded-full font-display font-bold transition-[background,box-shadow,filter] duration-quick ${tones[tone]} ${sizes[size]} ${className}`}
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
      className={`inline-flex select-none items-center justify-center gap-2 rounded-full font-display font-bold transition-[background,box-shadow] duration-quick ${tones[tone]} ${sizes[size]} ${className}`}
    >
      {children}
    </Link>
  );
}

export function Chip({
  active,
  children,
  onClick,
  disabled,
  tone = "purple",
}: {
  active?: boolean;
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  tone?: "purple" | "orange";
}) {
  const on = tone === "orange" ? "bg-orange text-black" : "bg-purple text-white";
  return (
    <button
      type="button"
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-[15px] font-semibold transition-colors duration-quick ${
        active ? on : "bg-surface text-text hover:bg-line"
      } disabled:opacity-40`}
    >
      {children}
    </button>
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
    <p
      className={`font-display text-sm font-semibold tracking-tight ${
        light ? "text-[#5A5566]" : "text-muted"
      } ${className}`}
    >
      <span className={light ? "text-[#121016]" : "text-text"}>Deezy</span> — imaginé pour Deezer
    </p>
  );
}

export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <span className={`font-display font-extrabold tracking-[-0.04em] ${className}`}>Deezy</span>
  );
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
          className="beat-oval block h-5 w-2.5 bg-purple motion-safe:animate-[warp-in_700ms_ease-in-out_infinite_alternate]"
          style={{ animationDelay: `${i * 120}ms` }}
        />
      ))}
    </span>
  );
}
