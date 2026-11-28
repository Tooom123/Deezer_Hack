"use client";

/**
 * Le décor de la Scène, derrière les danseurs (3D comme 2D), entièrement calé sur le tempo :
 * - ciel violet profond (couleurs Deezer) et un disque-vinyle sur l'horizon, qui bat ;
 * - faisceaux de lumière qui tournent lentement derrière le disque ;
 * - égaliseur sur l'horizon (vrai spectre en mode extraits, temps + énergie avec le SDK) ;
 * - piste néon en perspective dont les lignes défilent vers la salle, une ligne par temps.
 * Plus la salle danse (`tick.u`), plus tout s'allume. Rien ne bouge en mouvement réduit.
 */
import { useEffect, useRef } from "react";
import { stagePlayer } from "@/lib/audio/useStagePlayer";
import { beatNow } from "@/lib/usePhase";
import { usePartyStore } from "@/store/party";

const BARS = 48;

export function StageBackdrop({ reduced }: { reduced: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  const eq = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = root.current;
    const bars = Array.from(eq.current?.children ?? []) as HTMLElement[];
    if (!el) return;
    const freq = new Uint8Array(256);
    let raf = 0;
    let heat = 0;
    let last = 0;
    const loop = (t: number) => {
      raf = requestAnimationFrame(loop);
      if (t - last < 1000 / 50) return;
      const dt = Math.min(0.1, (t - last) / 1000);
      last = t;
      const s = usePartyStore.getState();
      const u = (s.tick?.u ?? 0) / 100;
      heat += (u - heat) * Math.min(1, dt * 1.5);
      const b = reduced ? { beats: 0, phase: 0.6 } : beatNow();
      const pulse = reduced ? 0 : Math.exp(-b.phase * 4.5);
      el.style.setProperty("--pulse", pulse.toFixed(3));
      el.style.setProperty("--heat", heat.toFixed(3));
      // lignes de la piste : avancent d'un cran par temps
      el.style.setProperty("--floor", (((b.beats % 1) + 1) % 1).toFixed(3));
      el.style.setProperty("--spin", `${((t / 1000) * (reduced ? 0 : 4 + 10 * heat)) % 360}deg`);
      const p = stagePlayer();
      const analyser = p && "analyser" in p ? (p.analyser as AnalyserNode | undefined) : undefined;
      if (analyser) analyser.getByteFrequencyData(freq);
      const per = Object.values(s.tick?.perGuest ?? {});
      const mid = (BARS - 1) / 2;
      for (let i = 0; i < bars.length; i++) {
        const d = Math.abs(i - mid) / mid; // 0 au centre, 1 aux bords
        let v: number;
        if (analyser) {
          v = (freq[2 + Math.round(d * 90)] ?? 0) / 255;
        } else {
          const g = per.length ? per[i % per.length] : undefined;
          const wob = 0.5 + 0.5 * Math.sin(i * 1.9 + b.beats * Math.PI * 0.5);
          v = 0.18 + 0.32 * (g?.energy ?? 0.4) * wob + 0.5 * pulse * (1 - d * 0.6);
        }
        bars[i]!.style.scale =
          `1 ${(0.08 + 0.92 * Math.min(1, v) * (0.55 + 0.45 * heat)).toFixed(3)}`;
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [reduced]);

  return (
    <div ref={root} aria-hidden className="stage-backdrop">
      <div className="stage-sky" />
      <div className="stage-rays" />
      <div className="stage-disc">
        <div className="stage-disc-grooves" />
        <div className="stage-disc-label" />
      </div>
      <div ref={eq} className="stage-eq">
        {Array.from({ length: BARS }, (_, i) => (
          <span key={i} />
        ))}
      </div>
      <div className="stage-horizon" />
      <div className="stage-floor">
        <div className="stage-floor-grid" />
      </div>
      <div className="stage-haze" />
    </div>
  );
}
