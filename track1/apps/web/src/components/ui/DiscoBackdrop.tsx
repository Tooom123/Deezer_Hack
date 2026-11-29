"use client";

/**
 * Fond disco de l'accueil, dans la veine de la piste de la Scène (stage/DanceFloor.tsx) :
 * dalles LED en perspective, aux couleurs disco, qui changent de motif à chaque temps
 * (damier, anneau, balayage, paillettes), projecteurs et boule à facettes. Le tempo vient de
 * l'horloge du site (lib/usePhase) ; rien ne bouge en `prefers-reduced-motion`.
 */
import { useEffect, useRef } from "react";
import { beatNow } from "@/lib/usePhase";

const COLS = 12;
const ROWS = 7;
const DISCO = ["#FF4FB8", "#22C3FF", "#FF8A00", "#C04DFF", "#FCFF60", "#36F1A4"];

const hash = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

/** motif du temps `beat` : la dalle (c, r) est-elle allumée ? */
function lit(c: number, r: number, beat: number): boolean {
  const k = ((beat % 4) + 4) % 4;
  const pattern = Math.floor(beat / 4) % 4;
  if (pattern === 0) return (c + r + beat) % 2 === 0; // damier qui alterne
  if (pattern === 1) {
    const d = Math.hypot(c - (COLS - 1) / 2, (r - (ROWS - 1) / 2) * 1.6);
    return Math.abs(d - k * 1.8) < 1.1; // anneau qui s'élargit
  }
  if (pattern === 2) return c % 4 === k || (COLS - 1 - c) % 4 === k; // balayage
  return hash(c * 31 + r * 7 + beat * 13) > 0.55; // paillettes
}

export function DiscoBackdrop({ floor = true }: { floor?: boolean }) {
  const tiles = useRef<(HTMLSpanElement | null)[]>([]);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    let raf = 0;
    let last = -1;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const beat = mq.matches ? 0 : Math.floor(beatNow().beats);
      if (beat === last) return;
      last = beat;
      tiles.current.forEach((el, i) => {
        if (!el) return;
        const on = lit(i % COLS, Math.floor(i / COLS), beat);
        el.style.opacity = on ? "1" : "0.16";
      });
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <div aria-hidden className="disco-backdrop">
      <div className="disco-beams">
        <span style={{ ["--c" as string]: "#FF4FB8", ["--r" as string]: "-24deg" }} />
        <span style={{ ["--c" as string]: "#22C3FF", ["--r" as string]: "18deg" }} />
        <span style={{ ["--c" as string]: "#C04DFF", ["--r" as string]: "-6deg" }} />
        <span style={{ ["--c" as string]: "#FF8A00", ["--r" as string]: "30deg" }} />
      </div>
      {floor && <div className="disco-ball-home" />}
      {floor && (
        <div className="disco-floor-wrap">
          <div className="disco-floor" style={{ gridTemplateColumns: `repeat(${COLS}, 1fr)` }}>
            {Array.from({ length: COLS * ROWS }, (_, i) => (
              <span
                key={i}
                ref={(el) => {
                  tiles.current[i] = el;
                }}
                style={{ background: DISCO[Math.floor(hash(i) * DISCO.length)] }}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
