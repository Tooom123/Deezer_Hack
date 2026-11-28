"use client";

import type { CSSProperties, ReactNode } from "react";

export interface GeneratingOrbProps {
  size?: number;
  depth?: number;
  speed?: number;
  duration?: number;
  stagger?: number;
  pop?: number;
  restOpacity?: number;
  textSize?: number;
  tracking?: number;
  text?: string;
  showText?: boolean;
  highlightColor?: string;
  haloColor?: string;
  coreColor?: string;
  haloColorAlt?: string;
  coreColorAlt?: string;
  textColor?: string;
  playback?: "play" | "pause";
  className?: string;
  children?: ReactNode;
}

export function GeneratingOrb({
  size = 240,
  depth = 1,
  speed = 1,
  duration = 2000,
  stagger = 100,
  pop = 1.15,
  restOpacity = 0.4,
  textSize = 1.2,
  tracking = 0,
  text = "Generating",
  showText = true,
  highlightColor = "#ffffff",
  haloColor = "#ad5fff",
  coreColor = "#471eec",
  haloColorAlt = "#d60a47",
  coreColorAlt = "#311e80",
  textColor = "#ffffff",
  playback = "play",
  className = "",
  children,
}: GeneratingOrbProps) {
  const vars = {
    width: size,
    height: size,
    "--orb-d": `${size * depth}px`,
    "--orb-t": `${Math.round(duration / Math.max(0.05, speed))}ms`,
    "--orb-stagger": `${stagger}ms`,
    "--orb-pop": pop,
    "--orb-rest": restOpacity,
    "--orb-state": playback === "pause" ? "paused" : "running",
    "--orb-highlight": highlightColor,
    "--orb-halo": haloColor,
    "--orb-core": coreColor,
    "--orb-halo-alt": haloColorAlt,
    "--orb-core-alt": coreColorAlt,
  } as CSSProperties;

  return (
    <span
      aria-hidden
      className={`relative inline-grid place-items-center rounded-full ${className}`}
      style={vars}
    >
      <span className="orb-spin absolute inset-0 rounded-full">
        <span className="orb-shade absolute inset-0 rounded-full" />
        <span className="orb-shade-alt absolute inset-0 rounded-full" />
      </span>
      {children ? (
        <span
          className="orb-letter relative grid place-items-center"
          style={{ color: textColor, "--orb-i": 0 } as CSSProperties}
        >
          {children}
        </span>
      ) : (
        showText && (
          <span
            className="relative whitespace-nowrap font-semibold leading-none"
            style={{ color: textColor, fontSize: `${textSize}rem`, letterSpacing: `${tracking}em` }}
          >
            {Array.from(text).map((ch, i) => (
              <span key={i} className="orb-letter" style={{ "--orb-i": i } as CSSProperties}>
                {ch === " " ? "\u00a0" : ch}
              </span>
            ))}
          </span>
        )
      )}
    </span>
  );
}

export default GeneratingOrb;
