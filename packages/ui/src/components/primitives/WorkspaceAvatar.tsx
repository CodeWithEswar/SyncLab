import { useState, type HTMLAttributes } from 'react';
import { cn } from '../../utils/cn.js';
import {
  getAvatarGradientStyle,
  hashAvatarSeed,
  isSafeAvatarUrl,
  type AvatarPaletteId,
} from './avatar-gradient.js';

export const WORKSPACE_GEOMETRY_IDS = [
  'cubes',
  'blocks',
  'panels',
  'orbit',
  'prism',
  'grid',
  'ribbon',
  'diamond',
  'waves',
  'beacon',
] as const;

export type WorkspaceGeometryId = (typeof WORKSPACE_GEOMETRY_IDS)[number];

export interface WorkspaceGeometryMeta {
  readonly id: WorkspaceGeometryId;
  readonly label: string;
}

export const WORKSPACE_GEOMETRIES: readonly WorkspaceGeometryMeta[] = [
  { id: 'cubes', label: 'Cubes' },
  { id: 'blocks', label: 'Blocks' },
  { id: 'panels', label: 'Panels' },
  { id: 'orbit', label: 'Orbit' },
  { id: 'prism', label: 'Prism' },
  { id: 'grid', label: 'Grid' },
  { id: 'ribbon', label: 'Ribbon' },
  { id: 'diamond', label: 'Diamond' },
  { id: 'waves', label: 'Waves' },
  { id: 'beacon', label: 'Beacon' },
];

export function resolveWorkspaceGeometry(
  seed: string,
  override?: WorkspaceGeometryId | null,
): WorkspaceGeometryId {
  if (override && WORKSPACE_GEOMETRY_IDS.includes(override)) {
    return override;
  }
  const hash = hashAvatarSeed(`ws-geo:${seed}`);
  return WORKSPACE_GEOMETRY_IDS[hash % WORKSPACE_GEOMETRY_IDS.length] ?? 'cubes';
}

function GeometryArtwork({
  geometry,
  rotation,
}: {
  readonly geometry: WorkspaceGeometryId;
  readonly rotation: number;
}) {
  const transform = rotation !== 0 ? `rotate(${rotation} 16 16)` : undefined;

  return (
    <svg
      viewBox="0 0 32 32"
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full"
    >
      <g transform={transform}>
        {geometry === 'cubes' ? (
          <>
            <polygon points="16,5 25,10 16,15 7,10" fill="rgb(255 255 255 / 0.42)" />
            <polygon points="7,10 16,15 16,26 7,21" fill="rgb(255 255 255 / 0.22)" />
            <polygon points="25,10 16,15 16,26 25,21" fill="rgb(0 0 0 / 0.24)" />
          </>
        ) : geometry === 'blocks' ? (
          <>
            <rect x="6" y="6" width="11" height="11" rx="2.5" fill="rgb(255 255 255 / 0.4)" />
            <rect x="15" y="15" width="11" height="11" rx="2.5" fill="rgb(255 255 255 / 0.24)" />
            <rect x="15" y="15" width="2" height="2" rx="0.5" fill="rgb(255 255 255 / 0.55)" />
          </>
        ) : geometry === 'panels' ? (
          <>
            <rect x="7" y="7" width="14" height="14" rx="3" fill="rgb(255 255 255 / 0.16)" />
            <rect x="10" y="10" width="14" height="14" rx="3" fill="rgb(255 255 255 / 0.28)" />
            <rect x="13" y="13" width="12" height="12" rx="3" fill="rgb(255 255 255 / 0.42)" />
          </>
        ) : geometry === 'orbit' ? (
          <>
            <ellipse
              cx="16"
              cy="16"
              rx="11"
              ry="4.8"
              transform="rotate(-24 16 16)"
              fill="none"
              stroke="rgb(255 255 255 / 0.42)"
              strokeWidth="2.2"
            />
            <circle cx="16" cy="16" r="5.2" fill="rgb(255 255 255 / 0.46)" />
            <circle cx="24" cy="11.5" r="2" fill="rgb(255 255 255 / 0.72)" />
          </>
        ) : geometry === 'prism' ? (
          <>
            <polygon points="16,5 26,23 6,23" fill="rgb(255 255 255 / 0.24)" />
            <polygon points="16,5 26,23 16,23" fill="rgb(255 255 255 / 0.36)" />
            <polygon points="16,13 21,23 11,23" fill="rgb(0 0 0 / 0.16)" />
          </>
        ) : geometry === 'grid' ? (
          <>
            <rect x="6.5" y="6.5" width="8.5" height="8.5" rx="2" fill="rgb(255 255 255 / 0.46)" />
            <rect x="17" y="6.5" width="8.5" height="8.5" rx="2" fill="rgb(255 255 255 / 0.22)" />
            <rect x="6.5" y="17" width="8.5" height="8.5" rx="2" fill="rgb(255 255 255 / 0.22)" />
            <rect x="17" y="17" width="8.5" height="8.5" rx="2" fill="rgb(255 255 255 / 0.36)" />
          </>
        ) : geometry === 'ribbon' ? (
          <>
            <path
              d="M4 20 L13 9 L20 16 L28 7"
              fill="none"
              stroke="rgb(255 255 255 / 0.44)"
              strokeWidth="4.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M4 25 L13 14 L20 21 L28 12"
              fill="none"
              stroke="rgb(255 255 255 / 0.18)"
              strokeWidth="3.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </>
        ) : geometry === 'diamond' ? (
          <>
            <polygon points="16,4 27,16 16,28 5,16" fill="rgb(255 255 255 / 0.22)" />
            <polygon points="16,4 27,16 16,16" fill="rgb(255 255 255 / 0.42)" />
            <polygon points="16,16 27,16 16,28" fill="rgb(0 0 0 / 0.2)" />
          </>
        ) : geometry === 'waves' ? (
          <>
            <path
              d="M-2 18 C6 11, 14 23, 22 16 C27 12, 31 15, 34 13 L34 34 L-2 34 Z"
              fill="rgb(255 255 255 / 0.22)"
            />
            <path
              d="M-2 23 C7 16, 15 27, 24 20 C28 17, 31 20, 34 19 L34 34 L-2 34 Z"
              fill="rgb(255 255 255 / 0.36)"
            />
          </>
        ) : (
          <>
            <rect
              x="5.5"
              y="5.5"
              width="21"
              height="21"
              rx="6"
              fill="none"
              stroke="rgb(255 255 255 / 0.26)"
              strokeWidth="2"
            />
            <rect x="10.5" y="10.5" width="11" height="11" rx="3" fill="rgb(255 255 255 / 0.46)" />
          </>
        )}
      </g>
    </svg>
  );
}

