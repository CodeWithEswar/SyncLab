import type { HTMLAttributes } from 'react';
import { cn } from '../../utils/cn.js';
import {
  AVATAR_PALETTE_IDS,
  getAvatarGradientStyle,
  type AvatarPaletteId,
} from './avatar-gradient.js';

export interface ProjectAvatarProps extends Omit<HTMLAttributes<HTMLSpanElement>, 'children'> {
  readonly name: string;
  readonly size?: 'xs' | 'sm' | 'default' | 'lg' | 'xl' | '2xl';
}

const PROJECT_SIZE_CLASS: Readonly<Record<NonNullable<ProjectAvatarProps['size']>, string>> = {
  xs: 'size-6 rounded-[6px] text-[0.625rem]',
  sm: 'size-7 rounded-[8px] text-[0.6875rem]',
  default: 'size-8 rounded-[9px] text-[0.75rem]',
  lg: 'size-9 rounded-[10px] text-[0.8125rem]',
  xl: 'size-12 rounded-[13px] text-[1rem]',
  '2xl': 'size-16 rounded-[16px] text-[1.375rem]',
};

/**
 * Extracts up to 2 uppercase initials from space-separated words in a project name.
 * Examples: "Sync" -> "S", "CRDT Engine" -> "CE", "Offline Replica Lab" -> "OR".
 */
export function getProjectInitials(name: string): string {
  const words = name
    .trim()
    .split(/\s+/)
    .filter((word) => word.length > 0);
  if (words.length === 0) return 'P';
  const firstChar = Array.from(words[0] ?? '')[0] ?? 'P';
  if (words.length === 1) return firstChar.toUpperCase();
  const secondChar = Array.from(words[1] ?? '')[0] ?? '';
  return `${firstChar}${secondChar}`.toUpperCase();
}

function paletteForInitials(initials: string): AvatarPaletteId | null {
  const firstCode = initials.charCodeAt(0);
  if (firstCode >= 65 && firstCode <= 90) {
    // Exact 1-to-1 mapping across all 26 letters A–Z -> 26 curated 3D gradient palettes.
    const index = firstCode - 65;
    return AVATAR_PALETTE_IDS[index] ?? null;
  }
  return null;
}

/**
 * Auto-generated, non-editable rounded-square 3D gradient avatar for SyncLab projects.
 * Each starting letter A–Z maps 1-to-1 to its own curated 3D gradient palette
 * with distinct lighting direction per 1–2 letter initial combination.
 */
export function ProjectAvatar({
  name,
  size = 'default',
  className,
  style,
  ...props
}: ProjectAvatarProps) {
  const initials = getProjectInitials(name);
  const paletteId = paletteForInitials(initials);
  const gradientStyle = getAvatarGradientStyle(`proj-init:${initials}`, paletteId);

  return (
    <span
      role="img"
      aria-label={name.trim() || 'Project'}
      style={{ ...gradientStyle, ...style }}
      className={cn(
        'relative inline-flex shrink-0 items-center justify-center overflow-hidden border border-white/20 font-bold tracking-[-0.02em] text-white select-none shadow-[inset_0_1px_0_rgb(255_255_255_/_0.32),inset_0_-1px_0_rgb(0_0_0_/_0.25)]',
        PROJECT_SIZE_CLASS[size],
        className,
      )}
      {...props}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/28 to-transparent"
      />
      <span className="relative z-10 leading-none drop-shadow-[0_1px_2px_rgb(0_0_0_/_0.35)]">
        {initials}
      </span>
    </span>
  );
}
