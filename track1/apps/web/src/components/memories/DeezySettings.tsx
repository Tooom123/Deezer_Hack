"use client";

import { useEffect, useId, useState } from "react";
import { CharacterPicker } from "@/components/characters/CharacterPicker";
import { characterOf, type CharacterId } from "@/components/characters/registry";
import { guestStorage } from "@/lib/guestStorage";
import { memoriesApi, rememberDeezy } from "@/lib/memories";
import { BottomSheet } from "./BottomSheet";
import { DeezyTile, dnaOf } from "./parts";
import type { ProfileInfo } from "./types";

type Shape = "bulle" | "haricot" | "goutte";

/** Réglages du profil : prénom et personnage (enregistrés à chaque choix). */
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
  const [character, setCharacter] = useState<CharacterId>(characterOf(current).id);
  const [saving, setSaving] = useState(false);
  const nameId = useId();

  useEffect(() => {
    if (!open) return;
    const dna = dnaOf(profile);
    setName(profile.name);
    setShape(dna.shape);
    setPrimary(dna.primary);
    setCharacter(characterOf(dna).id);
  }, [open, profile]);

  const save = async (next: {
    name: string;
    shape: Shape;
    primary: string;
    character: CharacterId;
  }) => {
    const clean = next.name.trim() || profile.name;
    setSaving(true);
    try {
      await memoriesApi.saveDeezy({
        id: profile.id,
        name: clean,
        shape: next.shape,
        primary: next.primary,
        character: next.character,
      });
      rememberDeezy(profile.id, clean);
      const prev = guestStorage.profile();
      guestStorage.setProfile({
        ...prev,
        deezyId: profile.id,
        name: clean,
        shape: next.shape,
        primary: next.primary,
        character: next.character,
      });
      await onSaved();
      notify("Perso enregistré");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Enregistrement impossible");
    } finally {
      setSaving(false);
    }
  };

  return (
    <BottomSheet open={open} onClose={onClose} label="Réglages de mon perso" height="auto">
      <div className="overflow-y-auto overscroll-contain px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-2">
        <div className="flex items-center gap-4">
          <DeezyTile
            person={{ name, dna: { ...profile.dna, shape, primary, character } }}
            className="h-20 w-20 shrink-0 rounded-[24px]"
          />
          <div className="min-w-0">
            <h2 className="truncate text-2xl font-extrabold leading-none">Mon perso</h2>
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
            void save({ name, shape, primary, character });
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

        <p className="mt-6 text-sm font-semibold">Personnage</p>
        <div className="mt-1">
          <CharacterPicker
            hero={false}
            value={character}
            disabled={saving}
            onChange={(id) => {
              setCharacter(id);
              void save({ name, shape, primary, character: id });
            }}
          />
        </div>
      </div>
    </BottomSheet>
  );
}
