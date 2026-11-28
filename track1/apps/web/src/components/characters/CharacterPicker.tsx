"use client";

/**
 * Choix du personnage : le perso sélectionné danse en grand, les autres en vignettes (qui
 * dansent aussi). Sert à l'onboarding du téléphone et dans les réglages du profil.
 */
import { CharacterSprite } from "./CharacterSprite";
import { CHARACTERS, type CharacterId } from "./registry";

export function CharacterPicker({
  value,
  onChange,
  disabled = false,
  hero = true,
}: {
  value: CharacterId;
  onChange: (id: CharacterId) => void;
  disabled?: boolean;
  /** grand aperçu au-dessus des vignettes */
  hero?: boolean;
}) {
  const current = CHARACTERS.find((c) => c.id === value) ?? CHARACTERS[0]!;
  return (
    <div>
      {hero && (
        <div className="relative mx-auto flex h-[min(34vh,300px)] items-end justify-center">
          <div
            aria-hidden
            className="beat-halo absolute bottom-[6%] left-1/2 aspect-square h-[78%] -translate-x-1/2 rounded-full blur-2xl"
            style={{ background: `radial-gradient(closest-side, ${current.color}AA, transparent)` }}
          />
          <div
            aria-hidden
            className="absolute bottom-0 left-1/2 h-[7%] w-[46%] -translate-x-1/2 rounded-[50%] bg-black/45 blur-md"
          />
          <CharacterSprite
            key={current.id}
            def={current}
            title={`${current.name}, ${current.move}`}
            className="relative h-full"
          />
          <p className="absolute bottom-1 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-chip bg-black/60 px-3 py-1 text-sm font-semibold backdrop-blur">
            {current.name} · {current.move}
          </p>
        </div>
      )}
      <div
        role="radiogroup"
        aria-label="Personnage"
        className={`mt-4 grid ${CHARACTERS.length > 3 ? "gap-1.5" : "gap-3"}`}
        style={{ gridTemplateColumns: `repeat(${CHARACTERS.length}, minmax(0, 1fr))` }}
      >
        {CHARACTERS.map((c) => {
          const on = c.id === value;
          return (
            <button
              key={c.id}
              type="button"
              role="radio"
              aria-checked={on}
              disabled={disabled}
              onClick={() => onChange(c.id)}
              aria-label={`${c.name}, ${c.move}`}
              className={`relative flex flex-col items-center overflow-hidden rounded-card border-2 px-1 pb-2 pt-1.5 text-left transition-[border-color,transform] duration-quick active:scale-[0.97] ${
                on ? "border-white" : "border-transparent"
              }`}
              style={{
                background: `linear-gradient(180deg, ${c.color}40 0%, rgba(255,255,255,0.04) 75%)`,
              }}
            >
              <CharacterSprite def={c} className="h-24" />
              <span className="mt-1 font-display text-lg font-extrabold leading-none">
                {c.name}
              </span>
              <span className="mt-1 text-xs text-muted">{c.move}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
