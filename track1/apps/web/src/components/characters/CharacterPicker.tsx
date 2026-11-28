"use client";

/**
 * Choix du personnage : le perso sélectionné danse en grand, les autres en vignettes (qui
 * dansent aussi). Prend la hauteur disponible (pas de défilement sur le téléphone).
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
  const many = CHARACTERS.length > 3;
  return (
    <div className={hero ? "flex min-h-0 flex-1 flex-col" : ""}>
      {hero && (
        <>
          <div className="relative flex min-h-[9rem] flex-1 items-end justify-center pt-4">
            <div
              aria-hidden
              className="beat-halo absolute bottom-[4%] left-1/2 aspect-square h-[80%] -translate-x-1/2 rounded-full blur-2xl"
              style={{
                background: `radial-gradient(closest-side, ${current.color}AA, transparent)`,
              }}
            />
            <div
              aria-hidden
              className="absolute bottom-0 left-1/2 h-[6%] w-[44%] -translate-x-1/2 rounded-[50%] bg-black/45 blur-md"
            />
            <CharacterSprite
              key={current.id}
              def={current}
              title={`${current.name}, ${current.move}`}
              className="relative h-full max-h-[300px]"
            />
          </div>
          <p className="mt-2 text-center text-sm font-semibold">
            {current.name} <span className="text-muted">· {current.move}</span>
          </p>
        </>
      )}
      <div
        role="radiogroup"
        aria-label="Personnage"
        className={`mt-3 grid shrink-0 ${many ? "gap-1.5" : "gap-3"}`}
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
              aria-label={`${c.name}, ${c.move}`}
              disabled={disabled}
              onClick={() => onChange(c.id)}
              className={`relative flex flex-col items-center overflow-hidden rounded-card border-2 px-1 pb-2 pt-1.5 transition-[border-color,transform] duration-quick active:scale-[0.97] ${
                on ? "border-white" : "border-transparent"
              }`}
              style={{
                background: `linear-gradient(180deg, ${c.color}40 0%, rgba(255,255,255,0.04) 75%)`,
              }}
            >
              <CharacterSprite def={c} groove={0.6} className={many ? "h-14" : "h-24"} />
              <span className="mt-1 font-display text-sm font-extrabold leading-none">
                {c.name}
              </span>
              {!many && <span className="mt-1 text-xs text-muted">{c.move}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
