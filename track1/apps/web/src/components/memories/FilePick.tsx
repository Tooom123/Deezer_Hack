"use client";

import type { CSSProperties, ReactNode } from "react";

/**
 * Bouton qui ouvre l'appareil photo (`capture`) ou la galerie du téléphone.
 * Le champ fichier natif marche sans permission ni HTTPS, y compris sur iPhone.
 */
export function FilePick({
  capture = false,
  onPick,
  label,
  className = "",
  style,
  children,
}: {
  capture?: boolean;
  onPick: (file: File) => void;
  label: string;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}) {
  return (
    <label
      style={style}
      className={`cursor-pointer has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-white ${className}`}
    >
      <span className="sr-only">{label}</span>
      {children}
      <input
        type="file"
        accept="image/*"
        capture={capture ? "environment" : undefined}
        className="sr-only"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) onPick(file);
        }}
      />
    </label>
  );
}
