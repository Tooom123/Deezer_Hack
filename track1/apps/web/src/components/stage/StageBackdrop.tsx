"use client";

/**
 * Le décor disco de la Scène, derrière les danseurs (3D comme 2D), calé sur le tempo :
 * - nuit noire avec des nappes de couleur arc-en-ciel qui changent à chaque mesure ;
 * - une boule à facettes en haut, qui tourne et projette ses reflets sur toute la salle ;
 * - un grand anneau néon derrière la piste : il bat sur chaque temps et lance une onde ;
 * - des faisceaux de projecteurs colorés qui balaient la salle.
 * Plus la salle danse (`tick.u`), plus la boule tourne vite et plus tout s'allume.
 */
import { useEffect, useMemo, useRef } from "react";
import { beatNow } from "@/lib/usePhase";
import { usePartyStore } from "@/store/party";

/** couleurs disco (années 70) : une nappe change de teinte à chaque mesure */
const DISCO = [
  "#FF3D5A",
  "#FF8A00",
  "#FFD21F",
  "#2FD47A",
  "#22C3FF",
  "#5C7CFF",
  "#C04DFF",
  "#FF4FB8",
];

/** reflets de la boule à facettes : positions fixes sur une grande sphère qui tourne */
function useSpecks(n: number) {
  return useMemo(
    () =>
      Array.from({ length: n }, (_, i) => {
        const golden = i * 2.39996;
        const y = 1 - (i / (n - 1)) * 1.6; // pas tout en bas : la piste reste lisible
        const r = Math.sqrt(Math.max(0, 1 - y * y));
        return {
          lon: golden % (Math.PI * 2),
          lat: Math.asin(Math.max(-1, Math.min(1, y))),
          r,
          size: 0.35 + ((i * 7) % 10) / 14,
          color: DISCO[i % DISCO.length]!,
        };
      }),
    [n],
  );
}

export function StageBackdrop({
  reduced,
  ball = true,
}: {
  reduced: boolean;
  /** boule à facettes et anneau néon (retirés de l'accueil de la Scène) */
  ball?: boolean;
}) {
  const root = useRef<HTMLDivElement>(null);
  const specksRef = useRef<HTMLDivElement>(null);
  const specks = useSpecks(90);

  useEffect(() => {
    const el = root.current;
    const dots = Array.from(specksRef.current?.children ?? []) as HTMLElement[];
    if (!el) return;
    let raf = 0;
    let heat = 0;
    let spin = 0;
    let last = performance.now();
    const loop = (t: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.1, (t - last) / 1000);
      if (dt < 1 / 50) return;
      last = t;
      const u = (usePartyStore.getState().tick?.u ?? 0) / 100;
      heat += (u - heat) * Math.min(1, dt * 1.5);
      const b = reduced ? { beats: 0, phase: 0.6 } : beatNow();
      const pulse = reduced ? 0 : Math.exp(-b.phase * 4.5);
      const bar = Math.floor(b.beats / 4);
      spin += reduced ? 0 : dt * (0.12 + 0.35 * heat);
      el.style.setProperty("--pulse", pulse.toFixed(3));
      el.style.setProperty("--heat", heat.toFixed(3));
      el.style.setProperty("--phase", b.phase.toFixed(3));
      el.style.setProperty("--c1", DISCO[(bar * 3) % DISCO.length]!);
      el.style.setProperty("--c2", DISCO[(bar * 3 + 3) % DISCO.length]!);
      el.style.setProperty("--c3", DISCO[(bar * 3 + 5) % DISCO.length]!);
      el.style.setProperty("--sweep", `${Math.sin(t / 2400) * 28}deg`);
      // reflets : projection d'une sphère qui tourne (seuls ceux de face sont visibles)
      for (let i = 0; i < dots.length; i++) {
        const s = specks[i]!;
        const lon = s.lon + spin;
        const z = Math.cos(lon) * Math.cos(s.lat);
        const d = dots[i]!;
        if (z < 0.05) {
          d.style.opacity = "0";
          continue;
        }
        const x = 50 + 62 * Math.sin(lon) * Math.cos(s.lat);
        const y = 34 - 58 * Math.sin(s.lat);
        const twinkle = 0.55 + 0.45 * Math.sin(t / 180 + i * 1.7);
        d.style.transform = `translate(${x.toFixed(2)}vw, ${y.toFixed(2)}vh) scale(${(s.size * (0.6 + z)).toFixed(2)})`;
        d.style.opacity = (z * twinkle * (0.35 + 0.65 * heat + 0.3 * pulse)).toFixed(2);
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [reduced, specks]);

  return (
    <div ref={root} aria-hidden className="disco">
      <div className="disco-night" />
      <div className="disco-wash" />
      <div className="disco-beams">
        <span style={{ ["--a" as string]: "-38deg", ["--col" as string]: "var(--c1)" }} />
        <span style={{ ["--a" as string]: "-14deg", ["--col" as string]: "var(--c2)" }} />
        <span style={{ ["--a" as string]: "14deg", ["--col" as string]: "var(--c3)" }} />
        <span style={{ ["--a" as string]: "38deg", ["--col" as string]: "var(--c1)" }} />
      </div>
      {ball && (
        <div className="disco-ring">
          <span className="disco-ring-wave" />
          <span className="disco-ring-wave disco-ring-wave-late" />
        </div>
      )}
      <div ref={specksRef} className="disco-specks">
        {specks.map((s, i) => (
          <span key={i} style={{ background: s.color, boxShadow: `0 0 1.4vh ${s.color}` }} />
        ))}
      </div>
      {ball && (
        <div className="disco-ball">
          <span className="disco-ball-string" />
          <span className="disco-ball-sphere" />
        </div>
      )}
    </div>
  );
}
