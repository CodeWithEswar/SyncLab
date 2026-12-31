import { useCallback, useEffect, useMemo, useState } from 'react';
import { z } from 'zod';
import { isDefaultWorkspaceAvatarConfig, type WorkspaceAvatarConfig } from '@synclab/permissions';
import {
  AVATAR_PALETTE_IDS,
  WORKSPACE_GEOMETRY_IDS,
  isSafeAvatarUrl,
  type AvatarPaletteId,
  type WorkspaceGeometryId,
} from '@synclab/ui';

export type WorkspaceAvatarMode = 'generated' | 'custom';

const WORKSPACE_AVATAR_EVENT = 'synclab-workspace-avatar-prefs-updated';

const workspaceAvatarPrefsSchema = z.object({
  mode: z.enum(['generated', 'custom']).default('generated'),
  palette: z.enum(AVATAR_PALETTE_IDS).nullable().default(null),
  geometry: z.enum(WORKSPACE_GEOMETRY_IDS).nullable().default(null),
  variation: z.number().int().min(0).max(9999).default(0),
  customDataUrl: z.string().nullable().default(null),
});

export type WorkspaceAvatarPreferences = z.infer<typeof workspaceAvatarPrefsSchema>;

export const DEFAULT_WORKSPACE_AVATAR_PREFS: WorkspaceAvatarPreferences = {
  mode: 'generated',
  palette: null,
  geometry: null,
  variation: 0,
  customDataUrl: null,
};

export function avatarConfigToPreferences(
  config: WorkspaceAvatarConfig | null | undefined,
): WorkspaceAvatarPreferences {
  if (!config || isDefaultWorkspaceAvatarConfig(config)) {
    return DEFAULT_WORKSPACE_AVATAR_PREFS;
  }
  return {
    mode: 'generated',
    palette: config.palette,
    geometry: config.geometry,
    variation: config.variation,
    customDataUrl: null,
  };
}

export function preferencesToAvatarConfig(
  prefs: Pick<WorkspaceAvatarPreferences, 'palette' | 'geometry' | 'variation'>,
): WorkspaceAvatarConfig | null {
  if (prefs.palette === null && prefs.geometry === null && prefs.variation === 0) {
    return null;
  }
  return {
    palette: prefs.palette,
    geometry: prefs.geometry,
    variation: prefs.variation,
  };
}

function keyForWorkspace(workspaceId: string): string {
  return `synclab-workspace-avatar:${workspaceId}`;
}

export function loadWorkspaceAvatarPreferences(
  workspaceId: string | null | undefined,
): WorkspaceAvatarPreferences {
  if (!workspaceId || typeof window === 'undefined') return DEFAULT_WORKSPACE_AVATAR_PREFS;
  try {
    const raw = window.localStorage.getItem(keyForWorkspace(workspaceId));
    if (!raw) return DEFAULT_WORKSPACE_AVATAR_PREFS;
    const result = workspaceAvatarPrefsSchema.safeParse(JSON.parse(raw));
    if (!result.success) return DEFAULT_WORKSPACE_AVATAR_PREFS;
    return {
      ...result.data,
      customDataUrl: isSafeAvatarUrl(result.data.customDataUrl),
    };
  } catch {
    return DEFAULT_WORKSPACE_AVATAR_PREFS;
  }
}

export function saveWorkspaceAvatarPreferences(
  workspaceId: string,
  next: WorkspaceAvatarPreferences,
): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(keyForWorkspace(workspaceId), JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(WORKSPACE_AVATAR_EVENT, { detail: { workspaceId } }));
  } catch {
    // Ignore storage quota or private-browsing failures.
  }
}

export function clearWorkspaceAvatarPreferences(workspaceId: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(keyForWorkspace(workspaceId));
    window.dispatchEvent(new CustomEvent(WORKSPACE_AVATAR_EVENT, { detail: { workspaceId } }));
  } catch {
    // Ignore storage errors.
  }
}

export interface ResolvedWorkspaceAvatarProps {
  readonly src: string | null;
  readonly seed: string;
  readonly palette: AvatarPaletteId | null;
  readonly geometry: WorkspaceGeometryId | null;
  readonly variant: 'auto' | 'generated';
}

export function resolveWorkspaceAvatar({
  workspaceId,
  name,
  prefs,
  logoUrl,
}: {
  readonly workspaceId: string | null | undefined;
  readonly name: string;
  readonly prefs: WorkspaceAvatarPreferences;
  readonly logoUrl?: string | null | undefined;
}): ResolvedWorkspaceAvatarProps {
  const baseSeed = workspaceId && workspaceId.trim().length > 0 ? workspaceId : name;
  const seed = prefs.variation > 0 ? `${baseSeed}:v${prefs.variation}` : baseSeed;

  if (prefs.mode === 'custom') {
    const safeCustom = isSafeAvatarUrl(prefs.customDataUrl);
    if (safeCustom) {
      return {
        src: safeCustom,
        seed,
        palette: prefs.palette,
        geometry: prefs.geometry,
        variant: 'auto',
      };
    }
  }

  const safeLogo = isSafeAvatarUrl(logoUrl);
  if (safeLogo && prefs.mode !== 'generated') {
    return {
      src: safeLogo,
      seed,
      palette: prefs.palette,
      geometry: prefs.geometry,
      variant: 'auto',
    };
  }

  return {
    src: null,
    seed,
    palette: prefs.palette,
    geometry: prefs.geometry,
    variant: 'generated',
  };
}

/**
 * Per-workspace reactive avatar preferences hook (strictly isolated by workspaceId).
 * Persists locally in the browser until cloud workspace avatar storage is approved.
 */
export function useWorkspaceAvatarPreferences(workspaceId: string | null | undefined) {
  const [prefs, setPrefs] = useState<WorkspaceAvatarPreferences>(() =>
    loadWorkspaceAvatarPreferences(workspaceId),
  );

  useEffect(() => {
    setPrefs(loadWorkspaceAvatarPreferences(workspaceId));
    if (!workspaceId || typeof window === 'undefined') return undefined;

    const key = keyForWorkspace(workspaceId);
    const onCustom = (event: Event) => {
      const detail = (event as CustomEvent<{ workspaceId?: string }>).detail;
      if (!detail || detail.workspaceId === workspaceId) {
        setPrefs(loadWorkspaceAvatarPreferences(workspaceId));
      }
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === key) {
        setPrefs(loadWorkspaceAvatarPreferences(workspaceId));
      }
    };

    window.addEventListener(WORKSPACE_AVATAR_EVENT, onCustom);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(WORKSPACE_AVATAR_EVENT, onCustom);
      window.removeEventListener('storage', onStorage);
    };
  }, [workspaceId]);

  const update = useCallback(
    (patch: Partial<WorkspaceAvatarPreferences>) => {
      if (!workspaceId) return;
      const current = loadWorkspaceAvatarPreferences(workspaceId);
      const next: WorkspaceAvatarPreferences = {
        ...current,
        ...patch,
        customDataUrl:
          patch.customDataUrl !== undefined
            ? isSafeAvatarUrl(patch.customDataUrl)
            : current.customDataUrl,
      };
      setPrefs(next);
      saveWorkspaceAvatarPreferences(workspaceId, next);
    },
    [workspaceId],
  );

  const reset = useCallback(() => {
    if (!workspaceId) return;
    clearWorkspaceAvatarPreferences(workspaceId);
    setPrefs(DEFAULT_WORKSPACE_AVATAR_PREFS);
  }, [workspaceId]);

  return useMemo(() => ({ prefs, update, reset }), [prefs, update, reset]);
}
