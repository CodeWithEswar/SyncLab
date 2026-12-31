import type { CSSProperties } from 'react';

export const AVATAR_PALETTE_IDS = [
  'indigo',
  'teal',
  'rose',
  'sunset',
  'violet',
  'ocean',
  'emerald',
  'amber',
  'slate',
  'graphite',
  'cyan',
  'azure',
  'amethyst',
  'forest',
  'copper',
  'coral',
  'crimson',
  'ruby',
  'magenta',
  'orchid',
  'cobalt',
  'cerulean',
  'mint',
  'olive',
  'bronze',
  'obsidian',
] as const;

export type AvatarPaletteId = (typeof AVATAR_PALETTE_IDS)[number];

export interface AvatarPaletteDefinition {
  readonly id: AvatarPaletteId;
  readonly label: string;
  readonly highlight: string;
  readonly baseA: string;
  readonly baseB: string;
  readonly baseC: string;
  readonly depth: string;
}

export const AVATAR_PALETTES: readonly AvatarPaletteDefinition[] = [
  {
    id: 'indigo',
    label: 'Indigo',
    highlight: '#c7d2fe',
    baseA: '#6366f1',
    baseB: '#4f46e5',
    baseC: '#312e81',
    depth: '#1e1b4b',
  },
  {
    id: 'teal',
    label: 'Teal',
    highlight: '#99f6e4',
    baseA: '#14b8a6',
    baseB: '#0d9488',
    baseC: '#115e59',
    depth: '#042f2e',
  },
  {
    id: 'rose',
    label: 'Rose',
    highlight: '#fecdd3',
    baseA: '#f43f5e',
    baseB: '#e11d48',
    baseC: '#9f1239',
    depth: '#4c0519',
  },
  {
    id: 'sunset',
    label: 'Sunset',
    highlight: '#fed7aa',
    baseA: '#fb923c',
    baseB: '#f43f5e',
    baseC: '#9333ea',
    depth: '#3b0764',
  },
  {
    id: 'violet',
    label: 'Violet',
    highlight: '#ddd6fe',
    baseA: '#8b5cf6',
    baseB: '#7c3aed',
    baseC: '#5b21b6',
    depth: '#2e1065',
  },
  {
    id: 'ocean',
    label: 'Ocean',
    highlight: '#bae6fd',
    baseA: '#0ea5e9',
    baseB: '#2563eb',
    baseC: '#1e3a8a',
    depth: '#0f172a',
  },
  {
    id: 'emerald',
    label: 'Emerald',
    highlight: '#a7f3d0',
    baseA: '#10b981',
    baseB: '#059669',
    baseC: '#065f46',
    depth: '#022c22',
  },
  {
    id: 'amber',
    label: 'Amber',
    highlight: '#fde68a',
    baseA: '#f59e0b',
    baseB: '#ea580c',
    baseC: '#9a3412',
    depth: '#431407',
  },
  {
    id: 'slate',
    label: 'Slate',
    highlight: '#e2e8f0',
    baseA: '#64748b',
    baseB: '#475569',
    baseC: '#1e293b',
    depth: '#0f172a',
  },
  {
    id: 'graphite',
    label: 'Graphite',
    highlight: '#d4d4d8',
    baseA: '#52525b',
    baseB: '#27272a',
    baseC: '#18181b',
    depth: '#09090b',
  },
  {
    id: 'cyan',
    label: 'Cyan',
    highlight: '#a5f3fc',
    baseA: '#06b6d4',
    baseB: '#0891b2',
    baseC: '#155e75',
    depth: '#083344',
  },
  {
    id: 'azure',
    label: 'Azure',
    highlight: '#bfdbfe',
    baseA: '#3b82f6',
    baseB: '#1d4ed8',
    baseC: '#1e40af',
    depth: '#172554',
  },
  {
    id: 'amethyst',
    label: 'Amethyst',
    highlight: '#f5d0fe',
    baseA: '#d946ef',
    baseB: '#a21caf',
    baseC: '#701a75',
    depth: '#4a044e',
  },
  {
    id: 'forest',
    label: 'Forest',
    highlight: '#bbf7d0',
    baseA: '#22c55e',
    baseB: '#15803d',
    baseC: '#166534',
    depth: '#052e16',
  },
  {
    id: 'copper',
    label: 'Copper',
    highlight: '#fed7aa',
    baseA: '#d97706',
    baseB: '#b45309',
    baseC: '#78350f',
    depth: '#451a03',
  },
  {
    id: 'coral',
    label: 'Coral',
    highlight: '#fecaca',
    baseA: '#fb7185',
    baseB: '#ef4444',
    baseC: '#b91c1c',
    depth: '#450a0a',
  },
  {
    id: 'crimson',
    label: 'Crimson',
    highlight: '#fda4af',
    baseA: '#e11d48',
    baseB: '#be123c',
    baseC: '#881337',
    depth: '#3b0719',
  },
  {
    id: 'ruby',
    label: 'Ruby',
    highlight: '#fbcfe8',
    baseA: '#ec4899',
    baseB: '#be185d',
    baseC: '#831843',
    depth: '#3f0722',
  },
  {
    id: 'magenta',
    label: 'Magenta',
    highlight: '#f5d0fe',
    baseA: '#e879f9',
    baseB: '#c026d3',
    baseC: '#86198f',
    depth: '#4a044e',
  },
  {
    id: 'orchid',
    label: 'Orchid',
    highlight: '#e9d5ff',
    baseA: '#c084fc',
    baseB: '#9333ea',
    baseC: '#6b21a8',
    depth: '#3b0764',
  },
  {
    id: 'cobalt',
    label: 'Cobalt',
    highlight: '#bfdbfe',
    baseA: '#2563eb',
    baseB: '#1d4ed8',
    baseC: '#1e3a8a',
    depth: '#0f172a',
  },
  {
    id: 'cerulean',
    label: 'Cerulean',
    highlight: '#bae6fd',
    baseA: '#0284c7',
    baseB: '#0369a1',
    baseC: '#0c4a6e',
    depth: '#082f49',
  },
  {
    id: 'mint',
    label: 'Mint',
    highlight: '#a7f3d0',
    baseA: '#34d399',
    baseB: '#059669',
    baseC: '#047857',
    depth: '#022c22',
  },
  {
    id: 'olive',
    label: 'Olive',
    highlight: '#d9f99d',
    baseA: '#84cc16',
    baseB: '#65a30d',
    baseC: '#3f6212',
    depth: '#1a2e05',
  },
  {
    id: 'bronze',
    label: 'Bronze',
    highlight: '#fde68a',
    baseA: '#ca8a04',
    baseB: '#a16207',
    baseC: '#713f12',
    depth: '#3b1d06',
  },
  {
    id: 'obsidian',
    label: 'Obsidian',
    highlight: '#a1a1aa',
    baseA: '#52525b',
    baseB: '#27272a',
    baseC: '#18181b',
    depth: '#09090b',
  },
];

