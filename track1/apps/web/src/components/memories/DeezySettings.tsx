"use client";

import { useEffect, useId, useState } from "react";
import { deezyColors } from "@/design/tokens";
import { guestStorage } from "@/lib/guestStorage";
import { memoriesApi, rememberDeezy } from "@/lib/memories";
import { BottomSheet } from "./BottomSheet";
import { DeezyTile, dnaOf } from "./parts";
import type { ProfileInfo } from "./types";

type Shape = "bulle" | "haricot" | "goutte";

const SHAPES: { id: Shape; label: string }[] = [
  { id: "bulle", label: "Bulle" },
  { id: "haricot", label: "Haricot" },
  { id: "goutte", label: "Goutte" },
];

/** Réglages du profil : prénom, silhouette et couleur de son Deezy (enregistrés à chaque choix). */
export function DeezySettings({
  open,
  onClose,
  profile,
  onSaved,
  notify,
}: {
  open: boolean;
  onClose: () => void;
  profile: ProfileInfo;
  onSaved: () => Promise<void> | void;
  notify: (message: string) => void;
}) {
  const current = dnaOf(profile);
  const [name, setName] = useState(profile.name);
  const [shape, setShape] = useState<Shape>(current.shape);
  const [primary, setPrimary] = useState(current.primary);
  const [saving, setSaving] = useState(false);
  const nameId = useId();

  useEffect(() => {
    if (!open) return;
    const dna = dnaOf(profile);
    setName(profile.name);
    setShape(dna.shape);
    setPrimary(dna.primary);
  }, [open, profile]);

  const save = async (next: { name: string; shape: Shape; primary: string }) => {
    const clean = next.name.trim() || profile.name;
    setSaving(true);
    try {
      await memoriesApi.saveDeezy({
        id: profile.id,
        name: clean,
        shape: next.shape,
        primary: next.primary,
      });
      rememberDeezy(profile.id, clean);
      const prev = guestStorage.profile();
      guestStorage.setProfile({
        ...prev,
        deezyId: profile.id,
        name: clean,
        shape: next.shape,
        primary: next.primary,
      });
      await onSaved();
      notify("Deezy enregistré");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Enregistrement impossible");
    } finally {
      setSaving(false);
    }
  };

  return (
    <BottomSheet open={open} onClose={onClose} label="Réglages de mon Deezy" height="auto">
      <div className="overflow-y-auto overscroll-contain px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-2">
        <div className="flex items-center gap-4">
          <DeezyTile
            person={{ name, dna: { ...profile.dna, shape, primary } }}
            className="h-20 w-20 shrink-0 rounded-[24px]"
          />
          <div className="min-w-0">
            <h2 className="truncate text-2xl font-extrabold leading-none">Mon Deezy</h2>
            <p className="tabular mt-2 text-sm text-muted">
              Niveau {profile.level} · {profile.xp} XP · {profile.parties}{" "}
              {profile.parties > 1 ? "soirées" : "soirée"}
            </p>
          </div>
        </div>

        <form
          className="mt-6"
          onSubmit={(e) => {
            e.preventDefault();
            void save({ name, shape, primary });
          }}
        >
          <label htmlFor={nameId} className="text-sm font-semibold">
            Prénom
          </label>
          <div className="mt-2 flex gap-2">
            <input
              id={nameId}
              type="text"
              value={name}
              maxLength={24}
              autoComplete="given-name"
              onChange={(e) => setName(e.target.value)}
              className="h-12 min-w-0 flex-1 rounded-field border-2 border-transparent bg-white/[0.08] px-4 text-base font-medium text-white transition-colors duration-quick focus:border-accent-text focus-visible:outline-none"
            />
            <button
              type="submit"
              disabled={saving || !name.trim() || name.trim() === profile.name}
              className="h-12 rounded-field bg-white px-5 text-sm font-bold text-black transition-transform duration-quick enabled:active:scale-[0.97] disabled:opacity-40"
            >
              OK
            </button>
          </div>
        </form>

        <p className="mt-6 text-sm font-semibold">Silhouette</p>
        <div className="mt-2 grid grid-cols-3 gap-2" role="radiogroup" aria-label="Silhouette">
          {SHAPES.map((s) => (
            <button
              key={s.id}
              type="button"
              role="radio"
              aria-checked={shape === s.id}
              disabled={saving}
              onClick={() => {
                setShape(s.id);
                void save({ name, shape: s.id, primary });
              }}
              className={`h-11 rounded-full text-sm font-bold transition-colors duration-quick ${
                shape === s.id
                  ? "bg-white text-black"
                  : "bg-white/[0.08] text-white hover:bg-white/[0.14]"
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>

        <p className="mt-6 text-sm font-semibold">Couleur</p>
        <div className="mt-2 flex flex-wrap gap-3" role="radiogroup" aria-label="Couleur">
          {deezyColors.map((c) => {
            const on = primary.toLowerCase() === c.toLowerCase();
            return (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={on}
                aria-label={`Couleur ${c}`}
                disabled={saving}
                onClick={() => {
                  setPrimary(c);
                  void save({ name, shape, primary: c });
                }}
                className={`h-10 w-10 rounded-full transition-transform duration-quick enabled:active:scale-90 ${
                  on ? "outline outline-2 outline-offset-2 outline-white" : ""
                }`}
                style={{ background: c }}
              />
            );
          })}
        </div>
      </div>
    </BottomSheet>
  );
}
