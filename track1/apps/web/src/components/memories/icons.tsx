import type { ReactNode } from "react";

/** Icônes des écrans Souvenirs (traits de 1,8 px, pleines pour la barre d'onglets). */
function Stroke({ size = 22, children }: { size?: number; children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      aria-hidden
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </svg>
  );
}

function Solid({ size = 26, children }: { size?: number; children: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden fill="currentColor">
      {children}
    </svg>
  );
}

type IconProps = { size?: number };

// --------------------------------------------------------- barre d'onglets
export const HomeIcon = ({ size }: IconProps) => (
  <Solid size={size}>
    <path d="M12 2.8a1.6 1.6 0 0 0-1 .36L3.9 8.9A2.4 2.4 0 0 0 3 10.77V18.6A2.4 2.4 0 0 0 5.4 21h13.2a2.4 2.4 0 0 0 2.4-2.4v-7.83a2.4 2.4 0 0 0-.9-1.87L13 3.16a1.6 1.6 0 0 0-1-.36Z" />
    <path
      d="M9 15.4c.85.9 1.85 1.35 3 1.35s2.15-.45 3-1.35"
      fill="none"
      stroke="var(--theme-bg)"
      strokeWidth="1.7"
      strokeLinecap="round"
    />
  </Solid>
);

export const FriendsIcon = ({ size }: IconProps) => (
  <Solid size={size}>
    <circle cx="9" cy="8" r="3.6" />
    <path d="M2.4 18.6c0-3.3 2.9-5.6 6.6-5.6s6.6 2.3 6.6 5.6c0 .8-.6 1.4-1.4 1.4H3.8c-.8 0-1.4-.6-1.4-1.4Z" />
    <circle cx="17.2" cy="9" r="2.8" opacity=".6" />
    <path
      d="M17.2 13.4c2.6 0 4.6 1.7 4.6 4.3 0 .7-.5 1.3-1.3 1.3h-3.2c.1-.5.1-.9.1-1.4 0-1.6-.6-3-1.6-4.1.4-.1.9-.1 1.4-.1Z"
      opacity=".6"
    />
  </Solid>
);

export const NightsIcon = ({ size }: IconProps) => (
  <Solid size={size}>
    <rect
      x="2.6"
      y="6.4"
      width="9.6"
      height="13"
      rx="2.4"
      opacity=".55"
      transform="rotate(-8 7.4 12.9)"
    />
    <rect x="9.4" y="4" width="11.8" height="15.6" rx="2.6" />
    <path
      d="M14.2 14.9V9.2l3.6-.9v5.4"
      fill="none"
      stroke="var(--theme-bg)"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <circle cx="13.2" cy="14.9" r="1.15" fill="var(--theme-bg)" />
    <circle cx="16.8" cy="13.7" r="1.15" fill="var(--theme-bg)" />
  </Solid>
);

export const ProfileIcon = ({ size }: IconProps) => (
  <Solid size={size}>
    <path
      fillRule="evenodd"
      d="M12 2.4a9.6 9.6 0 1 0 0 19.2 9.6 9.6 0 0 0 0-19.2Zm0 4.3a3.3 3.3 0 1 1 0 6.6 3.3 3.3 0 0 1 0-6.6Zm0 8.2c2.4 0 4.5 1.1 5.7 2.9a7.6 7.6 0 0 1-11.4 0c1.2-1.8 3.3-2.9 5.7-2.9Z"
    />
  </Solid>
);

// ------------------------------------------------------------------ actions
export const ShareIcon = ({ size }: IconProps) => (
  <Stroke size={size}>
    <path d="M12 15V4M8 7.6 12 4l4 3.6" />
    <path d="M6 11.5H5.5A1.5 1.5 0 0 0 4 13v5.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V13a1.5 1.5 0 0 0-1.5-1.5H18" />
  </Stroke>
);

export const InviteIcon = ({ size }: IconProps) => (
  <Stroke size={size}>
    <circle cx="10" cy="8" r="3.4" />
    <path d="M3.5 19.5c.5-3.2 3.1-5.3 6.5-5.3 1.2 0 2.300.3 3.200.7" />
    <path d="M18 14v6M15 17h6" />
  </Stroke>
);

export const GearIcon = ({ size }: IconProps) => (
  <Stroke size={size}>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 13.5a7.6 7.6 0 0 0 0-3l1.700-1.300-1.700-3-2 .800a7.600 7.600 0 0 0-2.600-1.500L14.500 3.400h-3.400l-.300 2.100a7.600 7.600 0 0 0-2.600 1.500l-2-.800-1.700 3 1.700 1.300a7.600 7.600 0 0 0 0 3l-1.700 1.300 1.700 3 2-.800a7.600 7.600 0 0 0 2.600 1.500l.300 2.100h3.400l.300-2.100a7.600 7.600 0 0 0 2.600-1.500l2 .800 1.700-3-1.700-1.300Z" />
  </Stroke>
);

