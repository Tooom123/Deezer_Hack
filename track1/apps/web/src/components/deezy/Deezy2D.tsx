"use client";

import { useEffect, useId, useRef } from "react";
import type { DeezyDNA } from "@/protocol/messages";
import { REST, type Pose } from "@/lib/dance";
import { useReducedMotion } from "@/lib/useReducedMotion";
import { brand, purple } from "@/design/tokens";
import { deezyPalette } from "./palette";
import { CharacterSprite } from "@/components/characters/CharacterSprite";
import { characterOf } from "@/components/characters/registry";

type DnaLike = Pick<DeezyDNA, "shape" | "primary"> & Partial<DeezyDNA>;

interface Props {
  dna: DnaLike | null | undefined;
  /** renvoie la pose courante (animation rAF) ; absent = pose de repos */
  pose?: () => Pose;
  /** invité décroché : désaturé */
  dim?: boolean;
  className?: string;
  title?: string;
  /** cadre plus haut pour laisser la place aux sauts et accessoires */
  tall?: boolean;
}

const BODY_H = 150;

/** Silhouette du corps, construite à partir du « beat » (oval vertical). */
function bodyPath(shape: DnaLike["shape"], w: number, h: number): string {
  const top = -h / 2;
  const bot = h / 2;
  switch (shape) {
    case "goutte":
      // pointe marquée en haut, base large
      return `M0,${top} C${w * 0.3},${top} ${w * 1.08},${bot * 0.1} ${w * 1.08},${bot * 0.45} C${w * 1.08},${bot * 0.9} ${w * 0.6},${bot} 0,${bot} C${-w * 0.6},${bot} ${-w * 1.08},${bot * 0.9} ${-w * 1.08},${bot * 0.45} C${-w * 1.08},${bot * 0.1} ${-w * 0.3},${top} 0,${top}Z`;
    case "haricot": {
      // capsule haute et étroite
      const r = w * 0.8;
      return `M${-r},${top + r} A${r},${r} 0 0 1 ${r},${top + r} L${r},${bot - r} A${r},${r} 0 0 1 ${-r},${bot - r}Z`;
    }
    default:
      // bulle : un oval large et ronds
      return `M0,${top + h * 0.06} A${w * 1.12},${h * 0.47} 0 1 1 0,${bot} A${w * 1.12},${h * 0.47} 0 1 1 0,${top + h * 0.06}Z`;
  }
}

/**
 * L'avatar d'un invité en 2D : son personnage (planche animée sur le tempo). Les anciens
 * Deezy en SVG restent disponibles via `Deezy2DLegacy` (`?perso=deezy` sur la Scène).
 */
export function Deezy2D({ dna, pose, dim, className = "", title }: Props) {
  return (
    <div className={`@container flex items-end justify-center ${className}`}>
      <CharacterSprite
        def={characterOf(dna)}
        dim={dim}
        still={!pose}
        title={title}
        className="h-[min(100%,125cqw)]"
      />
    </div>
  );
}

