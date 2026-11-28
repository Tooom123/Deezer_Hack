"use client";

import { brand, purple } from "@/design/tokens";
import { usePartyStore } from "@/store/party";

const PHASE_LABELS: Record<string, string> = {
  echauffement: "Échauffement",
  montee: "Montée",
  pic: "Pic",
  redescente: "Redescente",
};

/** Courbe de soirée (énergie planifiée + position en direct), compacte ou détaillée. */
export function PartyCurve({ compact = false }: { compact?: boolean }) {
  const curve = usePartyStore((s) => s.curve);
  const tick = usePartyStore((s) => s.tick);
  const ambiance = usePartyStore((s) => s.ambiance);
  const party = usePartyStore((s) => s.party);

  const pts =
    curve.length >= 2
      ? curve
      : [
          { t: 0, target: 0.35, phase: "echauffement" as const },
          { t: 1, target: 0.55, phase: "echauffement" as const },
          { t: 2, target: 0.8, phase: "montee" as const },
          { t: 3, target: 0.9, phase: "pic" as const },
          { t: 4, target: 0.45, phase: "redescente" as const },
        ];

  const W = compact ? 220 : 320;
  const H = compact ? 44 : 76;
  const pad = 6;
  const xOf = (i: number) => pad + ((W - pad * 2) * i) / Math.max(1, pts.length - 1);
  const yOf = (v: number) => H - pad - (H - pad * 2) * Math.max(0, Math.min(1, v));

  const path = pts
    .map((p, i) => `${i === 0 ? "M" : "L"}${xOf(i).toFixed(1)},${yOf(p.target).toFixed(1)}`)
    .join(" ");
  const area = `${path} L${xOf(pts.length - 1).toFixed(1)},${H - pad} L${xOf(0).toFixed(1)},${H - pad} Z`;

  // Position courante dans la courbe
  const t0 = pts[0]!.t;
  const t1 = pts[pts.length - 1]!.t;
  const now = tick?.ts ?? party?.createdAt ?? t0;
  const frac = t1 > t0 ? Math.max(0, Math.min(1, (now - t0) / (t1 - t0))) : 0;
  const curX = pad + (W - pad * 2) * frac;
  const targetE = tick?.targetEnergy ?? 0.45;
  const curY = yOf(targetE);
  const phase = tick?.curvePhase ?? "echauffement";
  const phaseLabel = PHASE_LABELS[phase] ?? phase;

  return (
    <div className={compact ? "flex flex-col items-end gap-1" : "space-y-2"}>
      <div className="flex items-center justify-between gap-3 text-xs">
        <span className="font-semibold uppercase tracking-[0.12em] text-muted">
          {phaseLabel}
          {!compact && ` · cible ${Math.round(targetE * 100)} %`}
        </span>
        <span
          className={`rounded-full px-2 py-0.5 text-[11px] font-bold uppercase tracking-[0.08em] ${
            ambiance === "piste" ? "bg-acid text-black" : "bg-purple-900 text-purple-100"
          }`}
        >
          {ambiance === "piste" ? "Piste" : "Apéro"}
        </span>
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        width={compact ? 220 : "100%"}
        height={compact ? 44 : 76}
        className="overflow-visible"
        role="img"
        aria-label={`Courbe de soirée : ${phaseLabel}, mode ${ambiance}`}
      >
        <path d={area} fill={purple[900]} opacity={0.45} />
        <path
          d={path}
          fill="none"
          stroke={brand.purple}
          strokeWidth={compact ? 2.2 : 2.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <line
          x1={curX}
          y1={pad}
          x2={curX}
          y2={H - pad}
          stroke={brand.acid}
          strokeWidth={1.2}
          strokeDasharray="3 3"
          opacity={0.7}
        />
        <circle cx={curX} cy={curY} r={compact ? 3.5 : 4.5} fill={brand.acid} />
      </svg>
    </div>
  );
}
