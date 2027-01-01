import { useId } from 'react';
import type { DeviceProfile } from '@synclab/core';

export interface DeviceArtworkProps {
  readonly profile: DeviceProfile;
  readonly className?: string;
}

/**
 * Reusable, theme-aware isometric 3D SVG device artwork registry.
 * Represents logical SyncLab replicas (`desktop`, `laptop`, `mobile`, `tablet`,
 * `server`, `custom`) without external assets or WebGL overhead.
 *
 * Uses CSS custom properties (`var(--foreground)`, `var(--surface-elevated)`,
 * `var(--border-strong)`, `var(--interactive-outline)`) with per-instance `useId()`
 * gradient IDs so artwork stays crisp in both light and dark themes.
 */
export function DeviceArtwork({ profile, className = 'h-28 w-full' }: DeviceArtworkProps) {
  const uid = useId().replaceAll(':', '');
  const metalId = `${uid}-metal`;
  const sideId = `${uid}-side`;
  const topId = `${uid}-top`;
  const screenId = `${uid}-screen`;
  const glowId = `${uid}-glow`;
  const shadowId = `${uid}-shadow`;

  const metal = `url(#${metalId})`;
  const side = `url(#${sideId})`;
  const top = `url(#${topId})`;
  const screen = `url(#${screenId})`;
  const glow = `url(#${glowId})`;
  const shadow = `url(#${shadowId})`;

  return (
    <svg
      viewBox="0 0 220 150"
      aria-hidden="true"
      focusable="false"
      className={className}
      fill="none"
    >
      <defs>
        <linearGradient id={metalId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="var(--border-strong)" stopOpacity="0.95" />
          <stop offset="42%" stopColor="var(--foreground-muted)" stopOpacity="0.55" />
          <stop offset="100%" stopColor="var(--border)" stopOpacity="0.9" />
        </linearGradient>
        <linearGradient id={sideId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--surface-elevated)" />
          <stop offset="100%" stopColor="var(--border)" />
        </linearGradient>
        <linearGradient id={topId} x1="0" y1="0" x2="1" y2="0.4">
          <stop offset="0%" stopColor="var(--foreground)" stopOpacity="0.22" />
          <stop offset="55%" stopColor="var(--foreground)" stopOpacity="0.08" />
          <stop offset="100%" stopColor="var(--foreground)" stopOpacity="0.16" />
        </linearGradient>
        <linearGradient id={screenId} x1="0" y1="0" x2="0.85" y2="1">
          <stop offset="0%" stopColor="#0f172a" />
          <stop offset="55%" stopColor="#1e3a5f" />
          <stop offset="100%" stopColor="#0b1220" />
        </linearGradient>
        <linearGradient id={glowId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#60a5fa" stopOpacity="0.42" />
          <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.04" />
        </linearGradient>
        <radialGradient id={shadowId} cx="0.5" cy="0.5" r="0.5">
          <stop offset="0%" stopColor="currentColor" stopOpacity="0.22" />
          <stop offset="65%" stopColor="currentColor" stopOpacity="0.08" />
          <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* Soft contact shadow */}
      <ellipse cx="110" cy="128" rx="76" ry="14" fill={shadow} />

      {profile === 'server' && (
        <g>
          {[0, 1, 2].map((i) => {
            const dy = -26 * i;
            return (
              <g key={i} transform={`translate(0 ${dy})`}>
                {/* Right depth face */}
                <path
                  d="M126 106 L170 84 L170 105 L126 127 Z"
                  fill={side}
                  stroke="var(--border-strong)"
                  strokeWidth="0.9"
                  strokeLinejoin="round"
                />
                {/* Front chassis face */}
                <path
                  d="M50 91 L126 106 L126 127 L50 112 Z"
                  fill="#181c24"
                  stroke="var(--border-strong)"
                  strokeWidth="0.9"
                  strokeLinejoin="round"
                />
                {/* Top beveled plate */}
                <path
                  d="M50 91 L94 69 L170 84 L126 106 Z"
                  fill={top}
                  stroke="var(--border-strong)"
                  strokeWidth="0.9"
                  strokeLinejoin="round"
                />
                <path d="M50 91 L94 69 L170 84 L126 106 Z" fill={metal} opacity="0.32" />
                {/* Drive bays */}
                <path
                  d="M58 99 L98 107 M58 106 L98 114"
                  stroke="#334155"
                  strokeWidth="3.2"
                  strokeLinecap="round"
                />
                {/* Status LEDs */}
                <circle cx="114" cy="116" r="2.2" fill={i === 2 ? '#34d399' : '#60a5fa'} />
                <circle cx="107" cy="114.5" r="1.4" fill="#94a3b8" opacity="0.7" />
              </g>
            );
          })}
        </g>
      )}

      {profile === 'desktop' && (
        <g transform="translate(110 56) skewY(7)">
          {/* Monitor stand base */}
          <path
            d="M-34 62 L24 62 L38 54 L-20 54 Z"
            fill={top}
            stroke="var(--border-strong)"
            strokeWidth="0.9"
          />
          <path d="M-34 62 L24 62 L24 66 L-34 66 Z" fill={side} />
          <path d="M24 62 L38 54 L38 58 L24 66 Z" fill={side} opacity="0.85" />
          {/* Neck */}
          <path
            d="M-8 34 L8 34 L12 58 L-12 58 Z"
            fill={metal}
            stroke="var(--border-strong)"
            strokeWidth="0.8"
          />
          {/* Back enclosure depth */}
          <rect
            x="-60"
            y="-44"
            width="132"
            height="80"
            rx="7"
            fill={metal}
            stroke="var(--border-strong)"
            strokeWidth="0.9"
          />
          {/* Front display bezel */}
          <rect
            x="-68"
            y="-40"
            width="132"
            height="80"
            rx="7"
            fill="#11161f"
            stroke="var(--border-strong)"
            strokeWidth="1.1"
          />
          {/* Screen glass */}
          <rect x="-62" y="-34" width="120" height="68" rx="3.5" fill={screen} />
          <path d="M-62 34 L-12 -34 L58 -34 L58 34 Z" fill={glow} opacity="0.32" />
          {/* Minimal UI wireframe bars */}
          <rect x="-52" y="-22" width="38" height="4" rx="2" fill="#93c5fd" opacity="0.7" />
          <rect x="-52" y="-12" width="76" height="3" rx="1.5" fill="#cbd5e1" opacity="0.35" />
          <rect x="-52" y="-5" width="58" height="3" rx="1.5" fill="#cbd5e1" opacity="0.24" />
          <rect x="-52" y="10" width="28" height="14" rx="3" fill="#60a5fa" opacity="0.28" />
          <rect x="-18" y="10" width="28" height="14" rx="3" fill="#34d399" opacity="0.24" />
          <rect x="16" y="10" width="30" height="14" rx="3" fill="#e2e8f0" opacity="0.14" />
          {/* Subtle camera dot */}
          <circle cx="-2" cy="-37" r="1.2" fill="#475569" />
        </g>
      )}

      {profile === 'laptop' && (
        <g transform="translate(110 54) skewY(7)">
          {/* Screen back depth */}
          <rect
            x="-51"
            y="-40"
            width="112"
            height="70"
            rx="6"
            fill={metal}
            stroke="var(--border-strong)"
            strokeWidth="0.9"
          />
          {/* Screen bezel */}
          <rect
            x="-58"
            y="-36"
            width="112"
            height="70"
            rx="6"
            fill="#11161f"
            stroke="var(--border-strong)"
            strokeWidth="1.1"
          />
          {/* Glass */}
          <rect x="-52" y="-30" width="100" height="58" rx="3" fill={screen} />
          <path d="M-52 28 L-8 -30 L48 -30 L48 28 Z" fill={glow} opacity="0.35" />
          <rect x="-42" y="-18" width="34" height="4" rx="2" fill="#93c5fd" opacity="0.7" />
          <rect x="-42" y="-9" width="66" height="3" rx="1.5" fill="#cbd5e1" opacity="0.3" />
          <rect x="-42" y="4" width="24" height="14" rx="2.5" fill="#60a5fa" opacity="0.26" />
          <rect x="-12" y="4" width="50" height="14" rx="2.5" fill="#e2e8f0" opacity="0.14" />
          {/* Keyboard base */}
          <g transform="translate(-58 34)">
            <path
              d="M0 0 L112 0 L84 26 L-28 26 Z"
              fill={top}
              stroke="var(--border-strong)"
              strokeWidth="0.9"
              strokeLinejoin="round"
            />
            <path
              d="M-28 26 L84 26 L84 31 L-28 31 Z"
              fill={side}
              stroke="var(--border-strong)"
              strokeWidth="0.8"
            />
            <path d="M84 26 L112 0 L112 5 L84 31 Z" fill={side} opacity="0.8" />
            {/* Keyboard rows */}
            <path
              d="M6 5 L92 5 M2 9.5 L88 9.5 M-2 14 L84 14"
              stroke="var(--foreground)"
              strokeOpacity="0.3"
              strokeWidth="2.4"
              strokeDasharray="6 2.5"
              strokeLinecap="round"
            />
            {/* Trackpad */}
            <path d="M22 18 L52 18 L45 23.5 L15 23.5 Z" fill="var(--foreground)" opacity="0.14" />
          </g>
        </g>
      )}

      {profile === 'tablet' && (
        <g transform="translate(110 72) skewY(6)">
          {/* Subtle top edge hardware buttons */}
          <rect x="-46" y="-43.5" width="10" height="2" rx="1" fill="var(--border-strong)" />
          <rect x="-32" y="-43.5" width="10" height="2" rx="1" fill="var(--border-strong)" />
          <rect x="42" y="-43.5" width="8" height="2" rx="1" fill="var(--border-strong)" />
          {/* Thin sleek anodized side rim */}
          <rect
            x="-55"
            y="-42"
            width="116"
            height="82"
            rx="10"
            fill={metal}
            stroke="var(--border-strong)"
            strokeWidth="0.85"
          />
          {/* Slim front glass bezel */}
          <rect
            x="-59"
            y="-39"
            width="116"
            height="82"
            rx="10"
            fill="#0f141d"
            stroke="var(--border-strong)"
            strokeWidth="1"
          />
          {/* Subtle inner rim highlight */}
          <rect
            x="-58"
            y="-38"
            width="114"
            height="80"
            rx="9.2"
            stroke="#e2e8f0"
            strokeOpacity="0.12"
            strokeWidth="0.7"
          />
          {/* Landscape display glass */}
          <rect x="-53" y="-33" width="104" height="70" rx="6.5" fill={screen} />
          <path d="M-53 37 L-10 -33 L51 -33 L51 37 Z" fill={glow} opacity="0.28" />
          {/* Front camera centered in top bezel */}
          <circle cx="-1" cy="-36" r="1.2" fill="#475569" />
          {/* Tablet split-view UI wireframe */}
          {/* Sidebar rail */}
          <rect x="-47" y="-27" width="22" height="54" rx="3" fill="#0b1220" opacity="0.65" />
          <rect x="-43" y="-21" width="14" height="2.6" rx="1.3" fill="#93c5fd" opacity="0.75" />
          <rect x="-43" y="-13" width="12" height="2.2" rx="1.1" fill="#cbd5e1" opacity="0.3" />
          <rect x="-43" y="-7" width="14" height="2.2" rx="1.1" fill="#cbd5e1" opacity="0.24" />
          <rect x="-43" y="-1" width="10" height="2.2" rx="1.1" fill="#cbd5e1" opacity="0.2" />
          <rect x="-43" y="18" width="14" height="5" rx="2.5" fill="#34d399" opacity="0.35" />
          {/* Main workspace canvas */}
          <rect x="-20" y="-27" width="65" height="4" rx="2" fill="#e2e8f0" opacity="0.22" />
          <rect x="-20" y="-18" width="36" height="3" rx="1.5" fill="#93c5fd" opacity="0.72" />
          <rect x="-20" y="-11" width="54" height="2.5" rx="1.25" fill="#cbd5e1" opacity="0.28" />
          {/* Dual metric tiles */}
          <rect x="-20" y="-2" width="30" height="28" rx="4" fill="#60a5fa" opacity="0.22" />
          <rect x="-15" y="4" width="16" height="2.5" rx="1.25" fill="#93c5fd" opacity="0.6" />
          <rect x="-15" y="12" width="20" height="8" rx="2" fill="#60a5fa" opacity="0.25" />
          <rect x="15" y="-2" width="30" height="28" rx="4" fill="#34d399" opacity="0.16" />
          <rect x="20" y="4" width="14" height="2.5" rx="1.25" fill="#6ee7b7" opacity="0.6" />
          <rect x="20" y="12" width="20" height="8" rx="2" fill="#34d399" opacity="0.22" />
          {/* Home indicator bar */}
          <rect x="-15" y="32.5" width="28" height="2" rx="1" fill="#e2e8f0" opacity="0.48" />
        </g>
      )}

      {profile === 'mobile' && (
        <g transform="translate(110 70) skewY(7)">
          {/* Side rim */}
          <rect
            x="-20"
            y="-50"
            width="48"
            height="96"
            rx="11"
            fill={metal}
            stroke="var(--border-strong)"
            strokeWidth="0.9"
          />
          {/* Front glass frame */}
          <rect
            x="-27"
            y="-46"
            width="48"
            height="96"
            rx="11"
            fill="#11161f"
            stroke="var(--border-strong)"
            strokeWidth="1.1"
          />
          {/* Display */}
          <rect x="-23" y="-42" width="40" height="88" rx="7.5" fill={screen} />
          <path d="M-23 46 L-3 -42 L17 -42 L17 46 Z" fill={glow} opacity="0.38" />
          {/* Dynamic notch */}
          <rect x="-10" y="-39" width="14" height="3.5" rx="1.75" fill="#0b0f17" />
          {/* Mini mobile UI */}
          <rect x="-17" y="-22" width="24" height="3.5" rx="1.75" fill="#93c5fd" opacity="0.72" />
          <rect x="-17" y="-12" width="28" height="18" rx="3.5" fill="#60a5fa" opacity="0.24" />
          <rect x="-17" y="12" width="28" height="12" rx="3" fill="#34d399" opacity="0.22" />
          <rect x="-12" y="39" width="18" height="2" rx="1" fill="#e2e8f0" opacity="0.45" />
        </g>
      )}

      {profile === 'custom' && (
        <g transform="translate(110 70)">
          {/* Isometric modular cube node */}
          <path
            d="M0 -42 L44 -20 L0 2 L-44 -20 Z"
            fill={top}
            stroke="var(--border-strong)"
            strokeWidth="1"
            strokeLinejoin="round"
          />
          <path
            d="M-44 -20 L0 2 L0 48 L-44 26 Z"
            fill="#161b26"
            stroke="var(--border-strong)"
            strokeWidth="1"
            strokeLinejoin="round"
          />
          <path
            d="M0 2 L44 -20 L44 26 L0 48 Z"
            fill={side}
            stroke="var(--border-strong)"
            strokeWidth="1"
            strokeLinejoin="round"
          />
          <path d="M-32 -8 L-10 3 L-10 24 L-32 13 Z" fill={screen} />
          <path d="M-32 13 L-10 3 L-10 24 Z" fill={glow} opacity="0.45" />
          <circle cx="0" cy="-20" r="5" fill="#60a5fa" opacity="0.85" />
          <circle cx="22" cy="14" r="3" fill="#34d399" />
        </g>
      )}
    </svg>
  );
}