export function Deezy2DLegacy({ dna, pose, dim, className = "", title, tall }: Props) {
  const reduced = useReducedMotion();
  const uid = useId().replace(/:/g, "");
  const root = useRef<SVGGElement>(null);
  const body = useRef<SVGGElement>(null);
  const head = useRef<SVGGElement>(null);
  const armL = useRef<SVGGElement>(null);
  const armR = useRef<SVGGElement>(null);
  const eyes = useRef<SVGGElement>(null);
  const poseRef = useRef(pose);
  poseRef.current = pose;

  const shape = dna?.shape ?? "bulle";
  const height = dna?.height ?? 1;
  const roundness = dna?.roundness ?? 0.7;
  const w = 48 + 16 * roundness;
  const h = BODY_H * (0.9 + (0.2 * (height - 0.86)) / 0.28);
  const colors = deezyPalette(dna);
  const acc = new Set(dna?.accessories ?? []);
  const eye = dna?.eye ?? "rond";

  useEffect(() => {
    let raf = 0;
    let nextBlink = performance.now() + 1500 + Math.random() * 2500;
    const apply = (p: Pose, t: number) => {
      const lift = p.y * 90;
      root.current?.setAttribute("transform", `translate(0 ${-lift.toFixed(2)})`);
      const sx = Math.cos(p.turn) * (2 - p.squash);
      body.current?.setAttribute(
        "transform",
        `translate(0 ${h / 2}) rotate(${((p.tilt * 180) / Math.PI).toFixed(2)}) scale(${sx.toFixed(3)} ${p.squash.toFixed(3)}) translate(0 ${-h / 2})`,
      );
      head.current?.setAttribute(
        "transform",
        `rotate(${((p.nod * 180) / Math.PI).toFixed(2)} 0 ${-h * 0.1})`,
      );
      armL.current?.setAttribute(
        "transform",
        `translate(${-w + 4} ${-h * 0.04}) rotate(${((p.armL * 180) / Math.PI).toFixed(1)})`,
      );
      armR.current?.setAttribute(
        "transform",
        `translate(${w - 4} ${-h * 0.04}) rotate(${((-p.armR * 180) / Math.PI).toFixed(1)})`,
      );
      // clignement
      let open = 1;
      if (t > nextBlink) {
        const k = (t - nextBlink) / 140;
        open = k < 1 ? Math.abs(1 - 2 * k) : 1;
        if (k >= 1) nextBlink = t + 2200 + Math.random() * 3200;
      }
      eyes.current?.setAttribute(
        "transform",
        `translate(0 ${-h * 0.18}) scale(1 ${Math.max(0.08, open).toFixed(2)})`,
      );
    };
    if (reduced || !poseRef.current) {
      apply(REST, 0);
      return;
    }
    const loop = (t: number) => {
      apply(poseRef.current ? poseRef.current() : REST, t);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [reduced, h, w]);

  const vbTop = tall ? -h / 2 - 90 : -h / 2 - 45;
  const vbH = (tall ? 90 : 45) + h + 40;
  const filter = dim ? "saturate(0.15) brightness(0.7)" : undefined;

  return (
    <svg
      viewBox={`-110 ${vbTop} 220 ${vbH}`}
      className={className}
      role="img"
      aria-label={title ?? "Deezy"}
      style={{ filter, transition: "filter 800ms" }}
    >
      <defs>
        <radialGradient id={`shine-${uid}`} cx="35%" cy="28%" r="70%">
          <stop offset="0%" stopColor="#fff" stopOpacity="0.35" />
          <stop offset="60%" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
      </defs>
      {/* ombre au sol */}
      <ellipse cx="0" cy={h / 2 + 14} rx={w * 0.9} ry="8" fill="#000" opacity="0.35" />
      <g ref={root}>
        {/* pieds */}
        <ellipse cx={-w * 0.42} cy={h / 2 + 4} rx="20" ry="10" fill={colors.feet} />
        <ellipse cx={w * 0.42} cy={h / 2 + 4} rx="20" ry="10" fill={colors.feet} />
        <g ref={body}>
          {/* bras (ovals), derrière le corps */}
          <g ref={armL}>
            <ellipse cx="0" cy="26" rx="11" ry="28" fill={colors.secondary} />
          </g>
          <g ref={armR}>
            <ellipse cx="0" cy="26" rx="11" ry="28" fill={colors.secondary} />
            {acc.has("micro") && <ellipse cx="0" cy="58" rx="7" ry="11" fill={brand.teal} />}
          </g>
          <path d={bodyPath(shape, w, h)} fill={colors.body} />
          <path d={bodyPath(shape, w, h)} fill={`url(#shine-${uid})`} />
          {/* ventre : un beat de la couleur du genre */}
          <ellipse
            cx="0"
            cy={h * 0.2}
            rx={w * 0.42}
            ry={h * 0.22}
            fill={colors.secondary}
            opacity="0.9"
          />
          <g ref={head}>
            <g ref={eyes}>
              <Eye x={-w * 0.36} style={eye} lid={colors.body} />
              <Eye x={w * 0.36} style={eye} lid={colors.body} />
            </g>
            {/* joues roses (blush) plus basses et plus larges */}
            <ellipse
              cx={-w * 0.64}
              cy={-h * 0.01}
              rx="11.5"
              ry="5.5"
              fill="#FF7EB6"
              opacity="0.58"
            />
            <ellipse
              cx={w * 0.64}
              cy={-h * 0.01}
              rx="11.5"
              ry="5.5"
              fill="#FF7EB6"
              opacity="0.58"
            />
            {/* petit sourire joyeux */}
            <path
              d={`M-11,${-h * 0.04} Q0,${-h * 0.04 + 12} 11,${-h * 0.04}`}
              fill="none"
              stroke={brand.black}
              strokeWidth="3.6"
              strokeLinecap="round"
            />
            {acc.has("lunettes") && (
              <g
                transform={`translate(0 ${-h * 0.18})`}
                fill="none"
                stroke={brand.black}
                strokeWidth="5"
              >
                <rect
                  x={-w * 0.36 - 18}
                  y={-15}
                  width="36"
                  height="30"
                  rx="14"
                  fill={brand.black}
                  fillOpacity="0.55"
                />
                <rect
                  x={w * 0.36 - 18}
                  y={-15}
                  width="36"
                  height="30"
                  rx="14"
                  fill={brand.black}
                  fillOpacity="0.55"
                />
                <path d={`M${-w * 0.36 + 18},-2 L${w * 0.36 - 18},-2`} />
              </g>
            )}
            {acc.has("casque") && (
              <g>
                <path
                  d={`M${-w * 0.95},${-h * 0.12} C${-w * 0.95},${-h * 0.72} ${w * 0.95},${-h * 0.72} ${w * 0.95},${-h * 0.12}`}
                  fill="none"
                  stroke={brand.teal}
                  strokeWidth="9"
                  strokeLinecap="round"
                />
                <ellipse cx={-w * 0.98} cy={-h * 0.1} rx="11" ry="20" fill={brand.teal} />
                <ellipse cx={w * 0.98} cy={-h * 0.1} rx="11" ry="20" fill={brand.teal} />
              </g>
            )}
            {acc.has("casquette") && (
              <g transform={`translate(0 ${-h / 2 + 6})`}>
                <path
                  d={`M${-w * 0.7},4 C${-w * 0.7},-36 ${w * 0.7},-36 ${w * 0.7},4Z`}
                  fill={purple[700]}
                />
                <ellipse cx={w * 0.55} cy="4" rx={w * 0.55} ry="8" fill={purple[900]} />
              </g>
            )}
            {acc.has("couronne") && (
              <path
                transform={`translate(0 ${-h / 2 - 4})`}
                d="M-34,0 L-34,-30 L-17,-14 L0,-38 L17,-14 L34,-30 L34,0Z"
                fill={brand.acid}
                stroke={brand.black}
                strokeWidth="3"
                strokeLinejoin="round"
              />
            )}
          </g>
        </g>
        {acc.has("etoile") && (
          <path
            transform={`translate(${w + 18} ${-h / 2 - 20}) scale(0.9)`}
            d="M0,-18 L5,-6 L18,-6 L8,3 L11,16 L0,8 L-11,16 L-8,3 L-18,-6 L-5,-6Z"
            fill={brand.acid}
          />
        )}
      </g>
    </svg>
  );
}

function Eye({ x, style, lid }: { x: number; style: string; lid: string }) {
  const rx = style === "amande" ? 15 : 13.5;
  const ry = style === "amande" ? 12 : 16.5;
  return (
    <g>
      <ellipse cx={x} cy="0" rx={rx} ry={ry} fill="#fff" />
      <ellipse cx={x + 1.5} cy="-0.5" rx="7" ry="8.5" fill={brand.black} />
      <circle cx={x + 4.5} cy="-4" r="3.1" fill="#fff" />
      <circle cx={x - 1.5} cy="3" r="1.4" fill="#fff" opacity="0.9" />
      {style === "endormi" && (
        <path
          d={`M${x - rx - 1},${-ry * 0.22} A${rx + 1},${ry * 0.85} 0 0 1 ${x + rx + 1},${-ry * 0.22}Z`}
          fill={lid}
        />
      )}
    </g>
  );
}