export interface WorkspaceAvatarProps extends HTMLAttributes<HTMLSpanElement> {
  readonly name: string;
  /** Stable non-PII seed (prefer workspace.id so renaming never alters the avatar). */
  readonly seed?: string | undefined;
  readonly src?: string | null | undefined;
  readonly palette?: AvatarPaletteId | null | undefined;
  readonly geometry?: WorkspaceGeometryId | null | undefined;
  readonly variant?: 'auto' | 'generated' | 'initials';
  readonly size?: 'xs' | 'sm' | 'default' | 'lg' | 'xl' | '2xl';
}

const WORKSPACE_SIZE_CLASS: Readonly<Record<NonNullable<WorkspaceAvatarProps['size']>, string>> = {
  xs: 'size-6 rounded-[6px] text-[0.625rem]',
  sm: 'size-7 rounded-[8px] text-[0.6875rem]',
  default: 'size-8 rounded-[9px] text-xs',
  lg: 'size-10 rounded-[11px] text-sm',
  xl: 'size-14 rounded-[14px] text-lg',
  '2xl': 'size-[5.5rem] rounded-[20px] text-2xl',
};

function getWorkspaceInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter((part) => part.length > 0);
  const first = parts[0]?.[0] ?? 'W';
  const second = parts.length > 1 ? (parts[1]?.[0] ?? '') : '';
  return (first + second).toUpperCase();
}

/**
 * Rounded-square geometric identity avatar for SyncLab workspaces.
 * Visually distinct from circular user avatars, deterministic offline,
 * zero external API requests, and safe HTTPS/raster fallback handling.
 */
export function WorkspaceAvatar({
  name,
  seed,
  src,
  palette,
  geometry,
  variant = 'auto',
  size = 'default',
  className,
  style,
  ...props
}: WorkspaceAvatarProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const safeSrc = variant === 'auto' ? isSafeAvatarUrl(src) : null;
  const showImage = Boolean(safeSrc && safeSrc !== failedSrc);
  const resolvedSeed = seed && seed.trim().length > 0 ? seed : name;
  const hash = hashAvatarSeed(`ws-rot:${resolvedSeed}`);
  const resolvedGeometry = resolveWorkspaceGeometry(resolvedSeed, geometry);
  const rotation =
    resolvedGeometry === 'cubes' || resolvedGeometry === 'waves' ? 0 : ((hash % 4) - 1) * 15;

  const gradientStyle =
    !showImage && variant !== 'initials'
      ? getAvatarGradientStyle(`ws:${resolvedSeed}`, palette)
      : {};

  return (
    <span
      role="img"
      aria-label={name}
      style={{ ...gradientStyle, ...style }}
      className={cn(
        'relative inline-flex shrink-0 items-center justify-center overflow-hidden border border-white/20 bg-[var(--surface-elevated)] font-semibold text-white select-none',
        WORKSPACE_SIZE_CLASS[size],
        className,
      )}
      {...props}
    >
      {showImage && safeSrc ? (
        <img
          src={safeSrc}
          alt=""
          draggable={false}
          referrerPolicy="no-referrer"
          onError={() => setFailedSrc(safeSrc)}
          className="h-full w-full object-cover"
        />
      ) : variant === 'initials' ? (
        <span>{getWorkspaceInitials(name)}</span>
      ) : (
        <>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/25 to-transparent"
          />
          <GeometryArtwork geometry={resolvedGeometry} rotation={rotation} />
        </>
      )}
    </span>
  );
}
