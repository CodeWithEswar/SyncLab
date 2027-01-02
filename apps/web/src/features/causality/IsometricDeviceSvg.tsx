import { DEVICE_COLORS } from './device-colors';
import { useId } from 'react';
import { cn } from '@synclab/ui';

export type IsometricDeviceKind = 'tablet' | 'desktop' | 'mobile' | 'server' | 'virtual';

export interface IsometricDeviceSvgProps {
  readonly kind: IsometricDeviceKind;
  readonly accent?: 'neutral' | 'blue' | 'emerald' | 'amber' | 'rose';
  readonly size?: number;
  readonly className?: string;
}

/**
 * Lightweight, presentation-only 2.5D isometric device illustrations using
 * semantic SyncLab theme tokens and unique `useId()` gradient IDs (`UI-023`).
 * Zero WebGL/Three.js dependencies.
 */
export function IsometricDeviceSvg({
  kind,
  accent = 'blue',
  size = 44,
  className,
}: IsometricDeviceSvgProps) {
  const rawId = useId();
  const id = rawId.replace(/:/g, '');
  const screenGrad = `iso-screen-${id}`;
  const accentColor = DEVICE_COLORS[accent];

  if (kind === 'mobile' || kind === 'desktop' || kind === 'tablet') {
    const width = kind === 'mobile' ? 16 : 32;
    const height = kind === 'mobile' ? 30 : 20;
    const transform =
      kind === 'mobile'
        ? 'matrix(1 -.42 0 1 17 12)'
        : kind === 'desktop'
          ? 'matrix(1 -.32 0 1 9 16)'
          : 'matrix(.86 -.47 .74 .42 3 27)';
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 48 48"
        aria-hidden="true"
        className={cn('shrink-0', className)}
        fill="none"
        strokeLinejoin="round"
        strokeLinecap="round"
      >
        <defs>
          <linearGradient id={screenGrad} x2=".7" y2="1">
            <stop stopColor={accentColor} stopOpacity=".52" />
            <stop offset="1" stopColor={accentColor} stopOpacity=".08" />
          </linearGradient>
        </defs>
        <path
          d="m2 33 22-10 22 10-22 11z"
          fill={accentColor}
          fillOpacity=".07"
          stroke={accentColor}
          strokeOpacity=".26"
          strokeDasharray="1 2"
        />
        {kind === 'desktop' && (
          <g fill="var(--surface-elevated)" stroke="var(--foreground-muted)" strokeWidth=".8">
            <path d="m15 38 13-4 6 3-12 4z" />
            <path d="m21 31 6-2v7l-6 2z" />
          </g>
        )}
        <g transform={kind === 'tablet' ? 'translate(0 2.5)' : 'translate(-2.5 -1.5)'}>
          <rect
            transform={transform}
            width={width}
            height={height}
            rx="2.2"
            fill="var(--border-strong)"
            stroke="var(--foreground-muted)"
            strokeWidth=".85"
          />
        </g>
        <g transform={transform}>
          <rect
            width={width}
            height={height}
            rx="2"
            fill="var(--surface)"
            stroke="var(--foreground-muted)"
            strokeWidth=".9"
          />
          <rect
            x="1.6"
            y="1.6"
            width={width - 3.2}
            height={height - 3.2}
            rx="1"
            fill={`url(#${screenGrad})`}
            stroke={accentColor}
            strokeOpacity=".75"
            strokeWidth=".6"
          />
          {kind === 'mobile' ? (
            <>
              <rect x="5" y="2" width="6" height="1.6" rx=".8" fill="var(--surface)" />
              <circle cx="8" cy="12" r="3" stroke={accentColor} />
              <circle cx="8" cy="12" r="1.2" fill={accentColor} />
              <path d="M4 19h8m-7 3h6m-5 5h4" stroke={accentColor} />
            </>
          ) : (
            <>
              <path d="M5 5h7M5 8h4" stroke={accentColor} strokeWidth="1.1" />
              <path d="m5 15 6-4 5 2 6-6 5 2" stroke={accentColor} strokeWidth="1.2" />
              <circle cx="22" cy="7" r="1.8" fill={accentColor} />
            </>
          )}
        </g>
      </svg>
    );
  }

  if (kind === 'server') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 48 48"
        fill="none"
        aria-hidden="true"
        className={cn('shrink-0', className)}
      >
        <defs>
          <linearGradient
            id={screenGrad}
            x1="12"
            y1="8"
            x2="36"
            y2="38"
            gradientUnits="userSpaceOnUse"
          >
            <stop stopColor={accentColor} stopOpacity="0.28" />
            <stop offset="1" stopColor={accentColor} stopOpacity="0.06" />
          </linearGradient>
        </defs>
        <ellipse cx="24" cy="42" rx="14" ry="3" fill="var(--foreground)" fillOpacity="0.08" />
        {/* Bottom tier */}
        <path
          d="M10 31L24 38L38 31V35L24 42L10 35V31Z"
          fill="var(--surface-elevated)"
          stroke="var(--border-strong)"
          strokeWidth="1.1"
          strokeLinejoin="round"
        />
        <path
          d="M10 31L24 24L38 31L24 38L10 31Z"
          fill="var(--surface)"
          stroke="var(--border)"
          strokeWidth="1"
          strokeLinejoin="round"
        />
        {/* Mid tier */}
        <path
          d="M10 22L24 29L38 22V26L24 33L10 26V22Z"
          fill="var(--surface-elevated)"
          stroke="var(--border-strong)"
          strokeWidth="1.1"
          strokeLinejoin="round"
        />
        <path
          d="M10 22L24 15L38 22L24 29L10 22Z"
          fill="var(--surface)"
          stroke="var(--border)"
          strokeWidth="1"
          strokeLinejoin="round"
        />
        {/* Top tier */}
        <path
          d="M10 13L24 20L38 13V17L24 24L10 17V13Z"
          fill="var(--surface-elevated)"
          stroke="var(--border-strong)"
          strokeWidth="1.1"
          strokeLinejoin="round"
        />
        <path
          d="M10 13L24 6L38 13L24 20L10 13Z"
          fill={`url(#${screenGrad})`}
          stroke={accentColor}
          strokeOpacity="0.55"
          strokeWidth="1.1"
          strokeLinejoin="round"
        />
        {/* Status LEDs */}
        <circle cx="15" cy="17.5" r="1.2" fill={accentColor} />
        <circle cx="15" cy="26.5" r="1.2" fill={accentColor} fillOpacity="0.7" />
        <circle cx="15" cy="35.5" r="1.2" fill={accentColor} fillOpacity="0.5" />
      </svg>
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      aria-hidden="true"
      className={cn('shrink-0', className)}
    >
      <defs>
        <linearGradient
          id={screenGrad}
          x1="12"
          y1="8"
          x2="36"
          y2="32"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor={accentColor} stopOpacity="0.28" />
          <stop offset="1" stopColor={accentColor} stopOpacity="0.06" />
        </linearGradient>
      </defs>
      <ellipse cx="24" cy="41.5" rx="12" ry="2.8" fill="var(--foreground)" fillOpacity="0.08" />
      <path
        d="M11 16L24 9L37 16L24 23L11 16Z"
        fill={`url(#${screenGrad})`}
        stroke={accentColor}
        strokeOpacity="0.55"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <path
        d="M11 16L24 23V38L11 31V16Z"
        fill="var(--surface)"
        stroke="var(--border-strong)"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <path
        d="M24 23L37 16V31L24 38V23Z"
        fill="var(--surface-elevated)"
        stroke="var(--border-strong)"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <circle cx="24" cy="16" r="2" fill={accentColor} />
    </svg>
  );
}
