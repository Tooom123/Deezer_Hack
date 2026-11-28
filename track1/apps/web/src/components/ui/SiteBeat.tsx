"use client";

/**
 * Le tempo sur tout le site. Une seule boucle écrit l'horloge de tempo de la soirée en
 * variables CSS sur <html> :
 *   --beat  impulsion 0..1 à chaque temps (décroissance rapide)
 *   --bar   avancée dans la mesure 0..1
 * Sans titre en cours, 120 BPM. Les classes `beat-*` de globals.css s'en servent : rien ne
 * bouge en `prefers-reduced-motion`. Le fond commun (halos violets qui respirent sur le
 * temps) est posé ici, derrière toutes les pages.
 */
import { useEffect } from "react";
import { beatNow } from "@/lib/usePhase";

export function SiteBeat() {
  useEffect(() => {
    const root = document.documentElement;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    let raf = 0;
    let last = 0;
    const loop = (t: number) => {
      raf = requestAnimationFrame(loop);
      if (t - last < 1000 / 40) return; // 40 images/s suffisent pour une impulsion
      last = t;
      if (mq.matches || document.hidden) {
        root.style.setProperty("--beat", "0");
        return;
      }
      const b = beatNow();
      root.style.setProperty("--beat", Math.exp(-b.phase * 5).toFixed(3));
      root.style.setProperty("--bar", ((((b.beats % 4) + 4) % 4) / 4).toFixed(3));
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <div aria-hidden className="site-backdrop">
      <span className="site-glow site-glow-a" />
      <span className="site-glow site-glow-b" />
      <span className="site-glow site-glow-c" />
    </div>
  );
}
