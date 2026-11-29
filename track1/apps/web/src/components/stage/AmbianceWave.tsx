"use client";

/**
 * L'ambiance de la soirée en direct, tout en bas de la Scène : une onde qui défile de droite
 * à gauche (les 2 dernières minutes), qui monte quand la salle bouge ensemble. Violet au calme,
 * acid quand tout le monde danse (≥ 70) ; le bout de l'onde bat sur le temps.
 * Canevas 2D, aucun rendu React par image.
 */
import { useEffect, useRef } from "react";
import { brand } from "@/design/tokens";
import { UNISON_THRESHOLD } from "@/lib/choreo";
import { beatNow } from "@/lib/usePhase";
import { usePartyStore } from "@/store/party";

const WINDOW_S = 120;
const STEP_MS = 250;

export function AmbianceWave({ reduced }: { reduced: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const n = Math.round((WINDOW_S * 1000) / STEP_MS);
    const pts: number[] = [];
    let smooth = usePartyStore.getState().tick?.u ?? 0;
    let lastSample = 0;
    let raf = 0;
    const draw = (t: number) => {
      raf = requestAnimationFrame(draw);
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = cv.clientWidth;
      const h = cv.clientHeight;
      if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
        cv.width = Math.round(w * dpr);
        cv.height = Math.round(h * dpr);
      }
      const u = usePartyStore.getState().tick?.u ?? 0;
      smooth += (u - smooth) * 0.08;
      if (t - lastSample >= STEP_MS) {
        lastSample = t;
        pts.push(smooth);
        if (pts.length > n) pts.shift();
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      if (pts.length < 2) return;
      // défilement continu entre deux échantillons
      const frac = Math.min(1, (t - lastSample) / STEP_MS);
      const dx = w / (n - 1);
      const x0 = w - (pts.length - 1 + frac) * dx;
      const beat = reduced ? { phase: 0.6 } : beatNow();
      const pulse = Math.exp(-beat.phase * 4);
      // petite vibration sur le temps, plus forte quand la salle danse
      const yOf = (v: number, i: number) => {
        const wob = reduced ? 0 : Math.sin(i * 0.35 + t / 220) * (1.5 + 3 * (v / 100)) * pulse;
        return h - 6 - (Math.max(0, Math.min(100, v)) / 100) * (h - 18) + wob;
      };
      const hot = smooth >= UNISON_THRESHOLD;
      const top = hot ? brand.acid : brand.purple;
      const path = new Path2D();
      path.moveTo(x0, yOf(pts[0]!, 0));
      for (let i = 1; i < pts.length; i++) {
        const xa = x0 + (i - 1) * dx;
        const xb = x0 + i * dx;
        const ya = yOf(pts[i - 1]!, i - 1);
        const yb = yOf(pts[i]!, i);
        path.quadraticCurveTo(xa, ya, (xa + xb) / 2, (ya + yb) / 2);
      }
      const xe = x0 + (pts.length - 1) * dx + frac * dx;
      const ye = yOf(pts[pts.length - 1]!, pts.length - 1);
      path.lineTo(xe, ye);
      // aire sous l'onde
      const area = new Path2D(path);
      area.lineTo(xe, h);
      area.lineTo(x0, h);
      area.closePath();
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, `${top}66`);
      g.addColorStop(1, `${top}00`);
      ctx.fillStyle = g;
      ctx.fill(area);
      // la ligne, lumineuse
      const lg = ctx.createLinearGradient(0, 0, w, 0);
      lg.addColorStop(0, `${brand.purple}00`);
      lg.addColorStop(0.25, brand.purple);
      lg.addColorStop(1, top);
      ctx.strokeStyle = lg;
      ctx.lineWidth = 3;
      ctx.shadowColor = top;
      ctx.shadowBlur = 14 + 16 * pulse;
      ctx.stroke(path);
      ctx.shadowBlur = 0;
      // le présent : un point qui bat
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.arc(xe - 2, ye, 4 + 4 * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `${top}55`;
      ctx.beginPath();
      ctx.arc(xe - 2, ye, 10 + 14 * pulse, 0, Math.PI * 2);
      ctx.fill();
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [reduced]);
  return (
    <canvas
      ref={ref}
      aria-hidden
      className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-[14vh] w-full"
    />
  );
}
