/**
 * Shared framework-independent workspace avatar configuration contract used by
 * `@synclab/api` and `@synclab/web`. Values match `@synclab/ui`'s
 * `AVATAR_PALETTE_IDS` and `WORKSPACE_GEOMETRY_IDS` (verified by unit tests).
 */

export const WORKSPACE_AVATAR_PALETTE_IDS = [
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

export type WorkspaceAvatarPaletteId = (typeof WORKSPACE_AVATAR_PALETTE_IDS)[number];

export const WORKSPACE_AVATAR_GEOMETRY_IDS = [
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

export type WorkspaceAvatarGeometryId = (typeof WORKSPACE_AVATAR_GEOMETRY_IDS)[number];

export const WORKSPACE_AVATAR_VARIATION_MAX = 9999;

export interface WorkspaceAvatarConfig {
  readonly palette: WorkspaceAvatarPaletteId | null;
  readonly geometry: WorkspaceAvatarGeometryId | null;
  readonly variation: number;
}

export const DEFAULT_WORKSPACE_AVATAR_CONFIG: WorkspaceAvatarConfig = {
  palette: null,
  geometry: null,
  variation: 0,
};

const PALETTE_SET: ReadonlySet<string> = new Set(WORKSPACE_AVATAR_PALETTE_IDS);
const GEOMETRY_SET: ReadonlySet<string> = new Set(WORKSPACE_AVATAR_GEOMETRY_IDS);

export function isDefaultWorkspaceAvatarConfig(
  config: WorkspaceAvatarConfig | null | undefined,
): boolean {
  if (!config) return true;
  return config.palette === null && config.geometry === null && config.variation === 0;
}

/**
 * Safely parses untrusted JSONB / API payloads into a validated `WorkspaceAvatarConfig`
 * or `null` when absent or default. Never throws on malformed historical rows.
 */
export function parseWorkspaceAvatarConfig(raw: unknown): WorkspaceAvatarConfig | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  const paletteRaw = obj['palette'];
  const geometryRaw = obj['geometry'];
  const variationRaw = obj['variation'];

  const palette: WorkspaceAvatarPaletteId | null =
    typeof paletteRaw === 'string' && PALETTE_SET.has(paletteRaw)
      ? (paletteRaw as WorkspaceAvatarPaletteId)
      : null;
  const geometry: WorkspaceAvatarGeometryId | null =
    typeof geometryRaw === 'string' && GEOMETRY_SET.has(geometryRaw)
      ? (geometryRaw as WorkspaceAvatarGeometryId)
      : null;
  const variation =
    typeof variationRaw === 'number' &&
    Number.isInteger(variationRaw) &&
    variationRaw >= 0 &&
    variationRaw <= WORKSPACE_AVATAR_VARIATION_MAX
      ? variationRaw
      : 0;

  if (palette === null && geometry === null && variation === 0) {
    return null;
  }
  return { palette, geometry, variation };
}