export const StoriesIcon = ({ size }: IconProps) => (
  <Stroke size={size}>
    <rect x="7" y="3.500" width="10" height="17" rx="2.600" />
    <path d="M3.500 7v10M20.500 7v10" />
  </Stroke>
);

export const PlusIcon = ({ size }: IconProps) => (
  <Stroke size={size}>
    <path d="M12 5v14M5 12h14" />
  </Stroke>
);

export const CloseIcon = ({ size }: IconProps) => (
  <Stroke size={size}>
    <path d="M6 6l12 12M18 6 6 18" />
  </Stroke>
);

export const BackIcon = ({ size }: IconProps) => (
  <Stroke size={size}>
    <path d="M15 5l-7 7 7 7" />
  </Stroke>
);

export const PencilIcon = ({ size }: IconProps) => (
  <Stroke size={size}>
    <path d="M4 20l.800-3.800L15.500 5.500a2 2 0 0 1 2.800 0l.200.200a2 2 0 0 1 0 2.800L7.800 19.200 4 20Z" />
    <path d="M13.500 7.500l3 3" />
  </Stroke>
);

export const TrashIcon = ({ size }: IconProps) => (
  <Stroke size={size}>
    <path d="M4.500 7h15M9.500 7V5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v2M6.500 7l.800 11.200A2 2 0 0 0 9.300 20h5.400a2 2 0 0 0 2-1.800L17.500 7" />
  </Stroke>
);

export const CameraIcon = ({ size }: IconProps) => (
  <Stroke size={size}>
    <path d="M4.500 8.500A1.500 1.500 0 0 1 6 7h1.600l1.200-1.800A1.500 1.500 0 0 1 10 4.500h4a1.500 1.500 0 0 1 1.200.700L16.400 7H18a1.500 1.500 0 0 1 1.500 1.500v9A1.500 1.500 0 0 1 18 19H6a1.500 1.500 0 0 1-1.500-1.500v-9Z" />
    <circle cx="12" cy="13" r="3.200" />
  </Stroke>
);

export const ImageIcon = ({ size }: IconProps) => (
  <Stroke size={size}>
    <rect x="3.500" y="4.500" width="17" height="15" rx="3" />
    <circle cx="9" cy="10" r="1.600" />
    <path d="M4.500 17l4.500-4 3.500 3 2.500-2 4.500 3.500" />
  </Stroke>
);

export const TextIcon = ({ size }: IconProps) => (
  <Stroke size={size}>
    <rect x="3.500" y="3.500" width="17" height="17" rx="4" />
    <path d="M8.500 9V8h7v1M12 8v8M10.500 16h3" />
  </Stroke>
);

export const SearchIcon = ({ size }: IconProps) => (
  <Stroke size={size}>
    <circle cx="11" cy="11" r="6.500" />
    <path d="M16 16l4 4" />
  </Stroke>
);

export const ClockIcon = ({ size }: IconProps) => (
  <Stroke size={size}>
    <circle cx="12" cy="12" r="8.500" />
    <path d="M12 7.500V12l3 2" />
  </Stroke>
);

export const HeadphonesIcon = ({ size }: IconProps) => (
  <Stroke size={size}>
    <path d="M4.500 15v-2.500a7.500 7.500 0 0 1 15 0V15" />
    <rect x="3.500" y="13.500" width="4" height="6.500" rx="1.800" />
    <rect x="16.500" y="13.500" width="4" height="6.500" rx="1.800" />
  </Stroke>
);

export const NoteIcon = ({ size }: IconProps) => (
  <Stroke size={size}>
    <path d="M9 17.500V6l10-2v11.500" />
    <circle cx="6.500" cy="17.500" r="2.500" />
    <circle cx="16.500" cy="15.500" r="2.500" />
  </Stroke>
);

export const QuoteIcon = ({ size }: IconProps) => (
  <Stroke size={size}>
    <path d="M9.500 4.500a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0v-6Z" />
    <path d="M6 10.500a6 6 0 0 0 12 0M12 16.500V20" />
  </Stroke>
);

/** Étoile à quatre branches, de part et d'autre du mot géant « favoris ». */
export const SparkleIcon = ({ size = 18 }: IconProps) => (
  <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden fill="currentColor">
    <path d="M12 1.500c.600 5.400 3.600 8.400 10.500 10.500-6.900 2.100-9.900 5.100-10.500 10.500-.600-5.400-3.600-8.400-10.500-10.500C8.400 9.900 11.400 6.900 12 1.500Z" />
  </svg>
);

/** Trois ovals qui pulsent : la marque visuelle de « en écoute » (le beat). */
export function BeatGlyph({ active = true }: { active?: boolean }) {
  return (
    <span aria-hidden className="inline-flex h-3 items-end gap-[2px] text-accent-text">
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className={`beat-oval block w-[3px] origin-bottom bg-current ${
            active
              ? "h-full motion-safe:animate-[beat-pulse_520ms_ease-in-out_infinite_alternate]"
              : "h-1/2"
          }`}
          style={{ animationDelay: `${i * 160}ms` }}
        />
      ))}
    </span>
  );
}
