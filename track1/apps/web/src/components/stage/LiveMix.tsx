"use client";

import { DRIVE_LAYERS, driveInput, driveMix } from "@/lib/audio/drive";
import { usePartyStore } from "@/store/party";

/**
 * Mix vivant : les trois couches du morceau que la salle ouvre en bougeant.
 * Acid = le mouvement (charte) ; une couche fermée reste visible, en creux.
 */
export function LiveMix() {
  const tick = usePartyStore((s) => s.tick);
  const mode = usePartyStore((s) => s.mode);
  const flags = usePartyStore((s) => s.party?.flags);
  if (!(flags?.live_mix ?? false)) return null;
  const mix = driveMix(driveInput(tick, mode ?? "party", flags));
  const full = mix !== null && mix.mid > 0.95 && mix.high > 0.95;
  return (
    <div
      className="mb-[1vh] flex items-end justify-end gap-[0.8vw]"
      role="img"
      aria-label={
        mix
          ? `Mix vivant : ${DRIVE_LAYERS.map((l) => `${l.label} ${Math.round(mix[l.key] * 100)} %`).join(", ")}`
          : "Mix vivant en pause : mix d'origine"
      }
    >
      <p className="pb-[0.2vh] text-right text-[1.5vh] font-semibold uppercase leading-tight tracking-[0.12em] text-muted">
        Mix vivant
        <br />
        <span className={full ? "text-acid" : "text-white"}>
          {mix === null ? "mix d'origine" : full ? "mix complet" : "bougez pour l'ouvrir"}
        </span>
      </p>
      {DRIVE_LAYERS.map((layer) => {
        const level = mix ? mix[layer.key] : 1;
        return (
          <div key={layer.key} className="flex flex-col items-center gap-[0.4vh]">
            <div className="relative h-[5vh] w-[1.6vh] overflow-hidden rounded-full bg-surface">
              <div
                className={`absolute inset-x-0 bottom-0 rounded-full transition-[height] duration-300 ease-out ${
                  mix ? "bg-acid" : "bg-muted"
                }`}
                style={{ height: `${Math.round(Math.max(0.08, level) * 100)}%` }}
              />
            </div>
            <span className="text-[1.2vh] font-semibold uppercase tracking-[0.08em] text-muted">
              {layer.label}
            </span>
          </div>
        );
      })}
    </div>
  );
}