const PALETTE_BY_ID: Readonly<Record<AvatarPaletteId, AvatarPaletteDefinition>> =
  AVATAR_PALETTES.reduce(
    (acc, palette) => {
      acc[palette.id] = palette;
      return acc;
    },
    {} as Record<AvatarPaletteId, AvatarPaletteDefinition>,
  );

/**
 * Deterministic 32-bit FNV-1a hash — never uses Math.random() so avatars remain
 * stable across renders, routes, refreshes, devices, and themes.
 */
export function hashAvatarSeed(seed: string): number {
  let hash = 2166136261;
  const input = seed.length > 0 ? seed : 'synclab-avatar';
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function resolveAvatarPalette(
  seed: string,
  paletteId?: AvatarPaletteId | null,
): AvatarPaletteDefinition {
  if (paletteId && paletteId in PALETTE_BY_ID) {
    return PALETTE_BY_ID[paletteId];
  }
  const hash = hashAvatarSeed(seed);
  return AVATAR_PALETTES[hash % AVATAR_PALETTES.length] ?? PALETTE_BY_ID.indigo;
}

/**
 * Generates a layered, 3D-style abstract spherical gradient CSS style using
 * only lightweight CSS gradients (no WebGL, Three.js, or external API calls).
 */
export function getAvatarGradientStyle(
  seed: string,
  paletteId?: AvatarPaletteId | null,
): CSSProperties {
  const hash = hashAvatarSeed(seed);
  const palette = resolveAvatarPalette(seed, paletteId);

  const specX = 22 + (hash % 24);
  const specY = 16 + ((hash >>> 5) % 20);
  const orbX = 62 + ((hash >>> 10) % 24);
  const orbY = 64 + ((hash >>> 15) % 24);
  const angle = 115 + ((hash >>> 20) % 130);

  return {
    backgroundImage: [
      `radial-gradient(circle at ${specX}% ${specY}%, ${palette.highlight} 0%, transparent 48%)`,
      `radial-gradient(circle at ${orbX}% ${orbY}%, ${palette.baseC} 0%, transparent 62%)`,
      `radial-gradient(circle at 50% 100%, ${palette.depth} 0%, transparent 58%)`,
      `linear-gradient(${angle}deg, ${palette.baseA} 0%, ${palette.baseB} 52%, ${palette.depth} 100%)`,
    ].join(', '),
    boxShadow: 'inset 0 1px 1px rgb(255 255 255 / 0.35), inset 0 -2px 5px rgb(0 0 0 / 0.32)',
  };
}

const SAFE_RASTER_DATA_PREFIXES = [
  'data:image/png;base64,',
  'data:image/jpeg;base64,',
  'data:image/webp;base64,',
] as const;

/**
 * Validates avatar image sources before rendering — permits only `https:` URLs
 * and safe raster base64 data URIs (blocks `javascript:`, `http:`, and SVG).
 */
export function isSafeAvatarUrl(src: string | null | undefined): string | null {
  if (!src) return null;
  const trimmed = src.trim();
  if (trimmed.length === 0) return null;

  const lower = trimmed.toLowerCase();
  if (SAFE_RASTER_DATA_PREFIXES.some((prefix) => lower.startsWith(prefix))) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') {
      return trimmed;
    }
    return null;
  } catch {
    return null;
  }
}
