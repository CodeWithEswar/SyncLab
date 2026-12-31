import { useCallback, useEffect, useMemo, useState } from 'react';
import { z } from 'zod';
import { AVATAR_PALETTE_IDS, isSafeAvatarUrl, type AvatarPaletteId } from '@synclab/ui';

export type AvatarMode = 'provider' | 'generated' | 'custom';

const MAX_AVATAR_BYTES = 256 * 1024;
const ALLOWED_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const AVATAR_UPDATE_EVENT = 'synclab-avatar-prefs-updated';

const avatarPrefsSchema = z.object({
  mode: z.enum(['provider', 'generated', 'custom']).default('provider'),
  palette: z.enum(AVATAR_PALETTE_IDS).nullable().default(null),
  variation: z.number().int().min(0).max(9999).default(0),
  customDataUrl: z.string().nullable().default(null),
});

export type AvatarPreferences = z.infer<typeof avatarPrefsSchema>;

export const DEFAULT_AVATAR_PREFERENCES: AvatarPreferences = {
  mode: 'provider',
  palette: null,
  variation: 0,
  customDataUrl: null,
};

function storageKeyForUser(userId: string): string {
  return `synclab-avatar-prefs:${userId}`;
}

export function loadAvatarPreferences(userId: string | null | undefined): AvatarPreferences {
  if (!userId || typeof window === 'undefined') return DEFAULT_AVATAR_PREFERENCES;
  try {
    const raw = window.localStorage.getItem(storageKeyForUser(userId));
    if (!raw) return DEFAULT_AVATAR_PREFERENCES;
    const parsed: unknown = JSON.parse(raw);
    const result = avatarPrefsSchema.safeParse(parsed);
    if (!result.success) return DEFAULT_AVATAR_PREFERENCES;
    return {
      ...result.data,
      customDataUrl: isSafeAvatarUrl(result.data.customDataUrl),
    };
  } catch {
    return DEFAULT_AVATAR_PREFERENCES;
  }
}

function persistAvatarPreferences(userId: string, next: AvatarPreferences): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(storageKeyForUser(userId), JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(AVATAR_UPDATE_EVENT, { detail: { userId } }));
  } catch {
    // Ignore storage quota or private-browsing failures.
  }
}

export function clearAvatarPreferences(userId: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(storageKeyForUser(userId));
    window.dispatchEvent(new CustomEvent(AVATAR_UPDATE_EVENT, { detail: { userId } }));
  } catch {
    // Ignore storage failures.
  }
}

export interface ResolvedAvatarProps {
  readonly src: string | null;
  readonly seed: string;
  readonly palette: AvatarPaletteId | null;
  readonly variant: 'auto' | 'generated';
}

/**
 * Centralized avatar source resolver enforcing strict priority:
 * 1. Explicit custom image (validated raster data URI)
 * 2. Provider/profile image URL (HTTPS only)
 * 3. Deterministic 3D gradient avatar seeded from immutable userId + variation
 */
export function resolveUserAvatar({
  userId,
  displayName,
  providerAvatarUrl,
  prefs,
}: {
  readonly userId: string | null | undefined;
  readonly displayName: string;
  readonly providerAvatarUrl: string | null | undefined;
  readonly prefs: AvatarPreferences;
}): ResolvedAvatarProps {
  const baseSeed = userId && userId.trim().length > 0 ? userId : displayName;
  const seed = prefs.variation > 0 ? `${baseSeed}:v${prefs.variation}` : baseSeed;

  if (prefs.mode === 'custom') {
    const safeCustom = isSafeAvatarUrl(prefs.customDataUrl);
    if (safeCustom) {
      return { src: safeCustom, seed, palette: prefs.palette, variant: 'auto' };
    }
  }

  if (prefs.mode === 'generated') {
    return { src: null, seed, palette: prefs.palette, variant: 'generated' };
  }

  const safeProvider = isSafeAvatarUrl(providerAvatarUrl);
  if (safeProvider) {
    return { src: safeProvider, seed, palette: prefs.palette, variant: 'auto' };
  }

  return { src: null, seed, palette: prefs.palette, variant: 'generated' };
}

export async function validateAndReadAvatarFile(
  file: File,
): Promise<
  { readonly ok: true; readonly dataUrl: string } | { readonly ok: false; readonly error: string }
> {
  if (!ALLOWED_MIME_TYPES.has(file.type)) {
    return { ok: false, error: 'Unsupported format. Upload a PNG, JPEG, or WebP image (no SVG).' };
  }
  if (file.size <= 0 || file.size > MAX_AVATAR_BYTES) {
    return { ok: false, error: 'Image must be 256 KB or smaller.' };
  }

  const dataUrl = await new Promise<string | null>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(file);
  });

  const safeDataUrl = isSafeAvatarUrl(dataUrl);
  if (!safeDataUrl) {
    return { ok: false, error: 'Image could not be validated safely.' };
  }

  return { ok: true, dataUrl: safeDataUrl };
}

/**
 * User-scoped reactive avatar preference hook kept strictly isolated per userId.
 * Propagates updates instantaneously across header, dropdown, and account preview.
 */
export function useAvatarPreferences(userId: string | null | undefined) {
  const [prefs, setPrefs] = useState<AvatarPreferences>(() => loadAvatarPreferences(userId));

  useEffect(() => {
    setPrefs(loadAvatarPreferences(userId));
    if (!userId || typeof window === 'undefined') return undefined;

    const key = storageKeyForUser(userId);
    const onCustom = (event: Event) => {
      const detail = (event as CustomEvent<{ userId?: string }>).detail;
      if (!detail || detail.userId === userId) {
        setPrefs(loadAvatarPreferences(userId));
      }
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === key) {
        setPrefs(loadAvatarPreferences(userId));
      }
    };

    window.addEventListener(AVATAR_UPDATE_EVENT, onCustom);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(AVATAR_UPDATE_EVENT, onCustom);
      window.removeEventListener('storage', onStorage);
    };
  }, [userId]);

  const update = useCallback(
    (patch: Partial<AvatarPreferences>) => {
      if (!userId) return;
      setPrefs((prev) => {
        const next: AvatarPreferences = {
          ...prev,
          ...patch,
          customDataUrl:
            patch.customDataUrl !== undefined
              ? isSafeAvatarUrl(patch.customDataUrl)
              : prev.customDataUrl,
        };
        persistAvatarPreferences(userId, next);
        return next;
      });
    },
    [userId],
  );

  const reset = useCallback(() => {
    if (!userId) return;
    clearAvatarPreferences(userId);
    setPrefs(DEFAULT_AVATAR_PREFERENCES);
  }, [userId]);

  return useMemo(() => ({ prefs, update, reset }), [prefs, update, reset]);
}
