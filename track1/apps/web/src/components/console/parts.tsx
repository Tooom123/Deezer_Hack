"use client";

import type { ReactNode } from "react";

export function Panel({
  title,
  kbd,
  right,
  children,
}: {
  title: string;
  kbd?: string;
  right?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="rounded-card bg-raised p-4" aria-label={title}>
      <header className="mb-3 flex items-center gap-2">
        <h2 className="font-display text-base font-bold">{title}</h2>
        {kbd && (
          <kbd className="rounded bg-surface px-1.5 py-0.5 font-mono text-[11px] text-muted">
            {kbd}
          </kbd>
        )}
        <div className="ml-auto text-sm">{right}</div>
      </header>
      {children}
    </section>
  );
}

export function SubScore({
  label,
  weight,
  value,
  color,
  note,
}: {
  label: string;
  weight: string;
  value: number | null | undefined;
  color: string;
  note?: string;
}) {
  const pct = value == null ? null : Math.round(value * 100);
  return (
    <div>
      <div className="flex justify-between text-xs">
        <span className="font-semibold">
          {label} <span className="text-muted">× {weight}</span>
        </span>
        <span className="tabular text-muted">{note ?? (pct == null ? "indisponible" : pct)}</span>
      </div>
      <div className="mt-1 h-2 overflow-hidden rounded-full bg-line">
        <div
          className={`h-full rounded-full ${color} transition-[width] duration-scene`}
          style={{ width: `${pct ?? 0}%` }}
        />
      </div>
    </div>
  );
}

export function Switch({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex min-h-9 cursor-pointer items-center justify-between gap-3 py-1">
      <span>{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative h-6 w-10 shrink-0 rounded-full transition-colors ${checked ? "bg-purple" : "bg-line"}`}
      >
        <span
          className={`absolute top-1 h-4 w-4 rounded-full bg-white transition-[left] ${checked ? "left-5" : "left-1"}`}
        />
      </button>
    </label>
  );
}

/** Courbe compacte (SVG) d'une série 0–100. */
export function Sparkline({
  values,
  className = "",
  color = "var(--color-purple)",
  target,
}: {
  values: number[];
  className?: string;
  color?: string;
  target?: number[];
}) {
  const W = 600;
  const H = 100;
  const n = values.length;
  const path = (vs: number[]) =>
    vs
      .map(
        (v, i) =>
          `${i === 0 ? "M" : "L"}${((i / Math.max(1, vs.length - 1)) * W).toFixed(1)},${(H - (Math.max(0, Math.min(100, v)) / 100) * H).toFixed(1)}`,
      )
      .join(" ");
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="none"
      className={className}
      role="img"
      aria-label="Évolution de l'indice Unisson"
    >
      {[25, 50, 75].map((y) => (
        <line
          key={y}
          x1="0"
          x2={W}
          y1={H - y}
          y2={H - y}
          stroke="var(--theme-line)"
          strokeWidth="1"
          vectorEffect="non-scaling-stroke"
        />
      ))}
      <line
        x1="0"
        x2={W}
        y1={H - 70}
        y2={H - 70}
        stroke="var(--color-acid)"
        strokeDasharray="4 4"
        strokeWidth="1"
        vectorEffect="non-scaling-stroke"
        opacity="0.6"
      />
      {target && target.length > 1 && (
        <path
          d={path(target)}
          fill="none"
          stroke="var(--color-teal)"
          strokeWidth="1.5"
          strokeDasharray="6 4"
          vectorEffect="non-scaling-stroke"
        />
      )}
      {n > 1 && (
        <>
          <path d={`${path(values)} L${W},${H} L0,${H}Z`} fill={color} opacity="0.18" />
          <path
            d={path(values)}
            fill="none"
            stroke={color}
            strokeWidth="2.5"
            vectorEffect="non-scaling-stroke"
            strokeLinejoin="round"
          />
        </>
      )}
    </svg>
  );
}
